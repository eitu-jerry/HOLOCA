import "./record-preview.mjs";
import { memberPicks } from './selections.mjs';
import { artwork } from './card-dialog.mjs?v=tournament-format';
import { favorites } from './site-account.mjs';
import { selections, startSelections, selectionButton, copySelections } from './selection-ui.mjs';
import { loadLibraryCardData } from './card-data.mjs?v=printing-audit';
import { deckTitle, element, oshiNames } from './deck-view.mjs?v=tournament-format';
import { DeckStorage } from './deck-storage.mjs';

const byId = id => document.getElementById(id);
const api = selections.api;
const cards = new Map(), members = new Map(), decks = new Map();
const picker = byId('member-picker');
const search = byId('member-search');
const copy = byId('copy-guest');
const empty = text => element('p', text, 'profile-empty');
const selected = kind => selections.items.filter(key => key.startsWith(kind + ':')).map(key => key.slice(kind.length + 1));
const library = query => './?' + new URLSearchParams({ q: query, previews: '1' });

function link(text, href) {
  const a = element('a', text);
  a.href = href;
  return a;
}

function row(content, button) {
  const line = element('div', '', 'profile-row');
  line.append(content, button);
  return line;
}

function cardTile(number) {
  const card = cards.get(number);
  const tile = element('div', '', 'savable-card');
  const a = link('', library(number));
  a.append(artwork(card || {}, true));
  a.append(element('strong', card?.name || number), element('small', number));
  tile.append(a, selectionButton('card:' + number, number + ' 즐겨찾기'));
  return tile;
}

function deckRow(code) {
  const deck = decks.get(code);
  const name = deck ? deckTitle(deck) : '대회 덱';
  const a = link(name, deck ? './deck.html?code=' + encodeURIComponent(code)
    : 'https://decklog-en.bushiroad.com/ja/view/' + encodeURIComponent(code));
  a.append(element('small', [code, deck?.event_date, deck?.placement].filter(Boolean).join(' · ')));
  return row(a, selectionButton('deck:' + code, name + ' ' + code + ' 덱 즐겨찾기'));
}

function fill(id, nodes, message) {
  byId(id).replaceChildren(...(nodes.length ? nodes : [empty(message)]));
}

function renderMembers() {
  const normalize = s => s.normalize('NFKC').toLowerCase().replace(/\s/g, '');
  const hits = [...members].filter(([id, name]) => [name, id, ...oshiNames(id)]
    .some(alias => normalize(alias).includes(normalize(search.value))));
  hits.sort((a,b) => a[1].localeCompare(b[1], 'ko'));
  fill('members', hits.map(([id, name]) => selectionButton('oshi:' + id, name + ' 내 오시', name)), '일치하는 멤버가 없습니다.');
}

function render() {
  const focus = document.activeElement?.dataset.selection;
  const container = document.activeElement?.closest('[id]');
  const oshi = selected('oshi');
  byId('storage-mode').textContent = api.session ? '계정에 저장' : '이 기기에 저장';
  copy.hidden = !api.session || !selections.guest().some(key => !selections.items.includes(key));
  fill('my-oshi', oshi.map(id => {
    const name = members.get(id) || id;
    return row(link(name, library(id)), selectionButton('oshi:' + id, name + ' 내 오시'));
  }), '좋아하는 멤버를 선택하면 관련 카드와 최근 입상 덱을 모아 볼 수 있어요.');
  byId('oshi-feed').hidden = !oshi.length;
  const related = [...cards.values()].filter(card => oshi.includes(card.translations.ja?.name));
  related.sort((a,b) => Number(Boolean(b.preview)) - Number(Boolean(a.preview)) || Number(b.id || 0) - Number(a.id || 0));
  fill('oshi-cards', memberPicks(related, oshi, card => card.translations.ja.name, 6).map(card => cardTile(card.cardNumber)), '표시할 카드가 없습니다.');
  const ranked = [...decks.values()].filter(deck => oshi.includes(deck.oshi) && deck.rank > 0 && deck.rank <= 4)
    .sort((a,b) => (b.event_date || '').localeCompare(a.event_date || ''));
  fill('oshi-decks', memberPicks(ranked, oshi, deck => deck.oshi, 4).map(deck => deckRow(deck.code)), '아직 등록된 입상 덱이 없습니다.');
  fill('my-cards', selected('card').reverse().map(cardTile), '카드 목록이나 상세 화면에서 ☆을 눌러 저장하세요.');
  fill('my-decks', selected('deck').reverse().map(deckRow), '대회 덱에서 ☆을 눌러 저장하세요.');
  if (focus && container) {
    const buttons = [...container.querySelectorAll('[data-selection]')];
    const target = buttons.find(b => b.dataset.selection === focus) || buttons[0] || container.closest('section')?.querySelector('a,button');
    if (target) requestAnimationFrame(() => target.focus({ preventScroll: true }));
  }
}

function renderVenues() {
  fill('my-venues', favorites.names.map(name => {
    const remove = element('button', '해제', 'secondary');
    remove.setAttribute('aria-label', name + ' 즐겨찾기 해제');
    remove.onclick = async () => {
      remove.disabled = true;
      try { await favorites.set(name, false); }
      catch (e) { window.alert(e.message); }
      finally { remove.disabled = false; }
    };
    return row(element('span', name), remove);
  }), '대회 일정에서 매장 옆 ☆을 눌러 저장하세요.');
}

let current;
async function refreshPersonal() {
  const owner = current = api.session;
  byId('my-drafts').replaceChildren();
  byId('my-venues').replaceChildren();
  favorites.refresh().catch(e => {
    if (owner === api.session) byId('my-venues').replaceChildren(empty(e.message));
  });
  const store = new DeckStorage(api);
  try {
    const rows = await store.refresh();
    if (owner !== api.session) return;
    fill('my-drafts', rows.map(({ deck }) => {
      const a = link(deck.name, './deck-builder.html?' + new URLSearchParams({ saved: deck.id }));
      a.className = 'profile-row';
      return a;
    }), '덱 빌더에서 처음으로 저장한 덱이 여기에 표시됩니다.');
  } catch (e) {
    if (owner === api.session) byId('my-drafts').replaceChildren(empty(e.message));
  }
}

byId('choose-oshi').onclick = () => {
  search.value = '';
  renderMembers();
  picker.showModal();
};
byId('done').onclick = () => picker.close();
search.oninput = renderMembers;
copy.onclick = copySelections;
selections.addEventListener('change', () => {
  render();
  if (current !== api.session) refreshPersonal();
});
favorites.addEventListener('change', renderVenues);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshPersonal(); });
startSelections();
render();
if (current !== api.session) refreshPersonal();

const results = await Promise.allSettled([
  loadLibraryCardData(),
  fetch('./data/tournament-decks.json').then(r => r.json()),
]);
if (results[0].status === 'fulfilled') {
  for (const card of results[0].value.incoming) {
    if (!cards.has(card.cardNumber)) cards.set(card.cardNumber, card);
    if (card.cardTypeCode === 'oshiCharacter') members.set(card.translations.ja.name, card.name);
  }
  byId('choose-oshi').disabled = false;
}
if (results[1].status === 'fulfilled') {
  for (const deck of results[1].value.decks) if (!decks.has(deck.code)) decks.set(deck.code, deck);
}
byId('catalog-status').textContent = results.some(r => r.status === 'rejected')
  ? '일부 정보를 불러오지 못했습니다. 새로고침해 주세요.' : '';
render();
