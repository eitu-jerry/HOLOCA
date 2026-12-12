"""Offline only. Build and compare; approval replays the cache before replacing the DB."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import subprocess

from .official_cards import parse_card
from .official_fetch import CACHE, ROOT, Fetch, dump, products, save, verify_lists

DB = Path('data/official-cards.json')
CANDIDATE = ROOT / 'candidate.json'
EXTRA = 'このホロメンはデッキに何枚でも入れられる'


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def serialize(cards):
    return '[\n' + ',\n'.join(json.dumps(c, ensure_ascii=False, separators=(',', ':')) for c in cards) + '\n]\n'


def compare(cards, old):
    errors = []
    previous = {c['id']: c for c in old}
    by_id = {c['id']: c for c in cards}
    missing = sorted(previous.keys() - by_id.keys())
    if missing or not cards:
        errors.append('missing printings')
    if len(by_id) != len(cards) or len({c['imageUrl'] for c in cards}) != len(cards):
        errors.append('duplicate ID/image')
    keys = set()
    changed = {}
    for card in cards:
        key = card['id']
        ja = card['translations']['ja']
        kind = card['cardTypeCode']
        number = card['cardNumber']
        variant = card.get('printingVariantKey', card['imageUrl'].split('/')[-1])
        if (number, variant) in keys or not re.fullmatch(r'[\w./:%-]{1,160}', variant, re.ASCII):
            errors.append('printing key ' + key)
        keys.add((number, variant))
        if not (number and ja.get('name') and card['cardSets'] and card['rarityCode'] and kind and kind != 'unknown'):
            errors.append('missing fields ' + key)
        if any(not isinstance(color, str) or not color for color in card.get('colorCodes', [])):
            errors.append('invalid colors ' + key)
        if kind in ('character', 'buzzCharacter', 'oshiCharacter') and not card.get('colorCodes'):
            errors.append('missing color ' + key)
        if kind in ('character', 'buzzCharacter'):
            if not card.get('arts') or len(card['arts']) != len(ja.get('arts', [])) or any(
                    not art.get('costTypes') or art.get('damage') is None for art in card.get('arts', [])):
                errors.append('invalid arts ' + key)
        if kind == 'oshiCharacter' and (not ja.get('oshiSkill') or not (ja.get('stageSkill') or ja.get('spOshiSkill'))):
            errors.append('missing skill ' + key)
        if kind.startswith('support') and kind != 'supportCheer' and not ja.get('abilityText'):
            errors.append('missing effect ' + key)
        if key in previous:
            before = previous[key]
            old_ja = before['translations']['ja']
            if len(ja.get('qa_items', [])) < len(old_ja.get('qa_items', [])):
                errors.append('Q&A removed ' + key)
            for field in ['extra', 'keyword', 'oshiSkill', 'spOshiSkill', 'stageSkill', 'abilityText']:
                if old_ja.get(field) and not ja.get(field):
                    errors.append('lost ' + field + ' ' + key)
            if len(card.get('arts', [])) < len(before.get('arts', [])):
                errors.append('arts removed ' + key)
            diff = sorted(k for k in card.keys() | before.keys() if card.get(k) != before.get(k))
            if diff:
                changed[key] = diff
            if {'cardNumber', 'imageUrl', 'printingVariantKey'} & set(diff):
                errors.append('identity changed ' + key)
    return dict(errors=errors, missing=missing, changed=changed, added=sorted(by_id.keys()-previous.keys(), key=int),
                printings=len(cards), numbers=len({c['cardNumber'] for c in cards}), ids=len(by_id),
                types=Counter(c['cardTypeCode'] for c in cards), restored=len(previous.keys() & by_id.keys()))


class Offline(Fetch):
    def get(self, key, path, validate, reuse=False):
        page = (CACHE / (key + '.html')).read_text(encoding='utf8')
        validate(page)
        return page


def build():
    names = products((CACHE / 'form.html').read_text(encoding='utf8'))
    fetch = Offline(True)
    lists = {k: fetch.search(k) for k in ['', *names]}
    memberships = verify_lists(lists, names)
    if lists != read(ROOT / 'discovery.json') or read(ROOT / 'finished.json')['count'] != len(lists['']):
        raise ValueError('incomplete discovery')
    cards, failures = [], {}
    paths = lists['']
    filenames = Counter(p.split('/')[-1] for p in paths.values())
    for key in sorted(paths, key=int):
        try:
            path = paths[key]
            card = parse_card(key, path, (CACHE / 'details' / (key + '.html')).read_text(encoding='utf8'))
            card['productCodes'] = memberships[key]
            folder, filename = path.split('/')[-2:]
            if filenames[filename] > 1 and folder != card['cardNumber'].split('-')[0]:
                card['printingVariantKey'] = folder + '/' + filename
            cards.append(card)
        except Exception as exc:
            failures[key] = repr(exc)
    report = compare(cards, read(DB))
    report.update(collected=read(ROOT / 'finished.json'), detailFailures=failures, products={k: len(v) for k, v in lists.items() if k},
                  discovered=len(paths), productNames=names)
    if failures:
        report['errors'].append('detail failures')
    by_num = {c['cardNumber']: c for c in cards}
    tournaments = read(Path('data/tournament-decks.json'))
    used = {n for d in tournaments['decks'] for group in ['main_deck', 'oshi_cards', 'cheer_deck'] for n in d[group]}
    report.update(tournamentNumbers=len(used), unknown=sorted(used-by_num.keys()))
    staff = [c for c in cards if c['cardNumber'] == 'hBP07-091']
    if {c['rarityCode'] for c in staff if c['cardTypeCode'] == 'supportStaff'} != {'C', 'S'}:
        report['errors'].append('staff')
    sample = next((c for c in cards if c['id'] == '2718'), {})
    ja = sample.get('translations', {}).get('ja', {})
    if not (sample.get('cardNumber') == 'hBP09-001' and sample['rarityCode'] == 'OSR' and sample['life'] == 5
            and sample['colorCodes'] == ['white'] and ja.get('stageSkill') and ja.get('qa_items')
            and ja['oshiSkill']['cost'] == 2):
        report['errors'].append('2718')
    extra = sorted({c['cardNumber'] for c in cards if EXTRA in c['translations']['ja'].get('extra', '')})
    report['unlimited'] = extra
    data = serialize(cards)
    report['sha256'] = hashlib.sha256(data.encode()).hexdigest()
    dump(ROOT / 'report.json', report)
    return data, report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['build', 'verify', 'approve'])
    parser.add_argument('--sha256')
    args = parser.parse_args()
    data, report = build()
    if args.action == 'build':
        save(CANDIDATE, data)
    elif data.encode() != CANDIDATE.read_bytes():
        raise ValueError('candidate does not match rebuilt data')
    print({k: report[k] for k in ('printings', 'numbers', 'sha256', 'unknown')})
    if report['errors']:
        raise ValueError(report['errors'][:20])
    with (ROOT / 'translations.json').open('w') as out:
        subprocess.run(['node', 'scripts/pending-translations.mjs', str(CANDIDATE)], stdout=out, check=True)
    report['translations'] = read(ROOT / 'translations.json')['summary']
    compatibility = json.loads(subprocess.check_output(['node', 'scripts/official-compat.mjs']))
    report['compatibility'] = compatibility
    if report['translations']['counts'].get('collision'):
        report['errors'].append('translation collision')
    for key in ['lost', 'conflicts', 'missingKeys', 'missingPreviews', 'missingExtras', 'costChanges']:
        if compatibility[key]:
            report['errors'].append(key)
    dump(ROOT / 'report.json', report)
    if report['errors']:
        raise ValueError(report['errors'])
    if args.action == 'approve':
        if args.sha256 != report['sha256']:
            raise ValueError('reviewed SHA-256 required')
        extras = ',\n'.join("  '" + n + "'" for n in report['unlimited'])
        save(Path('data/extra-debut-cards.mjs'), '// Generated from official Japanese Extra text by scripts.official_build.\n'
             + 'export const extraDebutNumbers = new Set([\n' + extras + ',\n]);\n')
        save(Path('data/official-meta.mjs'), 'export const officialCount = ' + str(len(json.loads(data))) + ';\n'
             + "export const officialHash = '" + report['sha256'] + "';\n")
        save(DB, data)


if __name__ == '__main__':
    main()
