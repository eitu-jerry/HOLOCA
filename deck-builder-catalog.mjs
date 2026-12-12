import { loadCardData, translatedField } from './card-data.mjs?v=printing-audit';
import { mergeCardPreviews } from './card-previews.mjs';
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

export function loadBuilderCardData() {
  return loadCardData();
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
