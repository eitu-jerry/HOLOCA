"""Sequential, resumable Japanese card search and detail cache."""
import argparse
import datetime as dt
import email.utils
import html
import http.client
import json
from pathlib import Path
import re
import time

HOST = 'hololive-official-cardgame.com'
ROOT = Path('.official')
CACHE = ROOT / 'cache'


def image_path(path):
    if not re.fullmatch(r'/wp-content/images/cardlist/[\w./+()-]+\.(?:png|jpe?g|webp)', path, re.I) or '..' in path:
        raise ValueError(path)
    return path


def entries(page):
    rows = re.findall(r'<li class="object-fit-img[^"]*">\s*<a href="/cardlist/\?id=(\d+)(?:&[^"]*)?">\s*<img src="([^"]+)"', page)
    result = {key: image_path(path) for key, path in rows}
    if not rows or len(rows) != len(result) or len(rows) != page.count('<li class="object-fit-img'):
        raise ValueError('invalid or duplicate search result')
    return result


def check_page(rows, previous, expected):
    if len(rows) != expected or rows.keys() & previous.keys():
        raise ValueError(f'missing/repeated page: {len(rows)} vs {expected}')


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.tmp')
    tmp.write_text(data, encoding='utf8')
    tmp.replace(path)


def dump(path, value):
    save(path, json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def reusable(mode, modified, started, key):
    if mode == 'resume':
        return modified >= started
    # Spread rechecks across the month even when every cache file was seeded together.
    return mode == 'update' and started - modified < 30 * 86400 and int(started // 86400) % 30 != key % 30


class Fetch:
    def __init__(self, resume, started=0):
        self.started = started
        self.resume = resume
        self.connection = http.client.HTTPSConnection(HOST, timeout=25)

    def get(self, key, path, validate, reuse=False):
        dest = CACHE / (key + '.html')
        if dest.exists() and (reuse or (self.resume and dest.stat().st_mtime >= self.started)):
            text = dest.read_text(encoding='utf8')
            validate(text)
            return text
        print(key, path, flush=True)
        attempts = 6
        for attempt in range(attempts):
            time.sleep(0.35)
            delay = min(60, 4 * 2 ** attempt)
            try:
                self.connection.request('GET', path, headers={'User-Agent': 'HOLOCA-card-review/1.0'})
                response = self.connection.getresponse()
                body = response.read()
                if response.status == 200:
                    text = body.decode('utf8')
                    validate(text)
                    save(dest, text)
                    return text
                if response.status not in (429, 500, 502, 503, 504):
                    raise ValueError(f'HTTP {response.status}: {path}')
                reason = f'HTTP {response.status}'
                retry = response.getheader('Retry-After')
                if retry:
                    seconds = int(retry) if retry.isdigit() else email.utils.parsedate_to_datetime(retry).timestamp() - time.time()
                    delay = max(delay, seconds)
            except (OSError, http.client.HTTPException) as error:
                self.connection.close()
                reason = repr(error)
            if attempt + 1 == attempts:
                raise RuntimeError(f'HTTP retry limit after {attempts} attempts: {reason} {path}')
            print(f'{reason} {path} (attempt {attempt + 1}/{attempts}), retry in {delay:.1f}s', flush=True)
            time.sleep(delay)

    def search(self, product):
        query = '?expansion_name=' + product if product else ''
        prefix = 'lists/' + (product or 'all') + '-'
        first = self.get(prefix + '1', '/cardlist/cardsearch/' + query, entries)
        total = int(re.search(r'class="num bold">(\d+)</span>件', first)[1])
        pages = int(re.search(r'var max_page = (\d+)', first)[1])
        more = '/cardlist/cardsearch_ex?' + (query[1:] + '&' if query else '') + 'view=image&page='
        if pages != (total + 14) // 15 or (pages > 1 and more not in first):
            raise ValueError('unexpected pagination ' + product)
        result = {}
        for n in range(1, pages + 1):
            rows = entries(first if n == 1 else self.get(prefix + str(n), more + str(n), entries))
            check_page(rows, result, min(15, total - len(result)))
            result.update(rows)
        return result


def verify_lists(lists, codes):
    if set(lists) != {'', *codes} or not all(lists.values()):
        raise ValueError('missing product list')
    membership = {}
    for code in sorted(codes):
        for key, path in lists[code].items():
            if lists[''].get(key) != path:
                raise ValueError(f'product mismatch: {code}/{key}')
            membership.setdefault(key, []).append(code)
    if membership.keys() != lists[''].keys():
        raise ValueError(f'unlisted IDs: {sorted(lists[""].keys() - membership.keys())}')
    return membership


def detail(text):
    if 'class="cardlist-Detail_Box"' not in text or 'class="number"' not in text:
        raise ValueError('unexpected detail HTML')


def collect(mode):
    state = ROOT / 'run.json'
    if mode != 'resume':
        dump(state, {'started': time.time(), 'mode': mode})
    run = json.loads(state.read_text())
    fetch = Fetch(mode == 'resume', run['started'])
    dump(ROOT / 'finished.json', {'count': 0})
    dump(ROOT / 'failure.json', {})
    form = fetch.get('form', '/cardlist/', lambda s: products(s))
    lists = {}
    for key in ['', *products(form)]:
        lists[key] = fetch.search(key)
        dump(ROOT / 'discovery.json', lists)
    all_rows = lists['']
    union = {k: v for code, rows in lists.items() if code for k, v in rows.items()}
    dump(ROOT / 'coverage.json', dict(count=len(all_rows), products={k: len(v) for k, v in lists.items() if k},
         missing=sorted(all_rows.keys()-union.keys()), extra=sorted(union.keys()-all_rows.keys())))
    verify_lists(lists, products(form))
    for key in all_rows:
        file = CACHE / 'details' / (key + '.html')
        reuse = file.exists() and reusable(run['mode'], file.stat().st_mtime, run['started'], int(key))
        fetch.get('details/' + key, '/cardlist/?id=' + key, detail, reuse)
    dump(ROOT / 'finished.json', {'utc': dt.datetime.now(dt.timezone.utc).isoformat(), 'count': len(all_rows)})


def products(form):
    select = re.search(r'<select [^>]*name="expansion_name">(.*?)</select>', form, re.S)
    values = re.findall(r'<option value="([a-zA-Z0-9_-]+)">([^<]+)</option>', select[1])
    if not values or 'id="parallel_all" checked' not in form or len(values) != select[1].count('<option') - 1:
        raise ValueError('unexpected product form')
    return {k: html.unescape(v) for k, v in values}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['full', 'update', 'resume'])
    try:
        collect(parser.parse_args().mode)
    except Exception as error:
        dump(ROOT / 'failure.json', {'error': repr(error)})
        raise
