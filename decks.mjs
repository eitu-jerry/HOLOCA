import { collection } from './collection-store.mjs';
import { coverage } from './collection-model.mjs';
import { selections, startSelections } from './selection-ui.mjs';
import './site-account.mjs';
import { selectionButton } from './selection-ui.mjs';
import { readBrowsePage, saveBrowseState } from './browse-state.mjs';
import { deckCardCount, deckEventName, deckListParams, deckSummary, deckTitle, element, formatDeckDate,
  formatNames, groups, oshiNames, stageNames, tournamentInfo, tournamentLabels } from './deck-view.mjs?v=tournament-format';
import { bindTranslationToggle } from './translation-view.mjs';
import { easeOut, motionTiming } from './ui-motion.mjs';

const byId = (id) => document.getElementById(id);
const search = byId('deck-search');
const rank = byId('deck-rank');
const card = byId('deck-card');
const format = byId('deck-format');
const stage = byId('deck-stage');
const rankDetail = byId('deck-rank-detail');
const rankDetails = byId('deck-rank-details');
const rankButtons = [...document.querySelectorAll('[data-rank]')];
const rankIndicator = document.querySelector('.deck-rank-indicator');
const rankOptions = rankIndicator.parentElement;
const rankMotion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
let rankAnimation;
const rankRanges = new Map([
  ['top4', [1, 4]],
  ['5-8', [5, 8]],
  ['9-16', [9, 16]],
]);
const status = byId('deck-status');
const pageSize = 24;
let decks = [];
const params = new URLSearchParams(location.search);
const stock = byId('deck-stock');
stock.value = params.get('stock') || '';
if (stock.selectedIndex < 0) stock.value = '';
const filters = [search, rank, card, format, stage, stock];
search.value = params.get('q') ?? '';
card.value = (params.get('card') ?? '').trim();
byId('deck-card-filter').hidden = !card.value;
byId('deck-card-label').textContent = card.value ? `채용 카드 ${card.value}` : '';
byId('deck-card-clear').disabled = true;
let page = readBrowsePage(params);

function normalize(text) {
  return text.normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g, '');
}

function deckEntry(deck, quantity, result) {
  const item = element('li', '', 'deck-entry');
  const description = element('div', '', 'deck-row-copy');
  const title = deckTitle(deck);
  const heading = element('div', '', 'deck-row-heading');
  const code = element('span', deck.code, 'deck-row-code');
  code.translate = false;
  heading.append(element('strong', title), code, tournamentLabels(deck));
  description.append(heading);
  if (result) description.append(element('small', '보유 ' + result.held + ' / ' + result.required +
    '장 · ' + (result.complete ? '바로 구성 가능' : (result.required - result.held) + '장 부족'), 'stock-result'));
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
  const summary = deckSummary(deck);
  if (quantity) summary.append(element('span', `${quantity}장 채용`, 'deck-adoption'));
  link.append(description, summary, arrow);
  item.append(link, selectionButton('deck:' + deck.code, title + ' ' + deck.code + ' 덱 즐겨찾기'));
  return item;
}

function render() {
  const query = normalize(search.value);
  const selectedRank = rank.value;
  const [minRank, maxRank] = rankRanges.get(selectedRank) ?? [Number(selectedRank), Number(selectedRank)];
  const matches = [];
  for (const deck of decks) {
    if (selectedRank && !(deck.rank >= minRank && deck.rank <= maxRank)) continue;
    if (format.value && deck.info.format !== format.value) continue;
    if (stage.value === 'prelim' ? !['qualifier','area','shop'].includes(deck.info.stage)
      : stage.value && deck.info.stage !== stage.value) continue;
    if (query && !deck.searchValues.some((value) => value.includes(query))) continue;
    const quantity = card.value ? deckCardCount(deck, card.value) : 0;
    if (card.value && !quantity) continue;
    if (stock.value === 'oshi' && !selections.items.includes('oshi:' + deck.oshi)) continue;
    const result = stock.value ? coverage(deck, collection.owned) : null;
    if (result && !result.full) continue;
    if (stock.value === 'ready' && !result.complete) continue;
    if (stock.value === 'near' && (result.complete || result.required - result.held > 5)) continue;
    matches.push({ deck, quantity, result });
  }
  if (stock.value) matches.sort((a,b) => b.result.held - a.result.held);
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  page = Math.min(Math.max(page, 1), pageCount);
  saveBrowseState(filters, page);
  const selectedButton = rankButtons.find((button) => button.dataset.rank === selectedRank);
  for (const button of rankButtons) button.setAttribute('aria-pressed', String(button === selectedButton));
  rankDetail.value = [...rankDetail.options].some((option) => option.value === selectedRank) ? selectedRank : '';
  const label = selectedRank && (selectedButton?.textContent.trim() || rankDetail.selectedOptions[0]?.textContent);
  rankDetails.querySelector('summary').textContent = !selectedButton && label ? `순위 상세 · ${label}` : '순위 상세';
  let result = `대회 덱 ${matches.length.toLocaleString('ko')}개`;
  if (!matches.length) {
    result = card.value && !query && !selectedRank
      ? '수집된 대회 덱에 이 카드의 채용 기록이 없어요.'
      : '검색 결과가 없어요. 검색어나 필터를 바꿔 보세요.';
  }
  if (stock.value && !collection.ready) {
    matches.length = 0;
    result = collection.error || '컬렉션을 불러오는 중…';
  } else if (stock.value === 'oshi' && !selections.items.some(key => key.startsWith('oshi:'))) {
    result = '내 HOLOCA 마이페이지에서 오시를 선택하세요.';
  } else if (stock.value && !matches.length) result = '조건에 맞는 대회 덱이 없습니다. 보유 수량이나 다른 필터를 확인하세요.';
  status.textContent = label ? `${label} · ${result}` : result;
  byId('deck-list').replaceChildren(
    ...matches.slice((page - 1) * pageSize, page * pageSize).map(({ deck, quantity, result }) => deckEntry(deck, quantity, result)),
  );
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
    decks = data.decks.map(deck => {
      const info = tournamentInfo(deck);
      const searchValues = [deck.title, deck.oshi, ...oshiNames(deck.oshi), deck.event, deck.code,
        formatNames[info.format], stageNames[info.stage], ...groups.flatMap(([key]) => Object.keys(deck[key]))];
      return { ...deck, info, searchValues: searchValues.filter(Boolean).map(normalize) };
    });
    for (const [control,names] of [[format,formatNames],[stage,{prelim:'예선 전체',...stageNames}]]) {
      for (const [key,label] of Object.entries(names)) {
        if (key === 'prelim' || decks.some(deck => deck.info[control.name] === key)) control.add(new Option(label,key));
      }
      control.value = params.get(control.name) ?? '';
      if (control.selectedIndex < 0) control.value = '';
      control.disabled = false;
      control.addEventListener('change', () => { page = 1; render(); });
    }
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
    byId('deck-card-clear').disabled = false;
    render();
  } catch (error) {
    console.error('대회 덱 로드 실패', error);
    status.textContent = '대회 덱을 불러오지 못했어요. 페이지를 새로고침해 주세요.';
  }
}

function clearRankAnimation() {
  rankAnimation?.cancel();
  rankAnimation = undefined;
  rankIndicator.hidden = true;
}

function animateRankSelection(from, button) {
  const to = button.getBoundingClientRect();
  const group = rankOptions.getBoundingClientRect();
  Object.assign(rankIndicator.style, {
    left: `${to.left - group.left}px`,
    top: `${to.top - group.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`,
  });
  rankIndicator.hidden = false;
  rankAnimation = rankIndicator.animate([
    { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` },
    { transform: 'none' },
  ], { duration: motionTiming.selection, easing: easeOut });
  rankAnimation.onfinish = clearRankAnimation;
}

function updateRank(value, pointerButton) {
  const previous = rankButtons.find((button) => button.dataset.rank === rank.value);
  const from = pointerButton && previous && previous !== pointerButton && rankMotion.matches
    ? (rankAnimation ? rankIndicator : previous).getBoundingClientRect()
    : null;
  if (value !== rank.value || !pointerButton) clearRankAnimation();
  rank.value = value;
  page = 1;
  render();
  if (from) animateRankSelection(from, pointerButton);
}

for (const button of rankButtons) {
  button.addEventListener('click', (event) => updateRank(button.dataset.rank, event.detail > 0 ? button : null));
}
rankMotion.addEventListener('change', clearRankAnimation);
rankDetail.addEventListener('change', () => updateRank(rankDetail.value));
search.addEventListener('input', () => { page = 1; render(); });
byId('deck-card-clear').addEventListener('click', () => {
  card.value = '';
  byId('deck-card-filter').hidden = true;
  byId('deck-card-label').textContent = '';
  page = 1;
  render();
  search.focus();
});
for (const [id, delta] of [['deck-prev', -1], ['deck-next', 1]]) {
  byId(id).addEventListener('click', () => {
    page += delta;
    render();
    status.focus({ preventScroll: true });
    status.scrollIntoView({ block: 'start' });
  });
}
const view = params.get('view');
if (view === 'types' || view === 'cards' || view === 'winners') {
  byId('deck-records').hidden = true;
  const root = byId('discovery');
  root.hidden = false;
  for (const a of document.querySelectorAll('.deck-views a')) {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  root.textContent = '대회 통계를 불러오는 중…';
  const module = view === 'winners' ? import('./winning-decks-view.mjs') : import('./deck-discovery-view.mjs?v=tournament-format');
  module.then(({ mountDiscovery }) => mountDiscovery(root,view,params))
    .catch(() => { root.textContent = '통계를 열지 못했어요. 페이지를 새로고침해 주세요.'; });
} else {
  bindTranslationToggle(() => { if (decks.length) render(); });
  if (stock.value) collection.start();
  if (stock.value === 'oshi') startSelections();
  stock.onchange = () => {
    page = 1;
    if (stock.value) collection.start();
    if (stock.value === 'oshi') startSelections();
    render();
  };
  collection.addEventListener('change', () => { if (stock.value && decks.length) render(); });
  selections.addEventListener('change', () => { if (stock.value === 'oshi' && decks.length) render(); });
  load();
}
