import { selectionButton } from './selection-ui.mjs';
import { cardCategories, populateEffectFilter } from './card-effects.mjs';
import { cardTraits, populateTraitFilter } from './card-traits.mjs';
import { bindCardModal } from './card-modal.mjs';
import { saveBrowseState } from './browse-state.mjs';
import {
  aliasesByCardNumber, aliasesByJapaneseCardName, aliasesByJapaneseNameFragment,
} from './search-aliases.mjs?v=ririka-kaela-names';
import { cardTagRelations } from './card-tags.mjs';
import { loadLibraryCardData } from './card-data.mjs?v=printing-audit';
import { japanDate, previewLabel } from './card-previews.mjs';
import { artworkSwipeDirection, featuredBoosters, libraryEmptyMessage } from './library-browse.mjs?v=artwork-swipe';
import { deckSummary, deckTitle, recentDeckAdoption } from './deck-view.mjs?v=card-adoption';
import { artwork, cardSections, showCard, translationText, types } from './card-dialog.mjs?v=tournament-format';
import { normalizeKoreanCardTerms } from './korean-card-terms.mjs?v=effect-colors';
import { printingComparison } from './printing-comparison.mjs?v=artwork-resize';
import { bindPrintingDrag } from './printing-drag.mjs?v=artwork-resize';
import { bindGlassPress } from './printing-lens.mjs?v=detail-controls';
import { easeOut, motionTiming } from './ui-motion.mjs';
import { bindTranslationToggle, translationEnabled } from './translation-view.mjs';

const pageSize = 24;
const byId = (id) => document.getElementById(id);
const search = byId('search');
const includePreviews = byId('library-include-previews');
const tagSearch = byId('tag-search');
const tagScope = byId('tag-scope');
const type = byId('type');
const productType = byId('product-type');
const product = byId('product');
const effect = byId('effect');
const trait = byId('trait');
const bloomLevel = byId('bloom-level');
const refresh = byId('refresh');
const status = byId('status');
const activeFilters = byId('active-filters');
const advancedFilters = byId('library-advanced');
const advancedCount = byId('library-advanced-count');
const dialog = byId('detail');
const openModal = bindCardModal(dialog);
const detailContent = byId('detail-content');
const detailPosition = byId('detail-position');
const detailNavigation = detailPosition.parentElement;
const detailPrevious = byId('detail-previous');
const detailNext = byId('detail-next');
const motionPreference = matchMedia('(prefers-reduced-motion: no-preference)');
const cardList = byId('cards');
const loadMore = byId('load-more');
let cards = [];
let matches = [];
let visibleCount = 0;
let localTranslations = {};
let tagCatalog = new Map();
let productCatalog = new Map();
let printingsByNumber = new Map();
let tournamentDecks;
const params = new URLSearchParams(location.search);
const filters = [search, type, productType, product, bloomLevel, tagSearch, tagScope, effect, trait];
const renderedTextQueries = new Map();
populateEffectFilter(effect, params.get('effect'));
// Older links used the effect parameter for Spot and unlimited copies.
populateTraitFilter(trait, params.get('trait') ?? params.get('effect'));
includePreviews.checked = params.get('previews') === '1';
search.value = params.get('q') ?? '';
tagSearch.value = params.get('tag') ?? '';
const scope = params.get('scope');
if (scope === 'owned' || scope === 'referenced') tagScope.value = scope;
let refreshing = false;
let loadError = false;
let openCard;
let detailScrollAnchor = 0;
let detailBrowse;
let artworkPointer;
let printingDrag;
let suppressArtworkClick = false;
let modeChangedInDialog = false;

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function normalize(text) {
  return normalizeKoreanCardTerms(text.normalize('NFKC')).toLocaleLowerCase('ko').replace(/\s+/g, '');
}

const japaneseNameAliases = Object.entries(aliasesByJapaneseNameFragment)
  .map(([fragment, aliases]) => [normalize(fragment), aliases]);
const japaneseCardAliases = new Map(Object.entries(aliasesByJapaneseCardName)
  .map(([name, aliases]) => [normalize(name), aliases]));

function skillLines(skill) {
  return skill ? [skill.name, skill.effect] : [];
}

function effectLines(translation) {
  if (!translation) return [];
  return [translation.abilityText, translation.extra, ...skillLines(translation.stageSkill), ...skillLines(translation.oshiSkill),
    ...skillLines(translation.spOshiSkill), ...skillLines(translation.keyword),
    ...(translation.originalSections ?? []).map(([, text]) => text),
    ...(translation.arts ?? []).flatMap(skillLines)].filter(Boolean);
}

function searchValuesFor(card, namesByNumber) {
  const { ko, ja, en } = card.translations;
  const japaneseName = normalize(ja?.name || card.name);
  const effectValues = [ko, ja, en].flatMap(effectLines).map(normalize);
  const displayedEffects = cardSections(card, localTranslations, { includeQa: false })
    .flatMap(([, lines]) => lines.filter(Boolean).map((line) => normalize(line.text ?? line)));
  const relatedText = [japaneseName, ...effectValues].join('\n');
  const nameAliases = japaneseNameAliases.flatMap(([fragment, aliases]) =>
    relatedText.includes(fragment) ? aliases : []);
  const names = [card.cardNumber, card.preview?.product, card.name, ko?.name, ja?.name, en?.name, ...nameAliases,
    ...(japaneseCardAliases.get(japaneseName) ?? []),
    ...(aliasesByCardNumber[card.cardNumber] ?? []), ...namesByNumber.get(card.cardNumber)];
  return [...new Set([...names.filter(Boolean).map(normalize), ...effectValues, ...displayedEffects])];
}

function cardIdentity(card) {
  return card?.id ?? card?.preview?.id ?? '';
}

function cardTile(card) {
  const item = element('li');
  const button = element('button', '', 'card');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.dataset.cardId = cardIdentity(card);
  button.append(artwork(card, true), translationText('strong', translationEnabled() ? card.nameEntry : card.translations.ja?.name || card.nameEntry),
    element('small', [card.cardNumber, card.rarityCode].filter(Boolean).join(' · '), 'catalog-card-number'));
  button.querySelector('small').translate = false;
  const availability = previewLabel(card);
  if (availability) button.append(element('small', availability, 'library-preview-label'));
  for (const [relation, label] of [['owned', '보유'], ['referenced', '참조']]) {
    const tags = card.tagRelations[relation];
    if (!tags.length) continue;
    const row = element('small', `${label} `, `tag-row ${relation}`);
    row.append(...tags.map((key) => element('span', `#${tagLabel(tagCatalog.get(key))}`)));
    button.append(row);
  }
  button.addEventListener('click', () => {
    const browse = { results: matches, index: matches.indexOf(card), opener: button };
    if (browse.index < 0) return;
    openModal(() => {
      detailBrowse = browse;
      browse.opener.focus({ preventScroll: true });
      renderDetailCard();
    });
  });
  item.append(button);
  if (card.cardNumber) {
    item.classList.add('savable-card');
    item.append(selectionButton('card:' + card.cardNumber, card.name + ' ' + card.cardNumber + ' 즐겨찾기'));
  }
  return item;
}

function renderDetailCard() {
  const { results, index } = detailBrowse;
  openCard = detailBrowse.printing ?? results[index];
  detailNavigation.hidden = results.length < 2;
  dialog.classList.remove('is-tucked');
  detailScrollAnchor = 0;
  detailPosition.textContent = `${(index + 1).toLocaleString('ko')} / ${results.length.toLocaleString('ko')}`;
  detailPrevious.setAttribute('aria-disabled', String(index === 0));
  detailNext.setAttribute('aria-disabled', String(index === results.length - 1));
  renderOpenCard();
  detailContent.scrollTop = 0;
}

function renderOpenCard(expanded = false) {
  printingDrag?.dispose();
  printingDrag = undefined;
  showCard(dialog, openCard, localTranslations, tagCatalog, { expanded, getCard: n => printingsByNumber.get(n)?.[0] });
  const card = openCard;
  const effects = detailContent.querySelector('.effects');
  renderPrintingStrip(card, effects);
  renderAdoption(card.cardNumber, effects);
}

function renderPrintingStrip(card, effects) {
  const printings = printingsByNumber.get(card.cardNumber) ?? [];
  if (printings.length < 2) return;
  const artButton = detailContent.querySelector('.detail-art-toggle');
  if (artButton) {
    const count = `${printings.indexOf(card) + 1}/${printings.length}`;
    const hint = element('span', translationEnabled() ? `인쇄판 ${count} · 좌우로 밀기` : `別版 ${count} · 左右にスワイプ`,
      'detail-printing-swipe-hint');
    hint.setAttribute('aria-hidden', 'true');
    artButton.append(hint);
    printingDrag = bindPrintingDrag(artButton, printings, printings.indexOf(card), (variant, slide) => {
      suppressArtworkClick = true;
      selectPrinting(variant, { animateRim: true, slide });
    });
  }
  const section = element('section', '', 'detail-printing');
  const heading = element('h3', `인쇄판 · ${printings.length}종`);
  heading.id = 'detail-printing-title';
  section.setAttribute('aria-labelledby', heading.id);
  const strip = element('div', '', 'detail-printing-strip');
  const printingLabel = (variant, compact = false) => {
    const number = printings.indexOf(variant) + 1;
    return [compact ? `${number}번` : `인쇄판 ${number}`, variant.rarityCode,
      ...new Set(variant.cardSets ?? []), previewLabel(variant)].filter(Boolean).join(' · ');
  };
  for (const [index, variant] of printings.entries()) {
    const active = card === variant;
    const caption = variant.rarityCode || `${index + 1}번`;
    const label = printingLabel(variant);
    const button = element('button', '', 'detail-printing-option');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(active));
    button.title = label;
    button.append(artwork(variant, true), element('span', caption));
    if (active) {
      const rim = element('span', '', 'detail-printing-rim');
      rim.setAttribute('aria-hidden', 'true');
      button.append(rim);
    }
    button.addEventListener('click', (event) => selectPrinting(variant, { animateRim: event.detail > 0 }));
    strip.append(button);
  }
  strip.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const item = event.target.closest('.detail-printing-option');
    if (!item) return;
    event.preventDefault();
    const next = event.key === 'ArrowRight' ? item.nextElementSibling : item.previousElementSibling;
    next?.focus();
  });
  const current = [card.rarityCode, ...new Set(card.cardSets ?? []), previewLabel(card)].filter(Boolean).join(' · ');
  section.append(heading, strip, element('p', current, 'detail-printing-current'));
  const comparison = printingComparison(card, printings, printingLabel);
  if (comparison) section.append(comparison);
  effects.append(section);
}

function selectPrinting(variant, { animateRim = false, slide } = {}) {
  if (variant === openCard) return;
  const { scrollTop } = detailContent;
  const strip = detailContent.querySelector('.detail-printing-strip');
  const { scrollLeft } = strip;
  const from = animateRim && motionPreference.matches
    ? strip.querySelector('.detail-printing-rim')?.getBoundingClientRect() : null;
  const expanded = detailContent.classList.contains('artwork-expanded');
  const focusWasInContent = detailContent.contains(document.activeElement);
  detailBrowse.printing = variant;
  openCard = variant;
  renderOpenCard(expanded);
  detailContent.scrollTop = scrollTop;
  const newStrip = detailContent.querySelector('.detail-printing-strip');
  newStrip.scrollLeft = scrollLeft;
  const selected = newStrip.querySelector('[aria-pressed="true"]');
  const artButton = detailContent.querySelector('.detail-art-toggle');
  if (!slide) selected.focus({ preventScroll: true });
  else if (focusWasInContent) (artButton ?? selected).focus({ preventScroll: true });
  if (!motionPreference.matches) return;
  if (from) {
    const rim = selected.querySelector('.detail-printing-rim');
    const to = rim.getBoundingClientRect();
    rim.animate([
      { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` },
      { transform: 'none' },
    ], { duration: motionTiming.selection, easing: easeOut });
  }
  if (slide) {
    printingDrag?.arrive(slide);
  } else if (animateRim) {
    const frames = [{ opacity: .65 }, { opacity: 1 }];
    artButton?.querySelector('.art').animate(frames, { duration: motionTiming.printing, easing: easeOut });
  }
}

function loadTournamentDecks() {
  tournamentDecks ??= fetch('./data/tournament-decks.json', { cache: 'no-cache' })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(({ decks }) => decks)
    .catch((error) => {
      tournamentDecks = undefined;
      throw error;
    });
  return tournamentDecks;
}

function renderAdoption(cardNumber, effects) {
  const details = element('details', '', 'detail-adoption');
  const status = element('p', '', 'source-note');
  status.setAttribute('role', 'status');
  const list = element('ul', '', 'detail-adoption-list');
  const retry = element('button', '다시 시도', 'secondary');
  retry.type = 'button';
  retry.hidden = true;
  details.append(element('summary', '최근 입상 덱 채용'), status, list, retry);
  effects.append(details);
  const browse = detailBrowse;
  let loaded = false;
  let loading = false;
  async function load() {
    if (loaded || loading) return;
    loading = true;
    retry.disabled = true;
    status.textContent = '대회 덱을 불러오는 중…';
    try {
      const decks = await loadTournamentDecks();
      if (!details.isConnected) return;
      const matches = recentDeckAdoption(decks, cardNumber);
      list.replaceChildren(...matches.map(({ deck, quantity }) => {
        const item = element('li');
        const link = element('a', '', 'detail-adoption-row');
        link.href = `./deck.html?${new URLSearchParams({ card: cardNumber, code: deck.code })}`;
        const summary = deckSummary(deck);
        link.append(element('strong', deckTitle(deck)), summary, element('span', `${quantity}장 채용`, 'detail-adoption-count'));
        item.append(link);
        return item;
      }));
      status.textContent = matches.length
        ? '수집된 1–4위 덱 중 최근 기록'
        : '수집된 입상 덱에서 이 카드의 채용 기록을 찾지 못했어요.';
      if (document.activeElement === retry) details.querySelector('summary').focus();
      retry.hidden = true;
      loaded = true;
    } catch {
      status.textContent = '입상 덱을 불러오지 못했어요.';
      retry.hidden = false;
    } finally {
      loading = false;
      retry.disabled = false;
    }
  }
  retry.addEventListener('click', load);
  details.addEventListener('toggle', () => {
    if (!details.isConnected) return;
    browse.adoptionCard = details.open ? cardNumber : undefined;
    if (details.open) load();
  });
  details.open = browse.adoptionCard === cardNumber;
}

function moveDetailCard(direction) {
  if (!dialog.open || !detailBrowse) return;
  const nextIndex = detailBrowse.index + direction;
  if (nextIndex < 0 || nextIndex >= detailBrowse.results.length) return;
  const focusWasInContent = detailContent.contains(document.activeElement);
  detailBrowse.index = nextIndex;
  detailBrowse.printing = undefined;
  renderDetailCard();
  if (focusWasInContent) (direction < 0 ? detailPrevious : detailNext).focus();
}

function tagLabel(tag) {
  return translationEnabled() ? tag.label : tag.raw;
}

function renderTagOptions() {
  byId('tag-options').replaceChildren(...[...tagCatalog.values()]
    .sort((a, b) => tagLabel(a).localeCompare(tagLabel(b), 'ko'))
    .map((tag) => new Option(tag.raw, `#${tagLabel(tag)}`)));
}

function categoryForProduct(name) {
  if (name.startsWith('ブースターパック')) return 'booster';
  if (name.startsWith('エクストラブースター')) return 'extra';
  if (name.includes('スタートデッキ')) return 'starter';
  if (name === 'PRカード') return 'promo';
  return 'other';
}

function renderProductOptions(selected) {
  const category = productType.value;
  const names = [...productCatalog].filter(([, type]) => !category || type === category)
    .map(([name]) => name);
  product.replaceChildren(new Option('모든 상품', ''), ...names.map((name) => new Option(name, name)));
  product.value = names.includes(selected) ? selected : '';
}

function renderFeaturedSets() {
  const date = japanDate();
  const tiles = featuredBoosters(cards, date).map((card) => {
    const name = card.cardSets[0];
    const availability = previewLabel(card, date);
    const params = new URLSearchParams({ product: name });
    if (availability.startsWith('선공개')) params.set('previews', '1');
    const link = element('a', '', 'library-set');
    link.href = `./?${params}`;
    link.dataset.upcoming = String(params.has('previews'));
    const copy = element('div');
    const title = element('strong', name.replace(/^ブースターパック\s*/u, '').replace(/^「(.+)」$/u, '$1'));
    title.lang = 'ja';
    const setCode = card.cardNumber.split('-')[0].toUpperCase();
    link.dataset.set = setCode;
    const caption = element('div', '', 'catalog-set-caption');
    caption.append(element('small', setCode, 'catalog-set-number'), element('small', availability || '발매'));
    copy.append(caption, title);
    const cover = element('span', '', 'catalog-set-cover');
    cover.append(artwork(card, true));
    link.append(cover, copy);
    return link;
  });
  byId('library-featured-sets').replaceChildren(...tiles);
  byId('library-products').hidden = !tiles.length;
}

function matchingTagKeys(query) {
  const term = normalize(query).replace(/^#/, '');
  if (!term) return null;
  const exact = new Set();
  const partial = new Set();
  for (const { key, aliases } of tagCatalog.values()) {
    const names = [...aliases].map(normalize);
    if (names.includes(term)) exact.add(key);
    if (names.some((name) => name.includes(term))) partial.add(key);
  }
  return exact.size ? exact : partial;
}

function hasMatchingTag(card, keys, scope = 'any') {
  const { owned, referenced } = card.tagRelations;
  return (scope !== 'referenced' && owned.some((key) => keys.has(key))) ||
    (scope !== 'owned' && referenced.some((key) => keys.has(key)));
}

const observer = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) appendCards();
  }, { rootMargin: '0px 0px 320px' })
  : null;

function updateLoadMore() {
  observer?.unobserve(loadMore);
  loadMore.hidden = visibleCount >= matches.length;
  if (!loadMore.hidden) observer?.observe(loadMore);
}

function appendCards() {
  if (loadMore.hidden) return;
  const batch = matches.slice(visibleCount, visibleCount + pageSize);
  cardList.append(...batch.map(cardTile));
  visibleCount += batch.length;
  updateLoadMore();
}

const filterDefaults = { scope: 'any' };
const filterLabels = ['검색', '카드 종류', '상품 종류', '수록 상품', '블룸 레벨', '태그', '태그 관계', '카드 효과', '기본 특성'];

function updateFilters(control) {
  if (control === productType || !control) renderProductOptions(product.value);
  visibleCount = 0;
  render();
}

function renderActiveFilters() {
  const previousFocus = document.activeElement;
  const previousButtons = [...activeFilters.children];
  const focusIndex = previousButtons.indexOf(previousFocus);
  const existing = new Map(previousButtons.map((button) => [button.dataset.filter, button]));
  let detailedFilters = 0;

  function filterButton(key, text, onClick) {
    const reset = key === 'reset';
    let button = existing.get(key);
    if (!button) {
      button = element('button', '', reset ? 'filter-reset' : 'filter-chip');
      button.type = 'button';
      button.dataset.filter = key;
      button.addEventListener('click', onClick);
    }
    const label = reset ? text : `${text} ×`;
    if (button.textContent !== label) {
      button.textContent = label;
      if (!reset) button.setAttribute('aria-label', `${text} 해제`);
    }
    return button;
  }

  const buttons = filters.flatMap((control, index) => {
    const value = control.value.trim();
    const defaultValue = filterDefaults[control.name] ?? '';
    if (value === defaultValue) return [];
    if (advancedFilters.contains(control)) detailedFilters += 1;
    const label = control.selectedOptions?.[0]?.textContent ?? value;
    return [filterButton(control.name, `${filterLabels[index]}: ${label}`, () => {
      control.value = defaultValue;
      updateFilters(control);
    })];
  });
  if (includePreviews.checked) {
    buttons.push(filterButton('previews', '선공개 카드 포함', () => {
      includePreviews.checked = false;
      updateFilters(includePreviews);
    }));
  }
  if (buttons.length) {
    buttons.push(filterButton('reset', '모두 초기화', () => {
      includePreviews.checked = false;
      for (const control of filters) control.value = filterDefaults[control.name] ?? '';
      updateFilters();
    }));
  }
  for (const button of previousButtons) {
    if (!buttons.includes(button)) button.remove();
  }
  for (const [index, button] of buttons.entries()) {
    const current = activeFilters.children[index];
    if (current !== button) activeFilters.insertBefore(button, current ?? null);
  }
  activeFilters.hidden = !buttons.length;
  const countText = detailedFilters ? `${detailedFilters}개 적용` : '';
  if (advancedCount.textContent !== countText) advancedCount.textContent = countText;
  advancedCount.hidden = !detailedFilters;
  if (focusIndex >= 0 && !activeFilters.contains(previousFocus)) {
    (buttons[Math.min(focusIndex, buttons.length - 1)] ?? status).focus({ preventScroll: true });
  }
}

function render() {
  if (!cards.length) {
    matches = [];
    visibleCount = 0;
    cardList.replaceChildren();
    updateLoadMore();
    status.textContent = refreshing ? '카드 데이터를 불러오는 중…' : '카드 데이터를 불러오지 못했어요. 데이터 새로고침을 눌러 다시 시도해 주세요.';
    return;
  }
  const query = normalize(search.value);
  renderedTextQueries.set(search, search.value.trim());
  renderedTextQueries.set(tagSearch, tagSearch.value.trim());
  const selection = type.value;
  bloomLevel.parentElement.hidden = selection !== 'character';
  if (bloomLevel.parentElement.hidden) bloomLevel.value = '';
  const level = bloomLevel.value;
  const selectedProduct = product.value;
  const selectedProductType = productType.value;
  const mainTags = matchingTagKeys(query);
  const filterTags = matchingTagKeys(tagSearch.value);
  matches = cards.filter((card) => (includePreviews.checked || !previewLabel(card).startsWith('선공개')) &&
    (!selection || card.cardTypeCode === selection) &&
    (!selectedProduct || card.cardSets?.includes(selectedProduct)) &&
    (!selectedProductType || card.cardSets?.some((name) => productCatalog.get(name) === selectedProductType)) &&
    (!effect.value || cardCategories(card).includes(effect.value)) &&
    (!trait.value || cardTraits(card).includes(trait.value)) &&
    (!level || card.bloomLevelCode === level) &&
    (!filterTags || hasMatchingTag(card, filterTags, tagScope.value)) &&
    (!query || (mainTags && hasMatchingTag(card, mainTags)) ||
      (!query.startsWith('#') && card.searchValues.some((value) => value.includes(query)))));
  visibleCount = Math.min(matches.length, Math.max(pageSize, visibleCount));
  saveBrowseState([...filters, { name: 'previews', value: includePreviews.checked ? '1' : '' }], 1, filterDefaults);
  renderActiveFilters();
  const hasFilters = includePreviews.checked || filters.slice(1).some(
    (control) => control.value.trim() !== (filterDefaults[control.name] ?? ''),
  );
  const summary = matches.length ? `카드 ${matches.length.toLocaleString('ko')}개` : libraryEmptyMessage(hasFilters);
  const update = refreshing ? ' · 데이터 확인 중…' : loadError ? ' · 갱신 실패, 기존 데이터 표시 중' : '';
  status.textContent = summary + update;
  cardList.replaceChildren(...matches.slice(0, visibleCount).map(cardTile));
  updateLoadMore();
}

async function load() {
  refreshing = true;
  refresh.disabled = true;
  render();
  try {
    const { incoming, translations, tagCatalog: nextTagCatalog } = await loadLibraryCardData();
    localTranslations = translations;
    const namesByNumber = new Map();
    for (const { cardNumber, name } of incoming) {
      if (!namesByNumber.has(cardNumber)) namesByNumber.set(cardNumber, new Set());
      namesByNumber.get(cardNumber).add(name);
    }
    cards = incoming.map((card) => ({
      ...card,
      searchValues: searchValuesFor(card, namesByNumber),
      tagRelations: cardTagRelations(card, nextTagCatalog, effectLines),
    })).sort((a, b) => a.cardNumber.localeCompare(b.cardNumber, 'en', { numeric: true }) ||
      Number(a.id) - Number(b.id));
    tagCatalog = nextTagCatalog;
    printingsByNumber = new Map();
    for (const card of cards) {
      const printings = printingsByNumber.get(card.cardNumber) ?? [];
      printings.push(card);
      printingsByNumber.set(card.cardNumber, printings);
    }
    renderFeaturedSets();
    renderTagOptions();
    const selected = type.disabled ? params.get('type') : type.value;
    const available = new Set(cards.map((card) => card.cardTypeCode).filter(Boolean));
    type.replaceChildren(new Option('모든 종류', ''),
      ...[...available].map((code) => new Option(types[code] ?? code, code)));
    if (available.has(selected)) type.value = selected;
    const selectedProduct = product.disabled ? params.get('product') : product.value;
    const products = new Set(cards.flatMap((card) => card.cardSets ?? []));
    productCatalog = new Map([...products].sort((a, b) => a.localeCompare(b, 'ja'))
      .map((name) => [name, categoryForProduct(name)]));
    if (productType.disabled) {
      productType.value = params.get('productType') ?? '';
      if (productType.selectedIndex === -1) productType.value = '';
    }
    renderProductOptions(selectedProduct);
    productType.disabled = false;
    product.disabled = false;
    if (type.disabled && type.value === 'character') {
      bloomLevel.value = params.get('bloom') ?? '';
      if (bloomLevel.selectedIndex === -1) bloomLevel.value = '';
    }
    search.disabled = false;
    includePreviews.disabled = !cards.some((card) => card.preview);
    effect.disabled = false;
    trait.disabled = false;
    type.disabled = false;
    tagSearch.disabled = false;
    tagScope.disabled = false;
    byId('library-tag-guide').disabled = false;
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

for (const control of filters) {
  if (control === search || control === tagSearch) {
    const commitQuery = () => {
      if (control.value.trim() !== renderedTextQueries.get(control)) updateFilters(control);
    };
    control.addEventListener('compositionend', commitQuery);
    control.addEventListener('input', (event) => {
      if (!event.isComposing) commitQuery();
    });
  } else {
    control.addEventListener('input', () => updateFilters(control));
  }
}

const filterPanel = byId('library-filters');
const filterJump = byId('library-jump');
if (typeof IntersectionObserver === 'function') {
  let filtersAboveViewport = false;
  let cardsInViewport = false;

  const jumpObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.target === filterPanel) {
        filtersAboveViewport = !entry.isIntersecting && entry.boundingClientRect.bottom <= 0;
      } else {
        cardsInViewport = entry.isIntersecting;
      }
    }
    filterJump.hidden = !filtersAboveViewport || !cardsInViewport;
  });
  jumpObserver.observe(filterPanel);
  jumpObserver.observe(cardList);

  filterJump.addEventListener('click', () => {
    filterPanel.scrollIntoView({ block: 'start' });
    filterPanel.focus({ preventScroll: true });
  });
}
includePreviews.addEventListener('change', () => updateFilters(includePreviews));
advancedFilters.querySelector('summary').addEventListener('click', (event) => {
  advancedFilters.toggleAttribute('data-pointer-motion', event.detail > 0 && motionPreference.matches);
});
byId('library-tag-guide').addEventListener('click', () => {
  advancedFilters.removeAttribute('data-pointer-motion');
  advancedFilters.open = true;
  tagSearch.focus();
});
loadMore.addEventListener('click', appendCards);
refresh.addEventListener('click', load);
bindGlassPress(dialog.querySelector('.detail-close'));
bindGlassPress(detailPrevious, detailNavigation, { refraction: false });
bindGlassPress(detailNext, detailNavigation, { refraction: false });
detailPrevious.addEventListener('click', () => moveDetailCard(-1));
detailNext.addEventListener('click', () => moveDetailCard(1));
dialog.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      event.target.closest('input, textarea, select, [contenteditable]')) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  moveDetailCard(event.key === 'ArrowLeft' ? -1 : 1);
});
detailContent.addEventListener('scroll', () => {
  if (!dialog.open) return;
  const scrollTop = Math.max(0, Math.min(detailContent.scrollTop, detailContent.scrollHeight - detailContent.clientHeight));
  const tucked = dialog.classList.contains('is-tucked');
  detailScrollAnchor = tucked ? Math.max(detailScrollAnchor, scrollTop) : Math.min(detailScrollAnchor, scrollTop);
  const delta = scrollTop - detailScrollAnchor;
  if (tucked ? (scrollTop === 0 || delta <= -18) : delta >= 18) {
    dialog.classList.toggle('is-tucked', !tucked);
    detailScrollAnchor = scrollTop;
  }
}, { passive: true });
detailContent.addEventListener('pointerdown', (event) => {
  suppressArtworkClick = false;
  if (event.pointerType === 'touch' && !event.isPrimary) {
    artworkPointer = undefined;
    return;
  }
  if (!event.isPrimary || event.pointerType !== 'touch' || detailContent.classList.contains('artwork-expanded')) return;
  const artwork = event.target.closest('.detail-art-toggle, #detail-content > .art');
  if (!artwork) return;
  artworkPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
});

detailContent.addEventListener('pointercancel', (event) => {
  if (event.pointerId === artworkPointer?.id) artworkPointer = undefined;
});
detailContent.addEventListener('pointerup', (event) => {
  const pointer = artworkPointer;
  if (event.pointerId !== pointer?.id) return;
  artworkPointer = undefined;
  const direction = artworkSwipeDirection(event.clientX - pointer.x, event.clientY - pointer.y);
  if (!direction) return;
  suppressArtworkClick = true;
  moveDetailCard(direction);
});
detailContent.addEventListener('click', (event) => {
  if (!suppressArtworkClick || event.detail === 0) return;
  suppressArtworkClick = false;
  event.stopPropagation();
  event.preventDefault();
}, { capture: true });
bindTranslationToggle(() => {
  renderTagOptions();
  if (dialog.open && openCard) {
    modeChangedInDialog = true;
    renderOpenCard(detailContent.classList.contains('artwork-expanded'));
  } else render();
});
dialog.addEventListener('close', () => {
  const focusedId = detailBrowse?.opener.dataset.cardId;
  detailBrowse = undefined;
  artworkPointer = undefined;
  printingDrag?.dispose();
  printingDrag = undefined;
  suppressArtworkClick = false;
  openCard = undefined;
  if (modeChangedInDialog) {
    modeChangedInDialog = false;
    render();
    [...cardList.querySelectorAll('button')].find((button) => button.dataset.cardId === focusedId)
      ?.focus({ preventScroll: true });
  }
});
byId('library-products').open = matchMedia('(min-width: 58rem)').matches;
load();
