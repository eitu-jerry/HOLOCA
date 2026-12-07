import { artwork, clearCardDetailPresentation, showCard, translationText, types } from './card-dialog.mjs?v=effect-color-priority';
import { printingKey } from './card-printing.mjs';
import { builderPrintingKey, previewDeckIssues, previewLabel, savedPreviewLabel } from './card-previews.mjs';
import { bindCardModal } from './card-modal.mjs';
import { element, groups } from './deck-view.mjs?v=type-review';
import { loadBuilderCardData, loadSnapshot, prepareCards, readJson, searchKey } from './deck-builder-catalog.mjs?v=printing-audit';
import { changeQuantity, createDeck, deckIssues, deckPrintings, deckText, groupTotal } from './deck-builder-model.mjs?v=card-previews';

const byId = (id) => document.getElementById(id);
const storagePrefix = 'holoca.builder.deck.v1.';
const lastDeckKey = 'holoca.builder.last';
const pageSize = 24;
const bloomLabels = { debut: 'Debut', first: '1st', second: '2nd', spot: 'Spot' };
const savedDecks = new Map();
const unsavedDecks = new Set();
const picker = byId('saved-decks');
const nameInput = byId('builder-name');
const search = byId('builder-search');
const type = byId('builder-type');
const color = byId('builder-color');
const includePreviews = byId('builder-include-previews');
const workspace = byId('builder-workspace');
const deckTab = workspace.querySelector('.builder-switch [data-pane="deck"]');
const desktop = matchMedia('(min-width: 46.001rem)');
const layoutButtons = workspace.querySelectorAll('.builder-layout-actions button');
const deckPanel = byId('builder-deck');
const dialog = byId('detail');
const openModal = bindCardModal(dialog);
const more = byId('builder-more');
const tournamentData = readJson('./data/tournament-decks.json', { cache: 'no-cache' });
const foilObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
  for (const { target, intersectionRatio } of entries) {
    target.toggleAttribute('data-foil-visible', intersectionRatio >= .15);
  }
}, { threshold: .15 }) : null;
workspace.addEventListener('animationstart', (event) => {
  if (event.animationName !== 'detail-foil-travel' || event.pseudoElement !== '::before') return;
  if (!event.target.closest('.builder-art-button[data-foil-visible]')) return;
  // Use the document timeline so a card entering the view joins the current cycle.
  for (const animation of event.target.getAnimations({ subtree: true })) {
    if (animation.animationName === 'detail-foil-travel' || animation.animationName === 'detail-foil-glow') {
      animation.startTime = 0;
    }
  }
});
let deck;
let cards = [];
let matches = [];
let visibleCount = 0;
let cardsByNumber = new Map();
let cardsByPrinting = new Map();
let cardGroups = new Map();
let unlimitedCopies = new Set();
let cardDetails;
let catalogUnavailable = false;
let snapshotOnly = false;

function deckLabel(draft) {
  return draft.name.trim() || '새 덱';
}

function isSavedDeck(value, id) {
  return value?.id === id && typeof value.name === 'string' && groups.every(([key]) =>
    value[key] && typeof value[key] === 'object' && !Array.isArray(value[key]) &&
    Object.values(value[key]).every((count) => Number.isSafeInteger(count) && count > 0));
}

function loadSavedDecks() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(storagePrefix)) continue;
      const id = key.slice(storagePrefix.length);
      try {
        const stored = JSON.parse(localStorage.getItem(key));
        if (isSavedDeck(stored, id)) savedDecks.set(id, stored);
      } catch {
        // A single unreadable entry does not block other drafts.
      }
    }
    return localStorage.getItem(lastDeckKey);
  } catch {
    return null;
  }
}

function persist(next, writeDeck = true) {
  deck = next;
  savedDecks.set(deck.id, deck);
  const status = byId('save-status');
  try {
    if (writeDeck || unsavedDecks.has(deck.id)) {
      localStorage.setItem(storagePrefix + deck.id, JSON.stringify(deck));
      unsavedDecks.delete(deck.id);
    }
    localStorage.setItem(lastDeckKey, deck.id);
    status.textContent = '이 브라우저에 자동 저장됨';
  } catch {
    if (writeDeck) unsavedDecks.add(deck.id);
    status.textContent = '저장할 수 없어요. 탭을 닫기 전에 덱 목록을 복사하세요.';
  }
}

function latestDeck(draft) {
  if (unsavedDecks.has(draft.id)) return draft;
  try {
    const latest = JSON.parse(localStorage.getItem(storagePrefix + draft.id));
    if (isSavedDeck(latest, draft.id)) return latest;
  } catch {
    // Editing remains available in memory when storage is unavailable.
  }
  return draft;
}

function edit(apply) {
  const next = structuredClone(latestDeck(deck));
  apply(next);
  persist(next);
}

function openDeck(next) {
  const alreadySaved = savedDecks.has(next.id);
  persist(latestDeck(next), !alreadySaved);
  nameInput.value = deck.name;
  picker.replaceChildren(...Array.from(savedDecks.values(), (draft) => new Option(deckLabel(draft), draft.id)));
  picker.value = deck.id;
  picker.disabled = nameInput.disabled = false;
  const source = byId('builder-source');
  source.hidden = !deck.sourceCode;
  if (deck.sourceCode) {
    source.href = `https://decklog-en.bushiroad.com/ja/view/${encodeURIComponent(deck.sourceCode)}`;
    source.textContent = `Deck Log 원본 · ${deck.sourceCode}`;
  }
  renderDeck();
  clearCopy();
}

function button(text, classes, action, label) {
  const control = element('button', text, classes);
  control.type = 'button';
  if (label) control.setAttribute('aria-label', label);
  control.addEventListener('click', action);
  return control;
}

function cardPreview(card, label, classes = 'builder-art-button') {
  const preview = button('', classes, () => openCard(card, preview), label);
  const rarity = card.rarityCode?.trim().toUpperCase() ?? '';
  preview.setAttribute('aria-haspopup', 'dialog');
  preview.dataset.rarity = rarity;
  preview.append(artwork(card, true));
  if (card.image && rarity && rarity !== 'C' && rarity !== 'U') foilObserver?.observe(preview);
  return preview;
}

function replaceCardPreviews(container, ...children) {
  if (foilObserver) {
    for (const preview of container.querySelectorAll('.builder-art-button[data-rarity]')) foilObserver.unobserve(preview);
  }
  container.replaceChildren(...children);
}

function openCard(card, opener) {
  openModal(() => {
    opener.focus({ preventScroll: true });
    if (card.id || card.preview) {
      showCard(dialog, card, cardDetails.translations, cardDetails.tagCatalog);
      return;
    }
    clearCardDetailPresentation(dialog);
    dialog.querySelector('#detail-title').textContent = card.name;
    const content = dialog.querySelector('#detail-content');
    const meta = element('div', '', 'detail-meta');
    meta.append(element('p', card.cardNumber, 'card-meta'),
      element('p', '저장된 카드 이미지입니다. 카드 효과는 카드 라이브러리에서 확인할 수 있어요.', 'status'));
    const link = element('a', '카드 라이브러리에서 검색');
    link.href = `./?q=${encodeURIComponent(card.cardNumber)}`;
    meta.append(link);
    content.replaceChildren(artwork(card, false), meta);
    content.classList.add('detail-ready');
    content.scrollTop = 0;
    dialog.showModal();
  });
}

function updateDeckLayout() {
  deckPanel.classList.toggle('builder-deck-expanded', desktop.matches
    ? workspace.dataset.layout === 'deck' : workspace.dataset.pane === 'deck');
}

function setLayout(layout) {
  workspace.dataset.layout = layout;
  for (const control of layoutButtons) {
    const panel = control.dataset.panel;
    const expanded = layout === 'both' || layout === panel;
    const label = panel === 'catalog' ? '카드 찾기' : '덱 구성';
    control.setAttribute('aria-expanded', String(expanded));
    control.textContent = `${label} ${expanded ? '접기' : '펼치기'}`;
  }
  updateDeckLayout();
}

function selectPane(pane) {
  workspace.dataset.pane = pane;
  updateDeckLayout();
  for (const toggle of workspace.querySelectorAll('.builder-switch button')) {
    toggle.setAttribute('aria-pressed', String(toggle.dataset.pane === pane));
  }
}

function printingCount(group, number, printing) {
  return deckPrintings(deck, group, number).find(([key]) => key === printing)?.[1] ?? 0;
}

function setQuantity(group, number, delta, printing) {
  edit((next) => changeQuantity(next, group, number, delta, printing));
  renderDeck();
  clearCopy();
  const count = deck[group][number] || 0;
  byId('builder-announcement').textContent = `${cardsByNumber.get(number)?.name ?? number} ${count}장`;
  for (const add of byId('builder-cards').querySelectorAll(`.builder-add[data-number="${CSS.escape(number)}"]`)) {
    if (add.dataset.group === group && add.dataset.printing === (printing ?? '')) {
      add.textContent = addLabel(printingCount(group, number, printing));
    }
  }
  return printingCount(group, number, printing);
}

function cardKind(card, group, unlimited = card?.unlimitedCopies) {
  const level = bloomLabels[card?.bloomLevelCode];
  const code = card?.cardTypeCode ?? { oshi_cards: 'oshiCharacter', cheer_deck: 'supportCheer' }[group];
  const type = types[code] ?? '메인 덱 카드';
  const kind = element('small', '', 'builder-card-kind');
  kind.dataset.group = group;
  if (unlimited) {
    kind.textContent = '엑스트라 Debut';
    kind.dataset.rule = 'extra';
    return kind;
  }
  function addToken(text, tone) {
    const token = element('span', text, 'builder-kind-token');
    token.dataset.tone = tone;
    kind.append(token);
  }
  if (level) {
    addToken(level, card.bloomLevelCode);
    kind.append(' ');
  }
  if (code === 'buzzCharacter') {
    addToken('Buzz', 'buzz');
    kind.append(' 홀로멤');
  } else if (type.endsWith(' (LIMITED)')) {
    kind.append(type.slice(0, -' (LIMITED)'.length), ' (');
    addToken('LIMITED', 'limited');
    kind.append(')');
  } else {
    kind.append(type);
  }
  return kind;
}

function findDeckCard(number, printing) {
  return printing ? cardsByPrinting.get(number)?.get(printing) : cardsByNumber.get(number);
}

function deckRow(group, number, printing, count, issue) {
  const item = element('li', '', 'builder-line');
  const representative = cardsByNumber.get(number);
  const card = findDeckCard(number, printing);
  const label = representative?.name || number;
  const details = element('div', '', 'builder-line-details');
  if (card) {
    const detail = button(label, 'builder-detail-link', () => openCard(card, detail));
    detail.setAttribute('aria-haspopup', 'dialog');
    details.append(detail);
  } else {
    details.append(element('strong', label));
  }
  if (label !== number) {
    const rarity = card?.rarityCode ?? printing;
    details.append(element('small', [number, rarity].filter(Boolean).join(' · ')));
  }
  details.append(cardKind(card ?? representative, group, unlimitedCopies.has(number)));
  const availability = savedPreviewLabel(card, printing);
  if (availability) details.append(element('small', availability, 'builder-preview-label'));
  if (issue) details.append(element('small', issue, 'builder-line-error'));
  const controls = element('div', '', 'builder-qty');
  const qty = element('span', String(count));
  const change = (delta) => {
    const rows = [...item.parentNode.children];
    const neighbor = item.nextElementSibling || item.previousElementSibling;
    const neighborIndex = rows.indexOf(neighbor);
    const section = item.closest('section');
    const nextCount = setQuantity(group, number, delta, printing);
    const replacement = byId(`deck-${group}`);
    const nextRow = [...replacement.querySelectorAll('[data-number]')].find((row) =>
      row.dataset.number === number && row.dataset.printing === (printing ?? ''));
    const fallbackIndex = neighborIndex > rows.indexOf(item) ? neighborIndex - 1 : neighborIndex;
    const fallback = replacement.querySelectorAll('.builder-line')[fallbackIndex];
    if (nextCount) nextRow.querySelector(delta < 0 ? '.builder-minus' : '.builder-plus').focus();
    else (fallback?.querySelector('.builder-minus') || byId(`${section.id}-title`)).focus();
  };
  controls.append(button('−', 'builder-minus', () => change(-1), `${label} ${number} 한 장 빼기`), qty,
    button('+', 'builder-plus', () => change(1), `${label} ${number} 한 장 더하기`));
  item.dataset.number = number;
  item.dataset.printing = printing ?? '';
  if (card) {
    item.append(cardPreview(card, `${label} ${number} 상세`, 'builder-deck-art builder-art-button'));
  } else {
    item.append(element('span', number, 'builder-deck-art art'));
  }
  item.append(details, controls);
  return item;
}

function renderDeck() {
  const report = deckIssues(deck, cardGroups, unlimitedCopies);
  const counts = [];
  const sections = groups.map(([key, label, target]) => {
    const total = groupTotal(deck[key]);
    counts.push(`${total}/${target}`);
    const section = element('section', '', 'builder-section');
    section.id = `deck-${key}`;
    const heading = element('h3', label);
    heading.id = `${section.id}-title`;
    heading.tabIndex = -1;
    const header = element('div', '', 'builder-section-title');
    header.append(heading, element('span', `${total}/${target}`, 'builder-count'));
    const meter = element('progress', '', 'builder-meter');
    meter.max = target;
    meter.value = Math.min(total, target);
    meter.setAttribute('aria-label', `${label} ${total}/${target}장`);
    if (total > target) meter.dataset.excess = '';
    section.append(header, meter);
    if (report.groups[key].length) section.append(element('p', report.groups[key][0],
      total > target ? 'builder-line-error' : 'builder-missing'));
    if (total) {
      const rows = element('ul', '', 'builder-lines');
      rows.append(...Object.keys(deck[key]).flatMap((number) =>
        deckPrintings(deck, key, number).map(([printing, count]) =>
          deckRow(key, number, printing, count, report.cards[key].get(number)))));
      section.append(rows);
    }
    return section;
  });
  replaceCardPreviews(byId('deck-sections'), ...sections);
  deckTab.textContent = `내 덱 · ${counts.join(' · ')}`;
  const status = byId('deck-check');
  status.textContent = report.complete ? '기본 구성 충족' : '수량 또는 카드 구성을 확인하세요.';
  status.dataset.complete = String(report.complete);
  const previewIssues = previewDeckIssues(deck, findDeckCard);
  const labels = [...previewIssues.values()].flatMap((entries) => [...entries]);
  const previewStatus = byId('deck-preview-status');
  previewStatus.hidden = !labels.length;
  previewStatus.textContent = labels.some((label) => label.startsWith('선공개'))
    ? '선공개 카드가 포함된 연습용 덱입니다.' : '공식 목록 대조 대기 카드가 포함되어 있습니다.';
  byId('copy-deck').disabled = !groups.some(([key]) => groupTotal(deck[key]));
}

function clearCopy() {
  byId('copy-status').textContent = '';
  byId('copy-text').hidden = true;
}

function addLabel(count) {
  return count ? `+ 추가 · ${count}장` : '+ 추가';
}

function cardTile(card) {
  const item = element('li', '', 'builder-tile');
  const name = translationText('strong', card.nameEntry);
  const meta = element('small', [card.cardNumber, card.rarityCode].filter(Boolean).join(' · '));
  item.append(cardPreview(card, `${card.name} ${card.cardNumber} 상세`));
  const info = element('div', '', 'builder-tile-info');
  info.append(name, meta, cardKind(card, card.group));
  const availability = previewLabel(card);
  if (availability) info.append(element('small', availability, 'builder-preview-label'));
  const printing = builderPrintingKey(card);
  const add = button(addLabel(printingCount(card.group, card.cardNumber, printing)), 'builder-add',
    () => setQuantity(card.group, card.cardNumber, 1, printing),
    `${card.name} ${meta.textContent} 추가`);
  add.dataset.group = card.group;
  add.dataset.number = card.cardNumber;
  add.dataset.printing = printing ?? '';
  item.append(info, add);
  return item;
}

function appendMatches() {
  byId('builder-cards').append(...matches.slice(visibleCount, visibleCount + pageSize).map(cardTile));
  visibleCount += pageSize;
  more.hidden = visibleCount >= matches.length;
}

function renderCatalog(limit = pageSize) {
  const query = searchKey(search.value);
  const selection = type.value;
  matches = cards.filter((card) => {
    if (!includePreviews.checked && previewLabel(card).startsWith('선공개')) return false;
    const typeMatches = !selection || selection === card.group ||
      (selection === 'character' && ['character', 'buzzCharacter'].includes(card.cardTypeCode)) ||
      (selection === 'support' && card.group === 'main_deck' && card.cardTypeCode?.startsWith('support'));
    return typeMatches && (!color.value || card.colorCodes.includes(color.value)) &&
      (!query || card.searchValues.some((value) => value.includes(query)));
  });
  byId('catalog-status').textContent = catalogUnavailable ? '카드 목록을 불러오지 못했어요. 새로고침해 주세요.'
    : matches.length ? `카드 ${matches.length.toLocaleString('ko')}개` : '검색 결과가 없어요. 검색어나 필터를 바꿔 보세요.';
  if (snapshotOnly) byId('catalog-status').append(' · 저장된 목록 · 확인된 종류와 색상으로 필터링');
  replaceCardPreviews(byId('builder-cards'));
  visibleCount = 0;
  while (visibleCount < Math.min(limit, matches.length)) appendMatches();
  more.hidden = visibleCount >= matches.length;
}

function useCatalog(snapshot, live, previews) {
  cardDetails = live ?? snapshot ?? { translations: {}, tagCatalog: new Map() };
  cards = prepareCards(snapshot?.incoming ?? [], live?.incoming, previews, cardDetails.translations);
  cardsByNumber = new Map();
  cardsByPrinting = new Map();
  cardGroups = new Map();
  unlimitedCopies = new Set();
  for (const card of cards) {
    if (!cardsByNumber.has(card.cardNumber)) cardsByNumber.set(card.cardNumber, card);
    const printing = builderPrintingKey(card);
    if (printing) {
      if (!cardsByPrinting.has(card.cardNumber)) cardsByPrinting.set(card.cardNumber, new Map());
      const variants = cardsByPrinting.get(card.cardNumber);
      if (!variants.has(printing)) variants.set(printing, card);
      const imageKey = printingKey(card.image ?? card.imageUrl);
      if (card.officialPrinting && imageKey && !variants.has(imageKey)) variants.set(imageKey, card);
    }
    cardGroups.set(card.cardNumber, card.group);
    if (card.unlimitedCopies) unlimitedCopies.add(card.cardNumber);
  }
  const focused = document.activeElement;
  const previous = focused.closest('.builder-tile')?.querySelector('.builder-add')?.dataset;
  search.disabled = type.disabled = color.disabled = false;
  includePreviews.disabled = !previews.length;
  snapshotOnly = !live;
  catalogUnavailable = false;
  renderCatalog(Math.max(pageSize, visibleCount));
  renderDeck();
  if (previous?.number) {
    const replacement = [...byId('builder-cards').querySelectorAll(`[data-number="${CSS.escape(previous.number)}"]`)]
      .find((button) => button.dataset.printing === previous.printing);
    (focused.classList.contains('builder-art-button')
      ? replacement?.closest('.builder-tile').querySelector('.builder-art-button') || search
      : replacement || search).focus({ preventScroll: true });
  }
}

async function loadCatalog() {
  const liveResult = loadBuilderCardData().catch(() => null);
  const [snapshot, previews] = await Promise.all([
    loadSnapshot(tournamentData).catch(() => null),
    readJson('./data/card-previews.json', { cache: 'no-cache' }).catch((error) => {
      console.warn('선공개 카드 목록 로드 실패', error);
      return [];
    }),
  ]);
  if (snapshot || previews.length) useCatalog(snapshot, null, previews);
  const live = await liveResult;
  if (live) useCatalog(snapshot, live, previews);
  else if (!snapshot && !previews.length) {
    catalogUnavailable = true;
    renderCatalog();
  }
}

async function initialize() {
  const last = loadSavedDecks();
  const params = new URLSearchParams(location.search);
  const code = params.get('from')?.trim().toUpperCase();
  if (code) {
    const notice = byId('import-status');
    notice.hidden = false;
    notice.textContent = '대회 덱 구성을 복사하는 중…';
    const data = await tournamentData.catch(() => null);
    const source = data?.decks.find((entry) => entry.code === code);
    if (source) {
      const images = await readJson('./data/deck-card-images.json').catch(() => ({}));
      openDeck(createDeck(crypto.randomUUID(), source, images));
      params.delete('from');
      const url = new URL(location.href);
      url.search = params.toString();
      history.replaceState(history.state, '', url);
      notice.textContent = '대회 덱을 내 덱에 복사했어요. 수량을 바꿔 나만의 덱을 만들어 보세요.';
      selectPane('deck');
      return;
    } else {
      notice.textContent = data ? '대회 덱을 찾을 수 없어요. 대회 덱 목록에서 다시 선택해 주세요.'
        : '대회 덱을 불러오지 못했어요. 페이지를 새로고침해 주세요.';
    }
  }
  openDeck(savedDecks.get(last) || savedDecks.values().next().value || createDeck(crypto.randomUUID()));
}

for (const control of layoutButtons) {
  control.addEventListener('click', () => {
    if (control.getAttribute('aria-expanded') === 'false') {
      setLayout('both');
    } else {
      setLayout(control.dataset.panel === 'catalog' ? 'deck' : 'catalog');
    }
  });
}
desktop.addEventListener('change', updateDeckLayout);
for (const control of workspace.querySelectorAll('.builder-switch button')) {
  control.addEventListener('click', () => {
    selectPane(control.dataset.pane);
    workspace.scrollIntoView({ block: 'start' });
  });
}
picker.addEventListener('change', () => {
  openDeck(savedDecks.get(picker.value));
  if (cards.length) renderCatalog();
});
byId('new-deck').addEventListener('click', () => {
  openDeck(createDeck(crypto.randomUUID()));
  byId('import-status').hidden = true;
  if (cards.length) renderCatalog();
  selectPane('deck');
  if (workspace.dataset.layout === 'catalog') setLayout('deck');
  nameInput.focus();
});
nameInput.addEventListener('input', () => {
  edit((next) => { next.name = nameInput.value; });
  picker.selectedOptions[0].textContent = deckLabel(deck);
  clearCopy();
});
search.addEventListener('input', () => renderCatalog());
type.addEventListener('change', () => renderCatalog());
color.addEventListener('change', () => renderCatalog());
includePreviews.addEventListener('change', () => renderCatalog());
more.addEventListener('click', () => {
  const first = byId('builder-cards').children.length;
  appendMatches();
  byId('builder-cards').children[first]?.querySelector('button')?.focus();
});
byId('copy-deck').addEventListener('click', async () => {
  const text = deckText(deck, previewDeckIssues(deck, findDeckCard));
  const status = byId('copy-status');
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = '덱 목록을 복사했어요.';
  } catch {
    const field = byId('copy-text');
    field.hidden = false;
    field.value = text;
    field.focus();
    field.select();
    status.textContent = '선택된 덱 목록을 복사해 주세요.';
  }
});
await initialize();
await loadCatalog();
