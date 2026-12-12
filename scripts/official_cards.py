"""Parse Japanese detail pages without retaining executable markup."""
import re
from .collect_card_previews import Parser, Element
from .official_fetch import HOST, image_path

COLORS = dict(zip('白緑赤青紫黄無◇', ['white', 'green', 'red', 'blue', 'purple', 'yellow', 'colorless', None]))
BLOOM = {'Debut': 'debut', '1st': 'first', '2nd': 'second', 'Spot': 'spot'}
KEYWORDS = {'コラボエフェクト': 'collab_effect', 'ブルームエフェクト': 'bloom_effect', 'ギフト': 'gift'}
SKILLS = {'推しステージスキル': 'stageSkill', '推しスキル': 'oshiSkill', 'SP推しスキル': 'spOshiSkill'}
TYPES = {'ホロメン': 'character', 'Buzzホロメン': 'buzzCharacter', '推しホロメン': 'oshiCharacter', 'エール': 'supportCheer'}
SUPPORT = {'スタッフ': 'Staff', 'ツール': 'Tool', 'マスコット': 'Mascot', 'ファン': 'Fan', 'アイテム': 'Item', 'イベント': 'Event'}


def plain(node, ignore=None):
    if node is ignore:
        return ''
    if isinstance(node, str):
        return node
    if node.tag == 'br':
        return '\n'
    if node.tag == 'img':
        return '［' + node.attrs['alt'] + '］'
    if node.tag in ('script', 'style'):
        raise ValueError('unexpected script')
    return ''.join(plain(child, ignore) for child in node.children)


def text(node, ignore=None):
    return re.sub(r'\n[ \t\r]*\n', '\n', plain(node, ignore)).strip()


def parse_art(body):
    header = body.one('span')
    bonus = header.one(cls='tokkou')
    line = text(header, bonus)
    match = re.fullmatch(r'((?:［[白緑赤青紫黄◇]］)*)(.+)　(\d+)([+＋±]?)', line)
    if not match:
        raise ValueError('art: ' + line)
    costs, name, damage, sign = match.groups()
    types = [COLORS[c] for c in re.findall('［(.)］', costs)]
    stats = dict(costTypes=types, costCount=len(types), damage=int(damage), damageSign=sign,
                 isPlus=sign in ('+', '＋'), specialTargets=[], specialValues=[])
    for icon in bonus.descendants('img') if bonus else ():
        color, amount = re.fullmatch(r'(.)[+＋](\d+)', icon.attrs['alt']).groups()
        stats['specialTargets'].append(COLORS[color])
        stats['specialValues'].append(int(amount))
    return stats, dict(name=name.strip(), effect=text(body, header), printed=text(body))


def parse_skill(body, key):
    header = body.one('span')
    name = text(header)
    printed = text(body)
    effect = text(body, header)
    item = dict(printed=printed)
    if key == 'keyword':
        prefix = header.one('img').attrs['alt']
        name = name.removeprefix('［' + prefix + '］').strip()
    elif key != 'stageSkill':
        power = re.match(r'^\[ホロパワー:-(\d+|X)\]', effect)
        if not power:
            raise ValueError('skill: ' + printed)
        item['cost'] = int(power[1]) if power[1].isdigit() else power[1]
        effect = effect[power.end():].strip()
    return dict(item, name=name, effect=effect)


def colors(node):
    return [COLORS[c] or 'colorless' for icon in node.descendants('img') for c in icon.attrs['alt']]


def classify(kind):
    if kind in TYPES:
        return TYPES[kind]
    match = re.fullmatch('サポート・([^・]+)(・LIMITED)?', kind)
    if not match or match[1] not in SUPPORT:
        raise ValueError('type: ' + kind)
    return 'support' + SUPPORT[match[1]] + ('Limited' if match[2] else '')


def parse_card(key, path, page):
    root = Parser(page).root
    box = root.one(cls='cardlist-Detail_Box')
    if not box or box.one(cls='img').one('img').attrs['src'] != image_path(path):
        raise ValueError('detail image mismatch')
    info = box.one(cls='info')
    labels = [text(dt) for dt in info.descendants('dt')]
    values = list(info.descendants('dd'))
    fields = dict(zip(labels, values))
    allowed = {'カードタイプ', 'レアリティ', '収録商品', '色', 'タグ', 'HP', 'LIFE', 'バトンタッチ', 'Bloomレベル', '能力テキスト'}
    if len(labels) != len(fields) or len(labels) != len(values) or fields.keys() - allowed:
        raise ValueError('unknown fields: ' + repr(labels))
    number = text(box.one(cls='number').one('span'))
    kind = text(fields['カードタイプ'])
    ja = dict(name=text(box.one('h1', 'name')))
    card = dict(id=key, cardNumber=number, cardTypeCode=classify(kind), rarityCode=text(fields['レアリティ']),
                imageUrl='https://' + HOST + path, sourceUrl='https://' + HOST + '/cardlist/?id=' + key,
                cardSets=[s.strip() for s in text(fields['収録商品']).splitlines() if s.strip()],
                tags=[], colorCodes=[], translations={'ja': ja}, officialType=kind)
    if 'タグ' in fields:
        card['tags'] = [text(a).removeprefix('#') for a in fields['タグ'].descendants('a')]
    if '色' in fields:
        card['colorCodes'] = colors(fields['色'])
    if '能力テキスト' in fields:
        ja['abilityText'] = text(fields['能力テキスト'])
    if kind == '推しホロメン':
        card['life'] = int(text(fields['LIFE']))
    if kind in ('ホロメン', 'Buzzホロメン'):
        card['hp'] = int(text(fields['HP']))
        card['bloomLevelCode'] = BLOOM[text(fields['Bloomレベル'])]
        baton = fields['バトンタッチ']
        icons = list(baton.descendants('img'))
        if any(i.attrs['alt'] != '◇' for i in icons) or (not icons and text(baton) not in ('', '0')):
            raise ValueError('baton ' + text(baton))
        card['batonTouch'] = len(icons)
    for block in box.one(cls='txt-Inner').children:
        if not isinstance(block, Element) or block in (info, box.one(cls='illustrator')):
            continue
        heading, body = list(block.descendants('p'))
        label = text(heading)
        if label == 'アーツ':
            stats, art = parse_art(body)
            card.setdefault('arts', []).append(stats)
            ja.setdefault('arts', []).append(art)
        elif label == 'エクストラ':
            ja['extra'] = text(body)
        elif label in SKILLS or label == 'キーワード':
            field = SKILLS.get(label, 'keyword')
            if field in ja:
                raise ValueError('duplicate ' + field)
            ja[field] = parse_skill(body, field)
            if field == 'keyword':
                card['keyword'] = dict(typeCode=KEYWORDS[body.one('img').attrs['alt']])
        else:
            raise ValueError('unknown section: ' + label)
    for item in root.descendants(cls='qa-List_Item'):
        qa = dict(title=text(item.one(cls='qa-List_Ttl')))
        for prefix, field in [('Q', 'question'), ('A', 'answer')]:
            line = item.one(cls='qa-List_Txt-' + prefix)
            qa[field] = text(line, line.one('span'))
        if not all(qa.values()):
            raise ValueError('empty Q&A')
        ja.setdefault('qa_items', []).append(qa)
    return card
