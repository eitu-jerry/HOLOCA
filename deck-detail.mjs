import { selectionButton } from './selection-ui.mjs';
import { createAnalysisView } from './deck-analysis-view.mjs?v=tournament-format';
import { findPrinting } from './card-printing.mjs';
import { bindCardModal } from './card-modal.mjs';
import { deckEventName, deckListParams, deckSummary, deckTitle, element, groups, tournamentLabels } from './deck-view.mjs?v=tournament-format';
import { loadCardData, translatedField } from './card-data.mjs?v=card-printings';
import { clearCardDetailPresentation, showCard, translationText } from './card-dialog.mjs?v=tournament-format';
import { bindTranslationToggle, translationEnabled } from './translation-view.mjs';

const status = document.getElementById('deck-status');
const params = new URLSearchParams(location.search);
const code = (params.get('code') ?? '').trim().toUpperCase();
const listParams = deckListParams(params);
if (listParams.size) document.getElementById('deck-back').href = `./decks.html?${listParams}`;
const dialog = document.getElementById('detail');
const openModal = bindCardModal(dialog);
const analysis = createAnalysisView(document.getElementById('deck-analysis'), {
  originalOnly: () => !translationEnabled(),
  translations: () => loadedDeck.translations,
});
const analyze = document.getElementById('deck-analyze');
analyze.addEventListener('click', () => analysis.open(loadedDeck.deck, loadedDeck.catalog));
let cardData;
let cardRequest = 0;
let openCard;
let loadedDeck;
let modeChangedInDialog = false;

function getCardData() {
  cardData ??= loadCardData().catch((error) => {
    cardData = undefined;
    throw error;
  });
  return cardData;
}

async function openDeckCard(button, number, name, imageUrl) {
  const request = ++cardRequest;
  clearCardDetailPresentation(dialog);
  const content = dialog.querySelector('#detail-content');
  const message = element('p', '카드 정보를 불러오는 중…', 'status');
  message.setAttribute('role', 'status');
  dialog.querySelector('#detail-title').textContent = name;
  content.replaceChildren(message);
  button.focus({ preventScroll: true });
  content.scrollTop = 0;
  dialog.showModal();
  openCard = { number };
  try {
    const { incoming, translations, tagCatalog } = await getCardData();
    if (!dialog.open || request !== cardRequest) return;
    const variants = incoming.filter((card) => card.cardNumber === number);
    const match = imageUrl && (variants.find(({ image }) => image === imageUrl) ?? findPrinting(variants, imageUrl));
    const first = variants[0];
    const card = match || (first && imageUrl ? { ...first, image: imageUrl, rarityCode: undefined, unknownPrinting: true } : first);
    if (card) {
      openCard = { number, card, translations, tagCatalog };
      showCard(dialog, card, translations, tagCatalog, { getCard: n => loadedDeck.catalog.get(n) });
    }
    else message.textContent = '이 카드의 상세 정보가 아직 등록되지 않았어요.';
  } catch (error) {
    console.error('덱 카드 상세 로드 실패', error);
    if (dialog.open && request === cardRequest) message.textContent = '카드 정보를 불러오지 못했어요. 닫은 뒤 다시 눌러 주세요.';
  }
}

async function readJson(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function cardTile(number, count, nameEntry, imageUrl) {
  const name = nameEntry.text ?? nameEntry;
  const item = element('li');
  const button = element('button', '', 'deck-card');
  button.type = 'button';
  button.dataset.cardNumber = number;
  button.setAttribute('aria-label', `${name} · ${number} · ${count}장`);
  button.setAttribute('aria-haspopup', 'dialog');
  button.addEventListener('click', () => openModal(() => openDeckCard(button, number, name, imageUrl)));
  const artwork = element('span', '', 'deck-art');
  const fallback = element('span', '이미지 없음');
  if (imageUrl) {
    const image = element('img');
    image.alt = '';
    image.width = 250;
    image.height = 350;
    image.src = imageUrl;
    image.loading = 'lazy';
    image.addEventListener('error', () => image.replaceWith(fallback), { once: true });
    artwork.append(image);
  } else {
    artwork.append(fallback);
  }
  artwork.append(element('span', `×${count}`, 'deck-quantity'));
  button.append(artwork, translationText('strong', nameEntry), element('small', number));
  item.append(button);
  return item;
}

function render({ deck, names, originalNames, translations, images }) {
  const title = deckTitle(deck);
  document.title = `${title} · 덱 구성`;
  document.getElementById('deck-title').textContent = title;
  status.textContent = '';
  const meta = document.getElementById('deck-meta');
  const summary = deckSummary(deck);
  summary.append(tournamentLabels(deck));
  meta.replaceChildren(summary);
  const actions = document.querySelector('.deck-intro-actions');
  actions.querySelector('.selection-toggle')?.remove();
  actions.prepend(selectionButton('deck:' + deck.code, title + ' 덱 즐겨찾기', '덱 즐겨찾기'));
  const event = element('p', '', 'deck-event');
  if (deck.event) event.append(deckEventName(deck.event));
  if (deck.title && deck.title !== title) event.append(deck.event ? ' · ' : '', deck.title);
  if (event.textContent) meta.append(event);
  const original = document.getElementById('deck-original');
  original.href = `https://decklog-en.bushiroad.com/ja/view/${encodeURIComponent(deck.code)}`;
  original.textContent = `Deck Log 원본 · ${deck.code}`;
  original.hidden = false;
  const builder = document.getElementById('deck-build');
  builder.href = `./deck-builder.html?from=${encodeURIComponent(deck.code)}`;
  builder.hidden = false;
  const content = document.getElementById('deck-content');
  content.replaceChildren();

  for (const [key, label, expected] of groups) {
    const entries = Object.entries(deck[key]);
    const count = entries.reduce((sum, [, quantity]) => sum + quantity, 0);
    const section = element('section');
    const heading = element('h2', '', 'deck-group-heading');
    heading.append(element('span', label), element('span', `${count} / ${expected}장`, 'deck-group-count'));
    heading.id = `deck-section-${key}`;
    section.append(heading);
    if (count !== expected) section.append(element('p', '수집된 구성 일부가 누락됐을 수 있습니다. Deck Log 원본을 확인하세요.', 'status'));
    if (entries.length) {
      const grid = element('ul', '', 'deck-grid');
      grid.setAttribute('role', 'list');
      grid.setAttribute('aria-labelledby', heading.id);
      grid.append(...entries.map(([number, quantity]) => {
        const original = originalNames[number] ?? names[number];
        const nameEntry = translationEnabled() ? translatedField(translations, undefined, original) : original;
        return cardTile(number, quantity, nameEntry ?? number, images[number]);
      }));
      section.append(grid);
    }
    content.append(section);
  }
}

async function load() {
  if (!code) {
    status.textContent = '대회 덱 목록에서 덱을 선택해 주세요.';
    return;
  }
  try {
    const [data, images, catalog] = await Promise.all([
      readJson('./data/tournament-decks.json', { cache: 'no-cache' }),
      readJson('./data/deck-card-images.json').catch(() => ({})),
      getCardData().catch(() => ({ incoming: [], translations: {} })),
    ]);
    const deck = data.decks.find((entry) => entry.code === code);
    if (!deck) {
      status.textContent = '해당 덱을 찾을 수 없어요. 대회 덱 목록에서 다시 선택해 주세요.';
      return;
    }
    const originalNames = { ...data.originalNames };
    for (const card of catalog.incoming) {
      originalNames[card.cardNumber] = card.translations.ja.name;
      images[card.cardNumber] ??= card.image;
    }
    loadedDeck = { deck, names: data.cards, originalNames, images, translations: catalog.translations,
      catalog: new Map(catalog.incoming.map(card => [card.cardNumber, card])) };
    analyze.hidden = !loadedDeck.catalog.size;
    render(loadedDeck);
  } catch (error) {
    console.error('덱 구성 로드 실패', error);
    status.textContent = '덱을 불러오지 못했어요. 페이지를 새로고침해 주세요.';
  }
}

bindTranslationToggle(() => {
  if (dialog.open) {
    modeChangedInDialog = true;
    if (openCard?.card) showCard(dialog, openCard.card, openCard.translations, openCard.tagCatalog, { getCard: n => loadedDeck.catalog.get(n) });
  } else if (loadedDeck) render(loadedDeck);
});
dialog.addEventListener('close', () => {
  const number = openCard?.number;
  openCard = undefined;
  if (modeChangedInDialog && loadedDeck) {
    modeChangedInDialog = false;
    render(loadedDeck);
    document.querySelector(`.deck-card[data-card-number="${CSS.escape(number ?? '')}"]`)?.focus({ preventScroll: true });
  }
});
load();
