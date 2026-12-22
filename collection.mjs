import './site-account.mjs';
import { collection } from './collection-store.mjs';
import { ownedKey, wishKey, shopping } from './collection-model.mjs';
import { quantity } from './collection-ui.mjs';
import { loadLibraryCardData } from './card-data.mjs?v=printing-audit';
import { artwork } from './card-dialog.mjs?v=tournament-format';
import { element as el } from './deck-view.mjs';
import { selections, startSelections } from './selection-ui.mjs';

const get = id => document.getElementById(id);
const search = get('stock-search'), product = get('stock-product'), member = get('stock-member');
const status = get('stock-status'), list = get('stock-list'), more = get('stock-more');
const buttons = [...document.querySelectorAll('.stock-views button')];
const params = new URLSearchParams(location.search);
let view = buttons.find(b => b.dataset.view === params.get('view'))?.dataset.view || 'all';
search.value = params.get('q') || '';
const compact = matchMedia('(max-width: 40rem)');
function layoutFilters() {
  get('stock-filter-options').open = !compact.matches || !!(product.value || member.value);
}
compact.addEventListener('change', layoutFilters);
layoutFilters();
let cards, limit = 24;
const byNumber = new Map();
const knownPrintings = new Set();
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s/g, '');
const ja = card => card.translations?.ja?.name;
const want = number => collection.counts[wishKey(number)] || 0;
const have = card => collection.counts[ownedKey(card)] || 0;

function entry(card) {
  const number = card.cardNumber;
  const row = el('article', '', 'stock-entry');
  const a = el('a');
  a.href = './?' + new URLSearchParams({q:number, previews:'1'});
  a.setAttribute('aria-label', number + ' 카드 보기');
  a.append(artwork(card, true));
  const info = el('div');
  info.append(el('strong', card.name || number), el('small', [number, view !== 'wish' && card.rarityCode].filter(Boolean).join(' · ')));
  const total = collection.owned[number] || 0;
  const missing = Math.max(0, want(number) - total);
  const summary = el('span', '총 ' + total + '장' + (want(number) ? missing ? ' · ' + missing + '장 부족' : ' · 목표 달성' : ''));
  info.append(summary);
  const controls = el('div', '', 'stock-quantities');
  if (view !== 'wish') controls.append(quantity(ownedKey(card), '보유', number + ' ' + (card.rarityCode || '')));
  else {
    const edit = el('a', '판본별 보유량 수정');
    edit.href = './collection.html?q=' + encodeURIComponent(number);
    info.append(edit);
  }
  controls.append(quantity(wishKey(number), '목표', number));
  row.append(a, info, controls);
  return row;
}

function render() {
  if (!cards) return;
  const focused = document.activeElement;
  const prior = focused?.closest('.stock-entry');
  const index = [...list.children].indexOf(prior);
  const offset = prior ? [...prior.querySelectorAll('button,input')].indexOf(focused) : -1;
  const wish = view === 'wish';
  for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  get('stock-mode').textContent = collection.owner ? '계정에 저장' : '이 기기에 저장';
  get('merge-stock').hidden = !collection.owner;
  get('merge-stock').disabled = !collection.ready || collection.busy;
  get('retry-stock').hidden = !collection.error;
  const filters = [product, member].filter(control => control.value);
  get('stock-filter-options').querySelector('summary').textContent =
    '상품·멤버 필터' + (filters.length ? ' (' + filters.length + ')' : '');
  const query = normalize(search.value);
  const scope = cards.filter(card => (!product.value || card.cardSets?.includes(product.value)) &&
    (!member.value || (member.value === 'mine' ? selections.items.includes('oshi:' + ja(card)) : ja(card) === member.value)) &&
    (!query || card.search.includes(query)));
  const collected = scope.filter(have);
  const count = collected.reduce((n, card) => n + have(card), 0);
  const progress = get('stock-progress');
  progress.max = scope.length || 1;
  progress.value = collected.length;
  get('stock-count').textContent = '보유 ' + count.toLocaleString('ko') + '장';
  get('stock-rate').textContent = collected.length + ' / ' + scope.length + '판본 · ' +
    (scope.length ? (100 * collected.length / scope.length).toFixed(1) : 0) + '%';
  let matches = scope;
  if (wish) {
    const unique = new Map();
    for (const card of scope) if (want(card.cardNumber) && !unique.has(card.cardNumber)) unique.set(card.cardNumber, card);
    for (const key of Object.keys(collection.counts)) {
      if (!key.startsWith('wish:')) continue;
      const number = key.slice(5);
      if (!byNumber.has(number) && !member.value && !product.value && normalize(number).includes(query))
        unique.set(number, {cardNumber:number});
    }
    matches = [...unique.values()];
  } else if (view === 'owned') matches = collected;
  else if (view === 'missing') matches = scope.filter(card => !have(card));
  // Keep retired preview printings editable even after the catalog changes.
  if (view === 'owned' && !product.value && !member.value) {
    for (const key of Object.keys(collection.counts)) {
      if (!key.startsWith('own:') || knownPrintings.has(key)) continue;
      const [, number, id] = key.split(':');
      const name = byNumber.get(number)?.name || number;
      if (normalize(number + name).includes(query)) matches.push({cardNumber:number, id, name, rarityCode:'이전 판본'});
    }
  }
  const shoppingList = shopping(collection.counts);
  const lines = wish ? matches.filter(c => shoppingList[c.cardNumber]).map(c =>
    [c.cardNumber, c.name, shoppingList[c.cardNumber] + '장'].filter(Boolean).join(' · ')) : [];
  const download = get('export-stock');
  download.hidden = !wish;
  download.disabled = !lines.length;
  download.onclick = () => {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + lines.join('\n')], {type:'text/plain;charset=utf-8'}));
    a.download = 'HOLOCA-장보기.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  status.textContent = collection.error || (!collection.ready ? '저장 목록을 불러오는 중…'
    : matches.length ? wish ? '목표 ' + matches.length + '종 · 구매 필요 ' + lines.length + '종' : matches.length + '개 판본'
    : member.value === 'mine' && !selections.items.some(key => key.startsWith('oshi:')) ? '마이페이지에서 오시를 설정하세요.'
    : wish ? '표시할 항목이 없습니다. 카드의 목표 수량을 설정하거나 필터를 바꿔 보세요.' : '조건에 맞는 카드가 없습니다.');
  more.hidden = matches.length <= limit;
  list.replaceChildren(...matches.slice(0, limit).map(entry));
  if (offset >= 0) list.children[index]?.querySelectorAll('button,input')[offset]?.focus({ preventScroll:true });
}

function filter() {
  limit = 24;
  const url = new URL(location.href);
  for (const [key, value] of Object.entries({q:search.value, product:product.value, member:member.value, view:view === 'all' ? '' : view}))
    if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
  history.replaceState(history.state, '', url);
  render();
}
search.oninput = filter;
product.onchange = member.onchange = filter;
for (const b of buttons) b.onclick = () => { view = b.dataset.view; filter(); };
more.onclick = () => { limit += 24; render(); };
get('retry-stock').onclick = () => collection.refresh();
get('merge-stock').onclick = async () => {
  if (!confirm('판본별 보유량과 카드별 목표 중 더 큰 수량을 계정에 저장합니다. 기기 원본은 유지됩니다. 복사할까요?')) return;
  try { await collection.copyGuest(); status.textContent = '기기 기록을 계정에 복사했습니다.'; }
  catch (error) { window.alert(error.message); }
};
collection.addEventListener('change', render);
selections.addEventListener('change', () => { if (member.value === 'mine') render(); });
collection.start();
startSelections();
try {
  const { incoming, translations } = await loadLibraryCardData();
  cards = incoming.map(card => ({...card, search:normalize([card.name,ja(card),card.cardNumber,card.rarityCode].join(' '))}));
  const members = new Map();
  for (const card of cards) {
    byNumber.set(card.cardNumber, card);
    knownPrintings.add(ownedKey(card));
    if (card.cardTypeCode === 'oshiCharacter') members.set(ja(card), card.name);
  }
  for (const [id,name] of [...members].sort((a,b) => a[1].localeCompare(b[1],'ko'))) member.add(new Option(name,id));
  for (const set of new Set(cards.flatMap(c => c.cardSets || []))) product.add(new Option(translations[set] || set,set));
  for (const control of [member,product]) control.value = params.get(control === member ? 'member' : 'product') || '';
  layoutFilters();
  render();
} catch (error) {
  console.error(error);
  status.textContent = '카드 목록을 불러오지 못했습니다. 새로고침해 주세요.';
}
