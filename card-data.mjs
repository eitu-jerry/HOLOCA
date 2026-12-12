import { normalizeKoreanCardTerms } from './korean-card-terms.mjs?v=effect-colors';
import { mergeCardPreviews } from './card-previews.mjs';
import { buildTagCatalog } from './card-tags.mjs';

import { lookup } from './translation-lookup.mjs';
import { officialCount, officialHash } from './data/official-meta.mjs';

const official = 'https://hololive-official-cardgame.com';

export function translatedField(localTranslations, korean, japanese, english) {
  const text = korean?.trim();
  const key = lookup(localTranslations, japanese).key;
  const local = key && localTranslations[key];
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

export function mergeLibraryPreviews(cards, previews, translations) {
  return mergeCardPreviews(cards, previews.map((card) => {
    const { ja, ko } = card.translations;
    const nameEntry = translatedField(translations, ko?.name, ja.name);
    return { ...card, nameEntry, name: nameEntry.text ?? nameEntry, image: card.imageUrl };
  }));
}

export async function loadLibraryCardData() {
  const [base, previews] = await Promise.all([
    loadCardData(),
    readCards('./data/card-previews.json').catch((error) => {
      console.warn('선공개 카드 목록 로드 실패', error);
      return [];
    }),
  ]);
  const incoming = mergeLibraryPreviews(base.incoming, previews, base.translations);
  return { ...base, incoming, tagCatalog: buildTagCatalog(incoming) };
}

export async function loadCardData() {
  const [cards, translations] = await Promise.all([
    readCards('./data/official-cards.json'), loadLocalTranslations(),
  ]);
  if (!Array.isArray(cards) || cards.length !== officialCount) throw new Error('공식 카드 수 불일치');
  if (globalThis.crypto?.subtle) {
    const canonical = '[\n' + cards.map(card => JSON.stringify(card)).join(',\n') + '\n]\n';
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
    const hash = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
    if (hash !== officialHash) throw new Error('공식 카드 검증 실패');
  }
  const ids = new Set();
  const incoming = cards.map(card => {
    const name = card.translations?.ja?.name;
    const image = safeImageUrl(card.imageUrl);
    if (!name || !image || !card.cardNumber || !card.cardTypeCode || !card.id || ids.has(card.id)) {
      throw new Error('잘못된 공식 카드');
    }
    ids.add(card.id);
    const nameEntry = translatedField(translations, undefined, name);
    return { ...card, nameEntry, name: nameEntry.text ?? nameEntry, image };
  });
  return { incoming, translations, tagCatalog: buildTagCatalog(incoming) };
}

export async function loadLocalTranslations() {
  try {
    const dictionary = await readCards('./data/local-ko-translations.json');
    if (!dictionary || Array.isArray(dictionary) || !Object.keys(dictionary).length ||
        !Object.values(dictionary).every(value => typeof value === 'string')) throw new Error('번역 파일 오류');
    return dictionary;
  } catch (error) {
    console.warn('자체 번역 로드 실패', error);
    return Object.defineProperty({}, 'unavailable', { value: true });
  }
}

async function readCards(url) {
  const response = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

