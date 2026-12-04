import { normalizeKoreanCardTerms } from './korean-card-terms.mjs?v=effect-colors';
import { printingKey } from './card-printing.mjs';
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

export async function loadCardData({ includeOfficialPrintings = false } = {}) {
  const [wikiCards, officialCards, translations] = await Promise.all([
    readCards(source), readCards('./data/official-cards.json'),
    loadLocalTranslations(),
  ]);
  const incoming = wikiCards.flatMap((card) => {
    const { ko, ja, en } = card.translations ?? {};
    const nameEntry = translatedField(translations, ko?.name, ja?.name, en?.name);
    if (!card.id || !card.cardNumber || !nameEntry) return [];
    return [{ ...card, nameEntry, name: nameEntry.text ?? nameEntry, image: safeImageUrl(card.imageUrl) }];
  });
  if (!incoming.length) throw new Error('위키 카드 없음');
  const wikiNumbers = new Set(incoming.map((card) => card.cardNumber));
  const wikiPrintings = new Set(includeOfficialPrintings
    ? incoming.map(({ cardNumber, image }) => JSON.stringify([cardNumber, printingKey(image)]))
    : []);
  for (const card of officialCards) {
    const key = printingKey(card.imageUrl);
    if (wikiNumbers.has(card.cardNumber) &&
        (!includeOfficialPrintings || !key || wikiPrintings.has(JSON.stringify([card.cardNumber, key])))) continue;
    const nameEntry = translatedField(translations, undefined, card.translations.ja.name);
    incoming.push({ ...card, nameEntry, name: nameEntry.text ?? nameEntry, image: safeImageUrl(card.imageUrl) });
  }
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

