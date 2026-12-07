import { readBrowsePage, saveBrowseState } from './browse-state.mjs';
import { deckEventName, deckListParams, deckSummary, deckTitle, element, formatDeckDate, groups, oshiNames } from './deck-view.mjs?v=type-review';
import { bindTranslationToggle } from './translation-view.mjs';

const byId = (id) => document.getElementById(id);
const search = byId('deck-search');
const rank = byId('deck-rank');
const rankDetail = byId('deck-rank-detail');
const rankDetails = byId('deck-rank-details');
const rankButtons = [...document.querySelectorAll('[data-rank]')];
const rankRanges = new Map([
  ['top4', [1, 4]],
  ['5-8', [5, 8]],
  ['9-16', [9, 16]],
]);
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
  description.append(element('strong', title), deckSummary(deck));
  if (deck.event) {
    const event = element('small');
    event.append(deckEventName(deck.event));
    description.append(event);
  }
  if (deck.title && deck.title !== title) description.append(element('small', deck.title));
  const link = element('a', '', 'deck-row');
  const detailParams = deckListParams(new URLSearchParams(location.search));
  detailParams.set('code', deck.code);
  link.href = `./deck.html?${detailParams}`;
  link.title = `덱 코드 ${deck.code}`;
  const arrow = element('span', '›', 'deck-chevron');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(description, arrow);
  item.append(link);
  return item;
}

function render() {
  const query = normalize(search.value);
  const selectedRank = rank.value;
  const [minRank, maxRank] = rankRanges.get(selectedRank) ?? [Number(selectedRank), Number(selectedRank)];
  const matches = decks.filter((deck) => (!selectedRank || (deck.rank >= minRank && deck.rank <= maxRank)) &&
    (!query || deck.searchValues.some((value) => value.includes(query))));
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  page = Math.min(Math.max(page, 1), pageCount);
  saveBrowseState(filters, page);
  const selectedButton = rankButtons.find((button) => button.dataset.rank === selectedRank);
  for (const button of rankButtons) button.setAttribute('aria-pressed', String(button === selectedButton));
  rankDetail.value = [...rankDetail.options].some((option) => option.value === selectedRank) ? selectedRank : '';
  const label = selectedRank && (selectedButton?.textContent.trim() || rankDetail.selectedOptions[0]?.textContent);
  rankDetails.querySelector('summary').textContent = !selectedButton && label ? `순위 상세 · ${label}` : '순위 상세';
  const result = matches.length ? `대회 덱 ${matches.length.toLocaleString('ko')}개` : '검색 결과가 없어요. 검색어나 필터를 바꿔 보세요.';
  status.textContent = label ? `${label} · ${result}` : result;
  byId('deck-list').replaceChildren(...matches.slice((page - 1) * pageSize, page * pageSize).map(deckEntry));
  byId('deck-pages').hidden = pageCount < 2;
  byId('deck-page').textContent = `${page} / ${pageCount}`;
  byId('deck-prev').disabled = page === 1;
  byId('deck-next').disabled = page === pageCount;
}

async function load() {
  try {
    const response = await fetch('./data/tournament-decks.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    decks = data.decks.map((deck) => ({
      ...deck,
      searchValues: [deck.title, deck.oshi, ...oshiNames(deck.oshi), deck.event, deck.code,
        ...groups.flatMap(([key]) => Object.keys(deck[key]))].map(normalize),
    }));
    byId('deck-snapshot').textContent = `${formatDeckDate(data.snapshotDate)} 수집본 · 개인전·트리오·예선 순위 기록`;
    const ranks = [...new Set(decks.map((deck) => deck.rank))].sort((a, b) => a - b);
    if (ranks.some((number) => number >= 9 && number <= 16)) rankDetail.append(new Option('9–16위', '9-16'));
    rankDetail.append(...ranks.map((number) => new Option(`${number}위`, String(number))));
    const selectedRank = params.get('rank');
    if (rankRanges.has(selectedRank) || ranks.some((value) => String(value) === selectedRank)) rank.value = selectedRank;
    rankDetails.open = !rankButtons.some((button) => button.dataset.rank === rank.value);
    rankDetail.disabled = false;
    for (const button of rankButtons) button.disabled = false;
    search.disabled = false;
    render();
  } catch (error) {
    console.error('대회 덱 로드 실패', error);
    status.textContent = '대회 덱을 불러오지 못했어요. 페이지를 새로고침해 주세요.';
  }
}

function updateRank(value) {
  rank.value = value;
  page = 1;
  render();
}

for (const button of rankButtons) {
  button.addEventListener('click', () => updateRank(button.dataset.rank));
}
rankDetail.addEventListener('change', () => updateRank(rankDetail.value));
search.addEventListener('input', () => { page = 1; render(); });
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
