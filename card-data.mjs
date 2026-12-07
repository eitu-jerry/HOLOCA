import { normalizeKoreanCardTerms } from './korean-card-terms.mjs?v=effect-colors';
import { mergeCardPreviews } from './card-previews.mjs';
import { buildTagCatalog } from './card-tags.mjs';

const source = 'https://raw.githubusercontent.com/lichingchester/hololive-ocg-wiki/main/data/cards.json';
const official = 'https://hololive-official-cardgame.com';

export function translatedField(localTranslations, korean, japanese, english) {
  const text = korean?.trim();
  const local = Object.hasOwn(localTranslations, japanese) ? localTranslations[japanese] : '';
  if (local) return { text: normalizeKoreanCardTerms(local, japanese), local: true };
  if (text && (/[가-힣]/u.test(text) || !/[ぁ-ゖァ-ヺ々㐀-鿿]/u.test(text))) {
    return normalizeKoreanCardTerms(text, japanese);
  }
  return text || japanese || english;
}

function safeImageUrl(value) {
  try {
    const url = new URL(value);
    if (url.origin === official && url.pathname.startsWith('/wp-content/images/cardlist/')) return url.href;
  } catch {
    return null;
  }
  return null;
}

function imageIdentity(card) {
  const url = safeImageUrl(card.imageUrl);
  return url ? JSON.stringify([card.cardNumber, new URL(url).pathname]) : null;
}

export function mergeLibraryPreviews(cards, previews, translations) {
  return mergeCardPreviews(cards, previews.map((card) => {
    const { ja, ko } = card.translations;
    const nameEntry = translatedField(translations, ko?.name, ja.name);
    return { ...card, nameEntry, name: nameEntry.text ?? nameEntry, image: card.imageUrl };
  }));
}

export async function loadLibraryCardData() {
  const [base, previews] = await Promise.all([
    loadCardData({ allowOfficialFallback: true, includeOfficialPrintings: true }),
    readCards('./data/card-previews.json').catch((error) => {
      console.warn('선공개 카드 목록 로드 실패', error);
      return [];
    }),
  ]);
  const incoming = mergeLibraryPreviews(base.incoming, previews, base.translations);
  return { ...base, incoming, tagCatalog: buildTagCatalog(incoming) };
}

export async function loadCardData({ includeOfficialPrintings = false, allowOfficialFallback = false } = {}) {
  const [wikiCards, officialCards, translations] = await Promise.all([
    readCards(source).catch((error) => {
      if (!allowOfficialFallback) throw error;
      console.warn('위키 카드 로드 실패, 공식 카드 목록 사용', error);
      return [];
    }), readCards('./data/official-cards.json'),
    loadLocalTranslations(),
  ]);
  const officialByImage = new Map(officialCards.flatMap((card) => {
    const key = imageIdentity(card);
    return key ? [[key, card]] : [];
  }));
  const incoming = wikiCards.flatMap((card) => {
    const { ko, ja, en } = card.translations ?? {};
    const nameEntry = translatedField(translations, ko?.name, ja?.name, en?.name);
    if (!card.id || !card.cardNumber || !nameEntry) return [];
    const officialPrinting = officialByImage.get(imageIdentity(card));
    const identity = officialPrinting ? { id: officialPrinting.id, printingVariantKey: officialPrinting.printingVariantKey } : {};
    return [{ ...card, ...identity, nameEntry, name: nameEntry.text ?? nameEntry, image: safeImageUrl(card.imageUrl) }];
  });
  if (!incoming.length && !allowOfficialFallback) throw new Error('위키 카드 없음');
  const wikiNumbers = new Set(incoming.map((card) => card.cardNumber));
  const wikiPrintings = new Set(incoming.map(imageIdentity));
  for (const card of officialCards) {
    const key = imageIdentity(card);
    if (wikiNumbers.has(card.cardNumber) &&
        (!includeOfficialPrintings || !key || wikiPrintings.has(key))) continue;
    if (key) wikiPrintings.add(key);
    const nameEntry = translatedField(translations, undefined, card.translations.ja.name);
    incoming.push({ ...card, nameEntry, name: nameEntry.text ?? nameEntry, image: safeImageUrl(card.imageUrl) });
  }
  if (!incoming.length) throw new Error('카드 목록 없음');
  return { incoming, translations, tagCatalog: buildTagCatalog(incoming) };
}

export function loadLocalTranslations() {
  return readCards('./data/local-ko-translations.json').catch((error) => {
    console.warn('자체 번역 로드 실패', error);
    return {};
  });
}

async function readCards(url) {
  const response = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

