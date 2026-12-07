import { loadCardData, loadLocalTranslations, translatedField } from './card-data.mjs?v=printing-audit';
import { buildTagCatalog } from './card-tags.mjs';
import { mergeCardPreviews } from './card-previews.mjs';
import { groups } from './deck-view.mjs?v=type-review';
import { cardGroup } from './deck-builder-model.mjs';
import { extraDebutNumbers } from './data/extra-debut-cards.mjs';
import { normalizeKoreanCardTerms } from './korean-card-terms.mjs?v=effect-colors';
import {
  aliasesByCardNumber, aliasesByJapaneseCardName, aliasesByJapaneseNameFragment,
} from './search-aliases.mjs?v=ririka-kaela-names';

export async function readJson(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export function searchKey(text) {
  return normalizeKoreanCardTerms(text.normalize('NFKC')).toLocaleLowerCase('ko').replace(/\s+/g, '');
}

const nameAliases = Object.entries(aliasesByJapaneseNameFragment)
  .map(([name, aliases]) => [searchKey(name), aliases]);
const cheerNames = new Map([
  ['白エール', '흰색 엘'], ['緑エール', '초록색 엘'], ['赤エール', '빨간색 엘'],
  ['青エール', '파란색 엘'], ['紫エール', '보라색 엘'], ['黄エール', '노란색 엘'],
]);

const cheerColors = new Map([
  ['白エール', 'white'], ['緑エール', 'green'], ['赤エール', 'red'],
  ['青エール', 'blue'], ['紫エール', 'purple'], ['黄エール', 'yellow'],
]);

export async function loadSnapshot(tournamentData) {
  const [official, tournaments, images, translations] = await Promise.all([
    readJson('./data/official-cards.json').catch(() => []),
    tournamentData.catch(() => ({ decks: [], cards: {}, originalNames: {} })),
    readJson('./data/deck-card-images.json').catch(() => ({})),
    loadLocalTranslations(),
  ]);
  const known = new Map();
  for (const deck of tournaments.decks) {
    for (const [group] of groups) {
      for (const number of Object.keys(deck[group])) known.set(number, group);
    }
  }
  const incoming = [...official];
  const numbers = new Set(official.map((card) => card.cardNumber));
  for (const [cardNumber, group] of known) {
    if (numbers.has(cardNumber)) continue;
    const original = tournaments.originalNames[cardNumber];
    const name = original || tournaments.cards[cardNumber] || cardNumber;
    const cardTypeCode = group === 'oshi_cards' ? 'oshiCharacter'
      : group === 'cheer_deck' ? 'supportCheer' : undefined;
    incoming.push({
      cardNumber, cardTypeCode, group, imageUrl: images[cardNumber], tags: [],
      translations: { ja: { name }, ko: { name: cheerNames.get(name) || tournaments.cards[cardNumber] } },
    });
  }
  if (!incoming.length) throw new Error('저장된 카드 목록이 비어 있어요.');
  return {
    incoming: incoming.map((card) => {
      const { ja, ko } = card.translations;
      const nameEntry = translatedField(translations, ko?.name || cheerNames.get(ja.name), ja.name);
      return { ...card, nameEntry, name: nameEntry.text ?? nameEntry, image: card.imageUrl };
    }),
    translations,
    tagCatalog: buildTagCatalog(official),
  };
}

export function loadBuilderCardData() {
  return loadCardData({ includeOfficialPrintings: true });
}

export function hasUnlimitedCopies(card) {
  if (extraDebutNumbers.has(card.cardNumber)) return true;
  if (card.cardTypeCode !== 'character') return false;
  const japanese = card.translations.ja;
  const extra = 'このホロメンはデッキに何枚でも入れられる';
  const extraLines = [japanese?.extra, ...(japanese?.originalSections ?? [])
    .filter(([label]) => label === 'エクストラ').map(([, text]) => text)];
  return extraLines.some((line) => line?.includes(extra));
}

export function prepareCards(snapshot, live = [], previews = [], translations = {}) {
  const liveNumbers = new Set(live.map(({ cardNumber }) => cardNumber));
  return mergeCardPreviews([...live, ...snapshot.filter(({ cardNumber }) => !liveNumbers.has(cardNumber))], previews)
    .flatMap((card) => {
      const group = cardGroup(card.cardTypeCode) ?? card.group;
      if (!group) return [];
      const { ja, en, ko } = card.translations;
      const nameEntry = card.nameEntry ?? translatedField(translations, ko?.name, ja?.name);
      const name = card.name ?? nameEntry.text ?? nameEntry;
      const japanese = searchKey(ja?.name || name);
      const aliases = nameAliases.flatMap(([name, values]) => japanese.includes(name) ? values : []);
      const searchValues = [name, card.preview?.product, card.cardNumber, ja?.name, en?.name, ko?.name,
        cheerNames.get(ja?.name), ...aliases, ...(aliasesByJapaneseCardName[ja?.name] ?? []),
        ...(aliasesByCardNumber[card.cardNumber] ?? [])].filter(Boolean).map(searchKey);
      const colorCodes = (card.colorCodes ?? []).flatMap((color) => color.split('_'));
      const cheerColor = cheerColors.get(ja?.name);
      if (!colorCodes.length && cheerColor) colorCodes.push(cheerColor);
      return [{ ...card, name, nameEntry, image: card.image ?? card.imageUrl, group, searchValues, colorCodes, unlimitedCopies: hasUnlimitedCopies(card) }];
    }).sort((a, b) => a.cardNumber.localeCompare(b.cardNumber, 'en', { numeric: true }));
}
