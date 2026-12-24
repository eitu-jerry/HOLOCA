import argparse
import json
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

ORIGIN = 'https://hocg-preview.com'
OFFICIAL_PRODUCTS = 'https://hololive-official-cardgame.com/products/'
CARD_PATH = re.compile(r'/cards/(?:sample-)?(?P<series>h[a-z]+[0-9]*)-\d{3,}(?:-[a-z0-9]+)*', re.I)
PRODUCT_PATH = re.compile(r'/products/(?P<series>h[a-z]+[0-9]*)', re.I)
PROMO_TITLE = re.compile(r'PRカード|プロモ|配布|参加賞|購入特典|ボーナスパック|(?:カード|エール).*キャンペーン', re.I)

if __package__:
    from .serve import OFFICIAL_NEWS, OfficialNewsParser
else:
    from serve import OFFICIAL_NEWS, OfficialNewsParser

ROOT = Path(__file__).resolve().parents[1]
VOID = set('area base br col embed hr img input link meta param source track wbr'.split())

class Element:
    def __init__(self, tag, attrs=()):
        self.tag = tag
        self.attrs = dict(attrs)
        self.children = []

    def descendants(self, tag=None, cls=None):
        for child in self.children:
            if not isinstance(child, Element):
                continue
            if (not tag or child.tag == tag) and (not cls or cls in child.attrs.get('class', '').split()):
                yield child
            yield from child.descendants(tag, cls)

    def one(self, tag=None, cls=None):
        return next(self.descendants(tag, cls), None)

    def text(self):
        return ''.join(
            child.text() if isinstance(child, Element) else child
            for child in self.children
        ).strip() if self.tag != 'br' else '\n'

class Parser(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.stack = [Element('root')]
        self.root = self.stack[0]
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        element = Element(tag, attrs)
        self.stack[-1].children.append(element)
        if tag not in VOID:
            self.stack.append(element)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                return

    def handle_data(self, data):
        self.stack[-1].children.append(data)

def texts(element, tag=None, cls=None):
    return [x.text() for x in element.descendants(tag, cls)]

def parse_card(url, html, approved=None):
    root = Parser(html).root
    panel = root.one(cls='detail-panel')
    number, rarity = (x.strip() for x in panel.one(cls='eyebrow').text().split('·'))
    card_link = CARD_PATH.fullmatch(urlsplit(url).path)
    if not card_link or not re.fullmatch(r'h[A-Z]+[0-9]*-[0-9]{3,}', number, re.I):
        raise ValueError(f'Unexpected card number for {url}: {number}')
    name = panel.one('h1').text()
    kind = panel.one(cls='detail-kind-label').text()
    bloom = {'Debut': 'debut', '1st': 'first', '2nd': 'second', 'Spot': 'spot'}.get(kind)
    limited = bool(panel.one(cls='limited-tag'))
    if bloom:
        card_type = 'buzzCharacter' if panel.one(cls='buzz-tag') else 'character'
    else:
        card_type = {
            '推し': 'oshiCharacter', 'イベント': 'supportEvent', 'ツール': 'supportTool',
            'アイテム': 'supportItem', 'スタッフ': 'supportStaff', 'マスコット': 'supportMascot',
            'ファン': 'supportFan', 'エール': 'supportCheer', 'その他': 'supportOther',
        }[kind]
        if limited:
            if card_type not in ('supportEvent', 'supportItem', 'supportStaff', 'supportOther'):
                raise ValueError(f'Unsupported LIMITED type for {url}: {kind}')
            card_type += 'Limited'
    stats = panel.one(cls='detail-chips')
    colors = [re.search(r'/([a-z]+)\.png(?:\?|$)', x.attrs['src'])[1] for x in stats.descendants('img')] if stats else []
    tags_node = panel.one(cls='detail-tags')
    tags = [tag.removeprefix('#') for tag in texts(tags_node, 'button')] if tags_node else []
    sections = []
    for section in panel.descendants('section', 'detail-section'):
        label = section.attrs['aria-label']
        entries = []
        for effect in section.descendants(cls='detail-effect'):
            paragraphs = texts(effect, 'p')
            if label == 'アーツ':
                cost = effect.one(cls='arts-cost').attrs['aria-label'].removeprefix('必要エール：')
                cost = ''.join(f'［{value if value != "無色" else "◇"}］' for value in cost.split('、') if value)
                title = effect.one(cls='arts-title').text()
                damage = effect.one(cls='arts-damage').text()
                special = [f'［{v.attrs["aria-label"].replace("属性、", "").removesuffix("ダメージ")}］' for v in effect.descendants(cls='special-damage')]
                entries.append((label, '\n'.join([f'{cost}{title}　{damage}{"".join(special)}', *paragraphs])))
            elif label == '能力':
                kind_with_cost = effect.one(cls='effect-kind').text()
                title = effect.one('strong').text()
                skill = re.fullmatch(r'((?:SP)?推しスキル)(?:（ホロパワー\s*([+－−-]?\d+)）)?', kind_with_cost)
                if skill:
                    cost = ('[ホロパワー:' + skill[2].replace('－','-').replace('−','-') + ']') if skill[2] else ''
                    entries.append((skill[1], '\n'.join([cost + title, *paragraphs])))
                elif kind_with_cost == '推しステージスキル':
                    entries.append((kind_with_cost, '\n'.join([title, *paragraphs])))
                else:
                    entries.append(('キーワード', '\n'.join([f'［{kind_with_cost}］{title}', *paragraphs])))
            else:
                entries.extend((label, value) for value in paragraphs)
        if label in ('カードの効果', 'エクストラ'):
            merged = [value for _, value in entries]
            if limited and label == 'カードの効果':
                merged.append('LIMITED:ターンに1枚しか使えない。')
            label = '능력' if label == 'カードの効果' else label
            sections.append([label, '\n\n'.join(merged)])
        else:
            sections.extend([heading, text] for heading, text in entries)
    if not name or (not sections and card_type != 'supportCheer') or not all(text for _, text in sections):
        raise ValueError(f'Missing card name or effects for {url}')
    source = panel.one(cls='detail-source-link').attrs['href']
    source_parts = urlsplit(source)
    is_official_post = re.fullmatch(r'https://(?:x|twitter).com/hololive_OCG/status/\d+(?:\?.*)?', source, re.I)
    is_official_page = source_parts.scheme == 'https' and source_parts.netloc == 'hololive-official-cardgame.com'
    if not is_official_post and not is_official_page:
        raise ValueError(f'Unsupported official source for {url}: {source}')
    data_source = next(item.attrs['href'] for item in root.descendants('link') if item.attrs.get('rel') == 'canonical')
    image = urljoin(ORIGIN, root.one(cls='image-download-link').attrs['href'])
    if data_source != url or not image.startswith(ORIGIN + '/proxy-cards/'):
        raise ValueError(f'Unexpected canonical URL or image for {url}')
    footer = panel.one(cls='detail-footer')
    published = re.search(r'\d{4}/\d{2}/\d{2}', footer.text())[0].replace('/', '-')
    date.fromisoformat(published)
    hp = re.search(r'(?:HP|LIFE)\s*(\d+)', stats.text()) if stats else None
    baton = panel.one(cls='baton-touch')
    product = next((link.text() for link in footer.descendants('a')
                    if PRODUCT_PATH.fullmatch(urlsplit(link.attrs.get('href', '')).path.rstrip('/'))), '')
    is_promo = number.upper().startswith('HPR-') or rarity.upper() == 'P'
    old_meta = (approved or {}).get('preview', {})
    release_meta = {
        key: old_meta[key] for key in ('releaseDate', 'releaseKind', 'releaseSourceUrl', 'officialImageKey')
        if key in old_meta
    }
    if is_promo:
        release_meta.setdefault('releaseKind', 'distribution')
    result = {
        'cardNumber': number,
        'cardTypeCode': card_type,
        **({'bloomLevelCode': bloom} if bloom else {}),
        'rarityCode': rarity,
        'imageUrl': image,
        'cardSets': (approved or {}).get('cardSets', ['PRカード'] if is_promo else [product] if product else []),
        'tags': tags,
        **({'colorCodes': colors} if colors else {}),
        **({('life' if card_type == 'oshiCharacter' else 'hp'): int(hp[1])} if hp else {}),
        **({'batonTouch': int(re.search(r'\d+', baton.attrs['aria-label'])[0])} if baton else {}),
        'translations': {'ja': {'name': name, 'originalSections': sections}},
        'preview': {
            'id': old_meta.get('id', 'preview:' + url.rsplit('/', 1)[-1].lower().removeprefix('sample-')),
            'product': old_meta.get('product', product),
            **release_meta,
            'publishedDate': published,
            'sourceUrl': source,
            'dataSourceUrl': data_source,
        },
    }
    return result

def source_links(html, pattern, series=None):
    links = {}
    for anchor in Parser(html).root.descendants('a'):
        parts = urlsplit(urljoin(ORIGIN, anchor.attrs.get('href', '')))
        path = parts.path.rstrip('/')
        match = pattern.fullmatch(path)
        if parts.scheme != 'https' or parts.netloc != 'hocg-preview.com' or not match:
            continue
        if series is None or match['series'].lower() == series.lower():
            links[ORIGIN + path] = None
    return list(links)


def collect_links(html, series=None):
    return source_links(html, CARD_PATH, series)


def collect_products(html):
    return source_links(html, PRODUCT_PATH)


def release_leads(news_html, products_html=''):
    parser = OfficialNewsParser()
    parser.feed(news_html)
    leads = {article['url']: {**article, 'kind': 'distribution'}
             for article in parser.articles if PROMO_TITLE.search(article['title'])}
    for item in Parser(products_html).root.descendants('li'):
        heading = item.one('p', 'ttl')
        if not heading:
            continue
        title = ' '.join(heading.text().split())
        if 'ブースター' not in title and not PROMO_TITLE.search(title):
            continue
        for link in item.descendants('a'):
            url = urljoin(OFFICIAL_PRODUCTS, link.attrs.get('href', ''))
            parts = urlsplit(url)
            if parts.scheme != 'https' or parts.netloc != urlsplit(OFFICIAL_PRODUCTS).netloc:
                continue
            if not re.fullmatch(r'/(?:products_detail|products/post)/[^/]+/?', parts.path):
                continue
            lead = {'url': url, 'title': title, 'kind': 'product' if 'ブースター' in title else 'distribution'}
            fields = item.one('dl')
            if fields:
                for key, value in zip(texts(fields, 'dt'), texts(fields, 'dd')):
                    if key == '発売日' and (match := re.search(r'(\d{4})年(\d{1,2})月(\d{1,2})日', value)):
                        lead['releaseDate'] = date(*map(int, match.groups())).isoformat()
            leads.setdefault(url, lead)
            break
    return list(leads.values())


def product_name_key(title):
    title = re.sub(r'^h[A-Z]+[0-9]*[（(](.+)[）)]$', r'\1', title, flags=re.I)
    title = re.sub(r'^(?:エクストラ)?ブースターパック\s*', '', title)
    return re.sub(r'[\s「」『』]', '', title)


def link_product_dates(cards, leads):
    products = {}
    for lead in leads:
        if lead['kind'] == 'product' and 'releaseDate' in lead:
            products.setdefault(product_name_key(lead['title']), []).append(lead)
    for card in cards:
        preview = card['preview']
        if preview.get('releaseKind') == 'distribution' or preview.get('releaseSourceUrl'):
            continue
        matches = products.get(product_name_key(preview['product']), [])
        if len(matches) == 1:
            [lead] = matches
            preview.update(releaseDate=lead['releaseDate'], releaseSourceUrl=lead['url'])


def discover_cards(fetch_page):
    index = fetch_page(ORIGIN + '/')
    products = collect_products(index)
    links = dict.fromkeys(collect_links(index))
    for product in products:
        details = collect_links(fetch_page(product))
        if not details:
            raise ValueError(f'Product page has no recognizable card details: {product}')
        links.update(dict.fromkeys(details))
    if not links:
        raise ValueError('No recognizable card details on the source index')
    return list(links), products


def fetch(url):
    request = Request(url, headers={'User-Agent': 'HOLOCA preview review collector'})
    with urlopen(request, timeout=15) as response:
        return response.read().decode(response.headers.get_content_charset() or 'utf-8')


def fetch_card(url, fetch_page, approved):
    try:
        return parse_card(url, fetch_page(url), approved.get(url))
    except (AttributeError, KeyError, TypeError, ValueError, OSError) as error:
        raise ValueError(f'Could not collect {url}: {error}') from error


def announcement_groups(cards):
    groups = defaultdict(list)
    for card in cards:
        source = card['preview'].get('sourceUrl')
        if source:
            groups[(source, card['translations']['ja']['name'], card.get('cardTypeCode'))].append(card)
    return groups


def reconcile_moves(incoming, approved):
    # A single announcement may cover several parallel printings.
    known = announcement_groups(approved)
    found = announcement_groups(incoming)
    seen = {card['preview']['id'] for card in incoming}
    approved_ids = {card['preview']['id'] for card in approved}
    for key, group in found.items():
        if len(group) != 1 or len(known[key]) != 1:
            continue
        old = known[key][0]
        card = group[0]
        meta = old['preview']
        if meta['id'] in seen or card['preview']['id'] in approved_ids:
            continue
        if not meta.get('dataSourceUrl') or not card['preview'].get('dataSourceUrl'):
            continue
        card['preview'] = {**meta, **card['preview'], 'id': meta['id']}
        if 'product' in meta:
            card['preview']['product'] = meta['product']
        if 'cardSets' in old:
            card['cardSets'] = old['cardSets']


def review_candidates(incoming, approved, translations):
    reconcile_moves(incoming, approved)
    previous = {card['preview']['id']: card for card in approved}
    current = {card['preview']['id']: card for card in incoming}
    if not current or len(current) != len(incoming):
        raise ValueError('Empty collection or duplicate preview IDs')
    if missing := previous.keys() - current.keys():
        raise ValueError(f'Collection missing {len(missing)} approved printings: {", ".join(sorted(missing))}')

    candidates = []
    missing_text = {}
    for key, card in sorted(current.items()):
        old = previous.get(key)
        if old and 'officialImageKey' in old['preview']:
            card = {**card, 'preview': {**card['preview'], 'officialImageKey': old['preview']['officialImageKey']}}
        if old != card:
            candidates.append({'status': 'changed' if old else 'new', 'card': card})
        japanese = card['translations']['ja']
        for field, text in [('name', japanese['name']), *japanese['originalSections']]:
            if translations.get(text):
                continue
            entry = missing_text.setdefault(text, {'text': text, 'fields': set(), 'printingIds': set()})
            entry['fields'].add(field)
            entry['printingIds'].add(key)
    pending = [
        {**entry, 'fields': sorted(entry['fields']), 'printingIds': sorted(entry['printingIds'])}
        for entry in missing_text.values()
    ]
    return candidates, pending


def main():
    cli = argparse.ArgumentParser(description='Discover public card preview candidates for review.')
    cli.add_argument('output', type=Path, help='Directory for the review JSON files')
    args = cli.parse_args()

    approved = json.loads((ROOT / 'data/card-previews.json').read_text(encoding='utf-8'))
    previous = {card['preview']['dataSourceUrl']: card for card in approved}
    links, products = discover_cards(fetch)
    active_series = {PRODUCT_PATH.fullmatch(urlsplit(url).path)['series'].lower() for url in products}
    # Check completeness for products still indexed, while allowing old products to leave the index.
    tracked = [
        card for url, card in previous.items()
        if url in links or ((match := CARD_PATH.fullmatch(urlsplit(url).path))
                            and match['series'].lower() in active_series)
    ]
    with ThreadPoolExecutor(max_workers=4) as workers:
        incoming = list(workers.map(lambda url: fetch_card(url, fetch, previous), links))

    leads = release_leads(fetch(OFFICIAL_NEWS), fetch(OFFICIAL_PRODUCTS))
    link_product_dates(incoming, leads)
    translations = json.loads((ROOT / 'data/local-ko-translations.json').read_text(encoding='utf-8'))
    candidates, pending = review_candidates(incoming, tracked, translations)

    args.output.mkdir(parents=True, exist_ok=True)
    for name, data in [('preview-candidates', candidates), ('pending-translations', pending),
                       ('official-release-leads', leads)]:
        (args.output / f'{name}.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Scanned {len(incoming)} printings, {len(candidates)} candidates, {len(pending)} missing translations, {len(leads)} official announcement leads.')


if __name__ == '__main__':
    main()
