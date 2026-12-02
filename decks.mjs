import { readBrowsePage, saveBrowseState } from './browse-state.mjs';
import { deckTitle, element, formatDeckDate, groups, oshiNames } from './deck-view.mjs?v=vivian-name';
import { bindTranslationToggle } from './translation-view.mjs';

const byId = (id) => document.getElementById(id);
const search = byId('deck-search');
const rank = byId('deck-rank');
const status = byId('deck-status');
const pageSize = 24;
let decks = [];
const params = new URLSearchParams(location.search);
const filters = [search, rank];
search.value = params.get('q') ?? '';
let page = readBrowsePage(params);

function normalize(text) {
  return text.normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g, '');
}

function deckEntry(deck) {
  const item = element('li', '', 'deck-entry');
  const description = element('div');
  const title = deckTitle(deck);
  description.append(element('strong', title),
    element('small', [formatDeckDate(deck.event_date), deck.event, deck.placement].filter(Boolean).join(' · ')));
  if (deck.title && deck.title !== title) description.append(element('small', deck.title));
  const link = element('a', '', 'deck-row');
  link.href = `./deck.html?code=${encodeURIComponent(deck.code)}`;
  link.setAttribute('aria-label', `${title} 덱 구성 (${deck.code})`);
  link.append(description, element('span', '덱 구성', 'secondary deck-link'));
  item.append(link);
  return item;
}

function render() {
  const query = normalize(search.value);
  const selectedRank = Number(rank.value);
  const matches = decks.filter((deck) => (!selectedRank || deck.rank === selectedRank) &&
    (!query || deck.searchValues.some((value) => value.includes(query))));
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  page = Math.min(Math.max(page, 1), pageCount);
  saveBrowseState(filters, page);
  status.textContent = matches.length ? `대회 덱 ${matches.length.toLocaleString('ko')}개` : '검색 결과가 없어요. 검색어나 필터를 바꿔 보세요.';
  byId('deck-list').replaceChildren(...matches.slice((page - 1) * pageSize, page * pageSize).map(deckEntry));
  byId('deck-pages').hidden = pageCount < 2;
  byId('deck-page').textContent = `${page} / ${pageCount}`;
  byId('deck-prev').disabled = page === 1;
  byId('deck-next').disabled = page === pageCount;
}

async function load() {
  try {
    const response = await fetch('./data/tournament-decks.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    decks = data.decks.map((deck) => ({
      ...deck,
      searchValues: [deck.title, deck.oshi, ...oshiNames(deck.oshi), deck.event, deck.code,
        ...groups.flatMap(([key]) => Object.keys(deck[key]))].map(normalize),
    }));
    byId('deck-snapshot').textContent = `${formatDeckDate(data.snapshotDate)} 수집본 · 개인전·트리오·예선 순위 기록`;
    const ranks = [...new Set(decks.map((deck) => deck.rank))].sort((a, b) => a - b);
    rank.append(...ranks.map((number) => new Option(`${number}위`, String(number))));
    const selectedRank = params.get('rank');
    if (ranks.some((value) => String(value) === selectedRank)) rank.value = selectedRank;
    rank.disabled = false;
    search.disabled = false;
    render();
  } catch (error) {
    console.error('대회 덱 로드 실패', error);
    status.textContent = '대회 덱을 불러오지 못했어요. 페이지를 새로고침해 주세요.';
  }
}

for (const control of filters) {
  control.addEventListener('input', () => { page = 1; render(); });
}
for (const [id, delta] of [['deck-prev', -1], ['deck-next', 1]]) {
  byId(id).addEventListener('click', () => {
    page += delta;
    render();
    status.focus({ preventScroll: true });
    status.scrollIntoView({ block: 'start' });
  });
}
bindTranslationToggle(() => { if (decks.length) render(); });
load();
