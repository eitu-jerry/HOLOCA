import { artwork, clearCardDetailPresentation, showCard, translationText, types } from './card-dialog.mjs?v=archive-detail';
import { printingKey } from './card-printing.mjs';
import { builderPrintingKey, previewDeckIssues, previewLabel } from './card-previews.mjs';
import { bindCardModal } from './card-modal.mjs';
import { element, groups } from './deck-view.mjs?v=type-review';
import { loadBuilderCardData, loadSnapshot, prepareCards, readJson, searchKey } from './deck-builder-catalog.mjs?v=printing-audit';
import { analyzeMainDeck, changeQuantity, createDeck, deckIssues, deckPrintings, deckText, groupTotal, orderedDeckNumbers, parseDeckText } from './deck-builder-model.mjs?v=combined-sort';

const byId = (id) => document.getElementById(id);
const storagePrefix = 'holoca.builder.deck.v1.';
const lastDeckKey = 'holoca.builder.last';
const pageSize = 24;
const bloomLabels = { debut: 'Debut', first: '1st', second: '2nd', spot: 'Spot' };
const savedDecks = new Map();
const unsavedDecks = new Set();
const picker = byId('saved-decks');
const importButton = byId('open-deck-import');
const importDialog = byId('deck-import-dialog');
const importInput = byId('deck-import-text');
const importError = byId('deck-import-error');
const importStatus = byId('import-status');
const nameInput = byId('builder-name');
const search = byId('builder-search');
const type = byId('builder-type');
const color = byId('builder-color');
const includePreviews = byId('builder-include-previews');
const workspace = byId('builder-workspace');
const deckTab = workspace.querySelector('.builder-switch [data-pane="deck"]');
const layoutButtons = workspace.querySelectorAll('.builder-layout-actions button');
const results = byId('builder-cards');
const catalogScroll = byId('builder-catalog-scroll');
const viewButtons = workspace.querySelectorAll('.builder-view-switch button');
const dialog = byId('detail');
const openModal = bindCardModal(dialog);
const analyzeButton = byId('builder-analyze');
const deckSort = byId('builder-deck-sort');
const announcement = byId('builder-announcement');
const feedbackMotion = matchMedia('(prefers-reduced-motion: no-preference)');
const copyButton = byId('copy-deck');
const copyStatus = byId('copy-status');
const copyText = byId('copy-text');
const analysisDialog = byId('deck-analysis');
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
    status.textContent = '';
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
  clearFeedback();
  clearCopy();
}

function button(text, classes, action, label) {
  const control = element('button', text, classes);
  control.type = 'button';
  if (label) control.setAttribute('aria-label', label);
  control.addEventListener('click', action);
  return control;
}

function cardPreview(card, label, remove) {
  const preview = button('', 'builder-art-button', () => openCard(card, preview, remove), label);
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

function openCard(card, opener, remove) {
  openModal(() => {
    opener.focus({ preventScroll: true });
    if (card.id || card.preview) {
      showCard(dialog, card, cardDetails.translations, cardDetails.tagCatalog);
    } else {
      showSavedCard(card);
    }
    if (remove) {
      const action = button('덱에서 한 장 빼기', 'secondary builder-remove-detail', () => {
        dialog.close();
        remove();
      });
      dialog.querySelector('.detail-meta').append(action);
    }
  });
}

function showSavedCard(card) {
  clearCardDetailPresentation(dialog);
  dialog.querySelector('#detail-title').textContent = card.name;
  const content = dialog.querySelector('#detail-content');
  const meta = element('div', '', 'detail-meta');
  meta.append(element('p', card.cardNumber, 'card-meta'),
    element('p', '카드 효과는 카드 라이브러리에서 확인할 수 있어요.', 'status'));
  const link = element('a', '카드 라이브러리에서 검색');
  link.href = `./?q=${encodeURIComponent(card.cardNumber)}`;
  meta.append(link);
  content.replaceChildren(artwork(card, false), meta);
  content.classList.add('detail-ready');
  content.scrollTop = 0;
  dialog.showModal();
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
}

function selectPane(pane) {
  workspace.dataset.pane = pane;
  for (const toggle of workspace.querySelectorAll('.builder-switch button')) {
    toggle.setAttribute('aria-pressed', String(toggle.dataset.pane === pane));
  }
}

function printingCount(group, number, printing) {
  return deckPrintings(deck, group, number).find(([key]) => key === printing)?.[1] ?? 0;
}

function setQuantity(group, number, delta, printing) {
  let previous;
  edit((next) => {
    previous = next[group][number] ?? 0;
    if (group === 'oshi_cards' && delta > 0) {
      next.oshi_cards = {};
      if (next.printings) delete next.printings.oshi_cards;
    }
    changeQuantity(next, group, number, delta, printing);
  });
  renderDeck();
  clearCopy();
  const count = deck[group][number] ?? 0;
  const changed = findDeckCard(number, printing) ?? cardsByNumber.get(number);
  const name = changed?.nameEntry
    ? translationText('strong', changed.nameEntry)
    : element('strong', changed?.name ?? number);
  const action = count === previous ? '선택됨' : count > previous ? '추가' : '제거';
  const printingTotal = printingCount(group, number, printing);
  const detail = printingTotal === count ? `현재 ${count}장` : `이 인쇄판 ${printingTotal}장 · 전체 ${count}장`;
  showFeedback(name, element('span', `${action} · ${detail}`));
  const section = byId(`deck-${group}`);
  const tile = [...section.querySelectorAll('.builder-line')].findLast((item) =>
    item.dataset.number === number && item.dataset.printing === (printing ?? ''));
  if (tile) {
    quantityBadge = element('span', `${printingTotal}장`, 'builder-quantity-badge');
    quantityBadge.setAttribute('aria-hidden', 'true');
    tile.append(quantityBadge);
  } else {
    markQuantity(section.querySelector('.builder-count'));
  }
  for (const add of results.querySelectorAll(`.builder-add[data-group="${group}"]`)) {
    if (group === 'oshi_cards' || add.dataset.number === number) {
      add.textContent = addLabel(group, printingCount(group, add.dataset.number, add.dataset.printing || null));
      if (add.dataset.number === number && add.dataset.printing === (printing ?? '')) markQuantity(add);
    }
  }
}

let feedbackTimer;
let feedbackAnimation;
let quantityBadge;
let markedQuantities = [];
const feedbackIn = { opacity: 1, transform: 'translateY(0)' };
const feedbackOut = { opacity: 0, transform: 'translateY(16px)' };
const feedbackTiming = { duration: 200, easing: 'cubic-bezier(.23, 1, .32, 1)' };

function markQuantity(control) {
  control.dataset.quantityChanged = '';
  markedQuantities.push(control);
}

function clearQuantityMarks() {
  quantityBadge?.remove();
  quantityBadge = undefined;
  for (const control of markedQuantities) delete control.dataset.quantityChanged;
  markedQuantities = [];
}

function feedbackPosition() {
  const { opacity, transform } = getComputedStyle(announcement);
  return { opacity, transform };
}

function clearFeedback() {
  clearTimeout(feedbackTimer);
  clearQuantityMarks();
  if (!announcement.hasAttribute('data-visible')) return;
  delete announcement.dataset.visible;
  const from = feedbackAnimation?.playState === 'running' ? feedbackPosition() : feedbackIn;
  feedbackAnimation?.cancel();
  if (!feedbackMotion.matches) {
    announcement.replaceChildren();
    return;
  }
  const exit = announcement.animate([from, feedbackOut], { ...feedbackTiming, fill: 'forwards' });
  feedbackAnimation = exit;
  exit.onfinish = () => {
    if (feedbackAnimation !== exit) return;
    announcement.replaceChildren();
    exit.cancel();
    feedbackAnimation = undefined;
  };
}

function showFeedback(...content) {
  clearTimeout(feedbackTimer);
  clearQuantityMarks();
  let from = feedbackOut;
  if (announcement.hasAttribute('data-visible')) {
    from = { opacity: .85, transform: 'translateY(10px)' };
  } else if (feedbackAnimation) {
    from = feedbackPosition();
  }
  feedbackAnimation?.cancel();
  announcement.replaceChildren(...content);
  announcement.dataset.visible = '';
  feedbackAnimation = feedbackMotion.matches
    ? announcement.animate([from, feedbackIn], { ...feedbackTiming, fill: 'backwards' })
    : undefined;
  feedbackTimer = setTimeout(clearFeedback, 2800);
}

feedbackMotion.addEventListener('change', () => {
  if (feedbackMotion.matches) return;
  feedbackAnimation?.cancel();
  feedbackAnimation = undefined;
  if (!announcement.hasAttribute('data-visible')) announcement.replaceChildren();
});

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

function deckTile(group, number, printing) {
  const item = element('li', '', 'builder-line');
  item.dataset.number = number;
  item.dataset.printing = printing ?? '';
  const card = findDeckCard(number, printing) ?? { name: cardsByNumber.get(number)?.name ?? number, cardNumber: number };
  const remove = () => {
    if (!item.isConnected) return;
    const sectionId = item.closest('section').id;
    const index = Array.from(item.parentElement.children).indexOf(item);
    const restoreFocus = document.activeElement === preview;
    setQuantity(group, number, -1, printing);
    if (restoreFocus) {
      const tiles = byId(sectionId).querySelectorAll('.builder-art-button');
      (tiles[Math.min(index, tiles.length - 1)] ?? byId(`${sectionId}-title`)).focus({ preventScroll: true });
    }
  };
  const label = [...new Set([card.name, number])].join(' ');
  const preview = cardPreview(card, `${label} 상세`, remove);
  preview.setAttribute('aria-keyshortcuts', 'Delete');
  preview.addEventListener('keydown', (event) => {
    if (event.key !== 'Delete' || event.repeat) return;
    event.preventDefault();
    remove();
  });
  bindRightClick(item, remove);
  const identifier = element('span', [number, card.rarityCode].filter(Boolean).join(' · '), 'builder-line-number');
  identifier.translate = false;
  preview.append(identifier);
  item.append(preview);
  return item;
}

function bindRightClick(target, action) {
  target.addEventListener('contextmenu', (event) => {
    if (event.button !== 2) return;
    event.preventDefault();
    action();
  });
}

function analysisRow(label, count, total, tone) {
  const row = element('div', '', 'builder-analysis-row');
  row.dataset.tone = tone;
  const fraction = (count / total).toLocaleString('ko', { style: 'percent', maximumFractionDigits: 1 });
  const bar = element('progress');
  bar.max = total;
  bar.value = count;
  bar.setAttribute('aria-hidden', 'true');
  const value = element('dd', `${count}장 · ${fraction}`);
  value.append(bar);
  row.append(element('dt', label), value);
  return row;
}

function renderAnalysis() {
  const { total, holomem, support, unknown, bloom } = analyzeMainDeck(deck, cardsByNumber);
  const content = byId('analysis-content');
  if (!total) {
    content.replaceChildren(element('p', '메인 덱에 카드를 추가하면 구성 비율을 볼 수 있어요.', 'status'));
    return;
  }

  const types = element('dl', '', 'builder-analysis-list');
  types.append(analysisRow('홀로멤', holomem, total, 'holomem'),
    analysisRow('서포트', support, total, 'support'));
  if (unknown) types.append(analysisRow('종류 미확인', unknown, total, 'unknown'));
  content.replaceChildren(element('h3', `메인 덱 구성 · ${total}장`), types);
  if (holomem) {
    const stages = element('dl', '', 'builder-analysis-list');
    for (const [key, label] of Object.entries(bloomLabels)) {
      stages.append(analysisRow(label, bloom[key], holomem, 'holomem'));
    }
    if (bloom.unknown) stages.append(analysisRow('단계 미확인', bloom.unknown, holomem, 'unknown'));
    content.append(element('h3', `홀로멤 블룸 단계 · ${holomem}장`), stages);
  }
}

function renderDeck() {
  const report = deckIssues(deck, cardGroups, unlimitedCopies);
  const sort = deckSort.querySelector('input:checked').value;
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
    for (const [number, issue] of report.cards[key]) {
      section.append(element('p', `${number} · ${issue}`, 'builder-line-error'));
    }
    if (total) {
      const rows = element('ul', '', 'builder-lines');
      const numbers = orderedDeckNumbers(deck, key, cardsByNumber, sort);
      rows.append(...numbers.flatMap((number) =>
        deckPrintings(deck, key, number).flatMap(([printing, count]) =>
          Array.from({ length: count }, () => deckTile(key, number, printing)))));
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
  analyzeButton.disabled = false;
  if (analysisDialog.open) renderAnalysis();
  copyButton.disabled = !groups.some(([key]) => groupTotal(deck[key]));
}

let copyTimer;
let copyRequest = 0;

function clearCopy() {
  copyRequest += 1;
  clearTimeout(copyTimer);
  delete copyButton.dataset.copied;
  copyStatus.textContent = '';
  copyText.hidden = true;
}

function addLabel(group, count) {
  if (group === 'oshi_cards') return count ? '선택됨' : '오시로 선택';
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
  const addCard = () => setQuantity(card.group, card.cardNumber, 1, printing);
  const add = button(addLabel(card.group, printingCount(card.group, card.cardNumber, printing)), 'builder-add', addCard,
    `${card.name} ${meta.textContent} ${card.group === 'oshi_cards' ? '오시로 선택' : '추가'}`);
  add.dataset.group = card.group;
  add.dataset.number = card.cardNumber;
  add.dataset.printing = printing ?? '';
  bindRightClick(item, addCard);
  item.append(info, add);
  return item;
}

function appendMatches() {
  results.append(...matches.slice(visibleCount, visibleCount + pageSize).map(cardTile));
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
  replaceCardPreviews(results);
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
    const replacement = [...results.querySelectorAll(`[data-number="${CSS.escape(previous.number)}"]`)]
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

function showImportStatus(message) {
  importStatus.hidden = false;
  importStatus.textContent = message;
}

async function initialize() {
  const last = loadSavedDecks();
  const params = new URLSearchParams(location.search);
  const code = params.get('from')?.trim().toUpperCase();
  if (code) {
    showImportStatus('대회 덱 구성을 복사하는 중…');
    const data = await tournamentData.catch(() => null);
    const source = data?.decks.find((entry) => entry.code === code);
    if (source) {
      const images = await readJson('./data/deck-card-images.json').catch(() => ({}));
      openDeck(createDeck(crypto.randomUUID(), source, images));
      params.delete('from');
      const url = new URL(location.href);
      url.search = params.toString();
      history.replaceState(history.state, '', url);
      showImportStatus('대회 덱을 내 덱에 복사했어요. 수량을 바꿔 나만의 덱을 만들어 보세요.');
      selectPane('deck');
      return;
    }
    showImportStatus(data ? '대회 덱을 찾을 수 없어요. 대회 덱 목록에서 다시 선택해 주세요.'
      : '대회 덱을 불러오지 못했어요. 페이지를 새로고침해 주세요.');
  }
  openDeck(savedDecks.get(last) || savedDecks.values().next().value || createDeck(crypto.randomUUID()));
}

importButton.addEventListener('click', () => importDialog.showModal());
importInput.addEventListener('input', () => {
  importInput.removeAttribute('aria-invalid');
  importError.textContent = '';
});
byId('deck-import-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const next = parseDeckText(crypto.randomUUID(), importInput.value);
  if (!next) {
    importInput.setAttribute('aria-invalid', 'true');
    importError.textContent = '덱 목록을 읽을 수 없어요. ‘덱 목록 복사’로 복사한 텍스트 전체를 붙여넣어 주세요.';
    importInput.focus();
    return;
  }
  openDeck(next);
  if (cards.length) renderCatalog(Math.max(pageSize, visibleCount));
  selectPane('deck');
  if (workspace.dataset.layout === 'catalog') setLayout('deck');
  showImportStatus('붙여넣은 목록을 새 덱으로 열었어요.');
  importInput.value = '';
  importInput.removeAttribute('aria-invalid');
  importError.textContent = '';
  importDialog.close();
  byId('deck-editor-title').focus();
});

for (const control of layoutButtons) {
  control.addEventListener('click', () => {
    if (control.getAttribute('aria-expanded') === 'false') {
      setLayout('both');
    } else {
      setLayout(control.dataset.panel === 'catalog' ? 'deck' : 'catalog');
    }
  });
}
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
for (const control of viewButtons) {
  control.addEventListener('click', () => {
    results.dataset.view = control.dataset.view;
    catalogScroll.scrollTop = 0;
    for (const toggle of viewButtons) {
      toggle.setAttribute('aria-pressed', String(toggle === control));
    }
  });
}
function updateSearch() {
  renderCatalog();
  catalogScroll.scrollTop = 0;
}

search.addEventListener('input', updateSearch);
type.addEventListener('change', updateSearch);
color.addEventListener('change', updateSearch);
includePreviews.addEventListener('change', updateSearch);
more.addEventListener('click', () => {
  const first = results.children.length;
  appendMatches();
  results.children[first]?.querySelector('button')?.focus();
});
analyzeButton.addEventListener('click', () => {
  renderAnalysis();
  analysisDialog.showModal();
});
deckSort.addEventListener('change', renderDeck);
copyButton.addEventListener('click', async () => {
  clearCopy();
  const request = copyRequest;
  const text = deckText(deck, previewDeckIssues(deck, findDeckCard));
  try {
    await navigator.clipboard.writeText(text);
    if (request !== copyRequest) return;
    copyButton.dataset.copied = '';
    copyStatus.textContent = '덱 목록을 복사했어요.';
    copyTimer = setTimeout(clearCopy, 2800);
  } catch {
    if (request !== copyRequest) return;
    copyText.hidden = false;
    copyText.value = text;
    copyText.focus();
    copyText.select();
    copyStatus.textContent = '선택된 덱 목록을 복사해 주세요.';
  }
});
await initialize();
importButton.disabled = false;
deckSort.disabled = false;
await loadCatalog();
