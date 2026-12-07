import { bindCardModal } from './card-modal.mjs';
import { saveBrowseState } from './browse-state.mjs';
import {
  aliasesByCardNumber, aliasesByJapaneseCardName, aliasesByJapaneseNameFragment,
} from './search-aliases.mjs?v=ririka-kaela-names';
import { cardTagRelations } from './card-tags.mjs';
import { loadLibraryCardData } from './card-data.mjs?v=printing-audit';
import { previewLabel } from './card-previews.mjs';
import { artwork, cardSections, showCard, translationText, types } from './card-dialog.mjs?v=effect-color-priority';
import { normalizeKoreanCardTerms } from './korean-card-terms.mjs?v=effect-colors';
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
const bloomLevel = byId('bloom-level');
const refresh = byId('refresh');
const status = byId('status');
const activeFilters = byId('active-filters');
const dialog = byId('detail');
const openModal = bindCardModal(dialog);
const detailContent = byId('detail-content');
const detailPosition = byId('detail-position');
const detailNavigation = detailPosition.parentElement;
const detailPrevious = byId('detail-previous');
const detailNext = byId('detail-next');
const cardList = byId('cards');
const loadMore = byId('load-more');
let cards = [];
let matches = [];
let visibleCount = 0;
let localTranslations = {};
let tagCatalog = new Map();
let productCatalog = new Map();
const params = new URLSearchParams(location.search);
const filters = [search, type, productType, product, bloomLevel, tagSearch, tagScope];
const renderedTextQueries = new Map();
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
  return [translation.abilityText, translation.extra, ...skillLines(translation.oshiSkill),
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
  button.append(artwork(card, true), translationText('strong', card.nameEntry),
    element('small', [card.cardNumber, card.rarityCode].filter(Boolean).join(' · ')));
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
  return item;
}

function renderDetailCard() {
  const { results, index } = detailBrowse;
  openCard = results[index];
  detailNavigation.hidden = results.length < 2;
  dialog.classList.remove('is-tucked');
  detailScrollAnchor = 0;
  detailPosition.textContent = `${(index + 1).toLocaleString('ko')} / ${results.length.toLocaleString('ko')}`;
  detailPrevious.setAttribute('aria-disabled', String(index === 0));
  detailNext.setAttribute('aria-disabled', String(index === results.length - 1));
  showCard(dialog, openCard, localTranslations, tagCatalog);
  detailContent.scrollTop = 0;
}

function moveDetailCard(direction) {
  if (!dialog.open || !detailBrowse) return;
  const nextIndex = detailBrowse.index + direction;
  if (nextIndex < 0 || nextIndex >= detailBrowse.results.length) return;
  const focusWasInContent = detailContent.contains(document.activeElement);
  detailBrowse.index = nextIndex;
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
const filterLabels = ['검색', '카드 종류', '상품 종류', '수록 상품', '블룸 레벨', '태그', '태그 관계'];

function updateFilters(control) {
  if (control === productType || !control) renderProductOptions(product.value);
  visibleCount = 0;
  render();
}

function renderActiveFilters() {
  const previousFocus = document.activeElement;
  const focusIndex = [...activeFilters.children].indexOf(previousFocus);
  const buttons = filters.flatMap((control, index) => {
    const value = control.value.trim();
    const defaultValue = filterDefaults[control.name] ?? '';
    if (value === defaultValue) return [];
    const label = control.selectedOptions?.[0]?.textContent ?? value;
    const text = `${filterLabels[index]}: ${label}`;
    const button = element('button', `${text} ×`, 'filter-chip');
    button.type = 'button';
    button.setAttribute('aria-label', `${text} 해제`);
    button.addEventListener('click', () => {
      control.value = defaultValue;
      updateFilters(control);
    });
    return [button];
  });
  if (includePreviews.checked) {
    const previewChip = element('button', '선공개 카드 포함 ×', 'filter-chip');
    previewChip.type = 'button';
    previewChip.setAttribute('aria-label', '선공개 카드 포함 해제');
    previewChip.addEventListener('click', () => {
      includePreviews.checked = false;
      updateFilters(includePreviews);
    });
    buttons.push(previewChip);
  }
  if (buttons.length) {
    const reset = element('button', '모두 초기화', 'filter-reset');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      includePreviews.checked = false;
      for (const control of filters) control.value = filterDefaults[control.name] ?? '';
      updateFilters();
    });
    buttons.push(reset);
  }
  activeFilters.replaceChildren(...buttons);
  activeFilters.hidden = !buttons.length;
  if (focusIndex >= 0) {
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
    (!level || card.bloomLevelCode === level) &&
    (!filterTags || hasMatchingTag(card, filterTags, tagScope.value)) &&
    (!query || (mainTags && hasMatchingTag(card, mainTags)) ||
      (!query.startsWith('#') && card.searchValues.some((value) => value.includes(query)))));
  visibleCount = Math.min(matches.length, Math.max(pageSize, visibleCount));
  saveBrowseState([...filters, { name: 'previews', value: includePreviews.checked ? '1' : '' }], 1, filterDefaults);
  renderActiveFilters();
  const summary = matches.length ? `카드 ${matches.length.toLocaleString('ko')}개` : '검색 결과가 없어요. 검색어나 필터를 바꿔 보세요.';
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
    type.disabled = false;
    tagSearch.disabled = false;
    tagScope.disabled = false;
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
loadMore.addEventListener('click', appendCards);
refresh.addEventListener('click', load);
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
  if (!event.isPrimary || event.pointerType !== 'touch' ||
      !event.target.closest('.detail-art-toggle, .art')) return;
  artworkPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
detailContent.addEventListener('pointercancel', () => { artworkPointer = undefined; });
detailContent.addEventListener('pointerup', (event) => {
  if (event.pointerId !== artworkPointer?.id) return;
  const dx = event.clientX - artworkPointer.x;
  const dy = event.clientY - artworkPointer.y;
  artworkPointer = undefined;
  if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  suppressArtworkClick = true;
  moveDetailCard(dx < 0 ? 1 : -1);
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
    showCard(dialog, openCard, localTranslations, tagCatalog);
  } else render();
});
dialog.addEventListener('close', () => {
  const focusedId = detailBrowse?.opener.dataset.cardId;
  detailBrowse = undefined;
  artworkPointer = undefined;
  suppressArtworkClick = false;
  openCard = undefined;
  if (modeChangedInDialog) {
    modeChangedInDialog = false;
    render();
    [...cardList.querySelectorAll('button')].find((button) => button.dataset.cardId === focusedId)
      ?.focus({ preventScroll: true });
  }
});
load();
