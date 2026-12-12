import { printingKey } from './card-printing.mjs';
import { deckPrintings } from './deck-builder-model.mjs';
import { groups } from './deck-view.mjs?v=type-review';

export function builderPrintingKey(card) {
  return card.preview?.id ?? card.printingVariantKey ?? printingKey(card.image ?? card.imageUrl);
}

function setImageKey(card, source) {
  const image = card.image ?? card.imageUrl;
  if (!image?.startsWith(source)) return;
  const path = image.slice(source.length).split(/[?#]/u, 1)[0];
  const set = card.cardNumber.split('-')[0];
  const stem = `${set}/${card.cardNumber}_${card.rarityCode}`;
  if (path.replace(/\.(?:png|jpe?g)$/iu, '') === stem) return stem;
}

export function mergeCardPreviews(cards, previews) {
  const matched = new Set();
  const byOfficialKey = new Map();
  const bySetImage = new Map();
  for (const card of previews) {
    const key = card.preview.officialImageKey;
    const setImage = setImageKey(card, 'https://hocg-preview.com/proxy-cards/');
    if (key) byOfficialKey.set(JSON.stringify([card.cardNumber, key]), card.preview);
    else if (setImage) bySetImage.set(setImage, card.preview);
  }
  const keyFor = card => JSON.stringify([card.cardNumber, printingKey(card.image ?? card.imageUrl)]);
  const counts = new Map();
  for (const card of cards) counts.set(keyFor(card), (counts.get(keyFor(card)) ?? 0) + 1);
  const catalog = cards.map((card) => {
    const officialKey = keyFor(card);
    const setImage = setImageKey(card, 'https://hololive-official-cardgame.com/wp-content/images/cardlist/');
    const preview = (counts.get(officialKey) === 1 ? byOfficialKey.get(officialKey) : undefined) ?? bySetImage.get(setImage);
    if (!preview || matched.has(preview.id)) return card;
    matched.add(preview.id);
    return { ...card, preview, officialPrinting: true };
  });
  return [...catalog, ...previews.filter(({ preview }) => !matched.has(preview.id))];
}

const japanDateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });

export function japanDate() {
  return japanDateFormat.format(new Date());
}

export function savedPreviewLabel(card, printing, date) {
  if (!card && (printing?.startsWith('preview:') || printing?.startsWith('glory-echo-'))) {
    return '선공개 인쇄판 확인 필요';
  }
  return previewLabel(card, date);
}

export function previewLabel(card, date = japanDate()) {
  const preview = card?.preview;
  if (!preview) return '';
  const releaseDate = preview.releaseDate;
  const distribution = preview.releaseKind === 'distribution';
  const action = distribution ? '배포' : '발매';
  if (!releaseDate) return `선공개 · ${action}일 미정`;
  if (date < releaseDate) return `선공개 · ${releaseDate.slice(5).replace('-', '/')} ${action}`;
  return card.officialPrinting ? '' : `${action} · 공식 목록 대조 대기`;
}

export function previewDeckIssues(deck, findCard, date = japanDate()) {
  const issues = new Map();
  for (const [group] of groups) {
    for (const number of Object.keys(deck[group])) {
      for (const [printing] of deckPrintings(deck, group, number)) {
        const card = findCard(number, printing);
        const label = savedPreviewLabel(card, printing, date);
        if (!label) continue;
        if (!issues.has(number)) issues.set(number, new Set());
        issues.get(number).add(label);
      }
    }
  }
  return issues;
}
