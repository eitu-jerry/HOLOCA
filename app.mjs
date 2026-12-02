const source = 'https://raw.githubusercontent.com/lichingchester/hololive-ocg-wiki/main/data/cards.json';
const official = 'https://hololive-official-cardgame.com';
const pageSize = 24;
const types = {
  character: '홀로멤', buzzCharacter: 'Buzz 홀로멤', oshiCharacter: '오시 홀로멤',
  supportCheer: '옐', supportEvent: '이벤트', supportEventLimited: '이벤트 (LIMITED)',
  supportFan: '팬', supportItem: '아이템', supportItemLimited: '아이템 (LIMITED)',
  supportMascot: '마스코트', supportTool: '도구', supportStaffLimited: '스태프 (LIMITED)',
  unknown: '기타',
};

const byId = (id) => document.getElementById(id);
const search = byId('search');
const type = byId('type');
const refresh = byId('refresh');
const status = byId('status');
const dialog = byId('detail');
let cards = [];
let page = 1;
let refreshing = false;
let loadError = false;

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function normalize(text) {
  return text.normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g, '');
}

function safeImageUrl(value) {
  try {
    const url = new URL(value);
    if (url.origin === official && url.pathname.startsWith('/wp-content/images/cardlist/')) return url.href;
  } catch {
    return null;
  }
  return null;
}

function artwork(card, lazy) {
  const frame = element('div', '', 'art');
  if (!card.image) {
    frame.textContent = '이미지 없음';
    return frame;
  }
  const img = element('img');
  img.alt = lazy ? '' : card.name;
  if (lazy) img.loading = 'lazy';
  img.addEventListener('error', () => { frame.textContent = '이미지 로드 실패'; }, { once: true });
  img.src = card.image;
  frame.append(img);
  return frame;
}

function effectSection(parent, heading, entries) {
  const lines = entries.filter(Boolean);
  if (!lines.length) return;
  parent.append(element('h3', heading));
  for (const line of lines) parent.append(element('p', line));
}

function skillLines(skill) {
  return skill ? [skill.name, skill.effect] : [];
}

function openCard(card) {
  const ko = card.ko;
  byId('detail-title').textContent = card.name;
  const effects = element('div', '', 'effects');
  effects.append(element('p', [card.cardNumber, types[card.cardTypeCode], card.rarityCode].filter(Boolean).join(' · ')));
  effectSection(effects, '효과', [ko.abilityText]);
  effectSection(effects, '오시 스킬', skillLines(ko.oshiSkill));
  effectSection(effects, 'SP 오시 스킬', skillLines(ko.spOshiSkill));
  effectSection(effects, '키워드', skillLines(ko.keyword));
  ko.arts?.forEach((art, index) => {
    const damage = card.arts?.[index]?.damage;
    effectSection(effects, art.name || '아츠', [damage != null && `데미지 ${damage}`, art.effect]);
  });
  effectSection(effects, '기타', [ko.extra]);
  for (const qa of ko.qa_items ?? []) {
    effectSection(effects, qa.title || 'Q&A', [qa.question, qa.answer]);
  }
  const link = element('a', '일본어 공식 카드 정보');
  link.href = `${official}/cardlist/?id=${encodeURIComponent(card.id)}`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  effects.append(link);
  byId('detail-content').replaceChildren(artwork(card, false), effects);
  dialog.showModal();
}

function cardTile(card) {
  const item = element('li');
  const button = element('button', '', 'card');
  button.type = 'button';
  button.append(artwork(card, true), element('strong', card.name),
    element('small', [card.cardNumber, card.rarityCode].filter(Boolean).join(' · ')));
  button.addEventListener('click', () => openCard(card));
  item.append(button);
  return item;
}

function render() {
  if (!cards.length) {
    status.textContent = refreshing ? '카드 데이터를 불러오는 중…' : '카드 데이터를 불러오지 못했어요. 새로고침을 눌러 다시 시도해 주세요.';
    return;
  }
  const query = normalize(search.value);
  const selection = type.value;
  const matches = cards.filter((card) => (!selection || card.cardTypeCode === selection) &&
    (!query || card.searchValues.some((value) => value.includes(query))));
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  page = Math.min(pageCount, Math.max(1, page));
  const summary = matches.length ? `카드 ${matches.length.toLocaleString('ko')}개` : '검색 결과가 없어요.';
  const update = refreshing ? ' · 데이터 확인 중…' : loadError ? ' · 갱신 실패, 기존 데이터 표시 중' : '';
  status.textContent = summary + update;
  byId('cards').replaceChildren(...matches.slice((page - 1) * pageSize, page * pageSize).map(cardTile));
  byId('pages').hidden = pageCount < 2;
  byId('page-number').textContent = `${page} / ${pageCount}`;
  byId('prev').disabled = page === 1;
  byId('next').disabled = page === pageCount;
}

async function load() {
  refreshing = true;
  refresh.disabled = true;
  render();
  try {
    const response = await fetch(source, { cache: 'no-cache', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const incoming = data.filter((card) => card.id && card.cardNumber && card.translations?.ko?.name);
    if (!incoming.length) throw new Error('한국어 카드 없음');
    cards = incoming.map((card) => {
      const ko = card.translations.ko;
      return {
        ...card, ko, name: ko.name, image: safeImageUrl(card.imageUrl),
        searchValues: [card.cardNumber, ko.name, card.translations.ja?.name, card.translations.en?.name]
          .filter(Boolean).map(normalize),
      };
    }).sort((a, b) => a.cardNumber.localeCompare(b.cardNumber, 'en', { numeric: true }) ||
      Number(a.id) - Number(b.id));
    const selected = type.value;
    const available = new Set(cards.map((card) => card.cardTypeCode).filter(Boolean));
    type.replaceChildren(new Option('모든 종류', ''),
      ...[...available].map((code) => new Option(types[code] ?? code, code)));
    if (available.has(selected)) type.value = selected;
    search.disabled = false;
    type.disabled = false;
    loadError = false;
  } catch (error) {
    console.error('카드 데이터 로드 실패', error);
    loadError = true;
  } finally {
    refreshing = false;
    refresh.disabled = false;
    render();
  }
}

for (const control of [search, type]) {
  control.addEventListener('input', () => { page = 1; render(); });
}
for (const [id, delta] of [['prev', -1], ['next', 1]]) {
  byId(id).addEventListener('click', () => {
    page += delta;
    render();
    search.scrollIntoView({ block: 'nearest' });
  });
}
refresh.addEventListener('click', load);
load();
