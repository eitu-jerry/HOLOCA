import { aliasesByJapaneseNameFragment } from './search-aliases.mjs?v=vivian-name';

export const groups = [
  ['oshi_cards', '오시 홀로멤', 1],
  ['main_deck', '메인 덱', 50],
  ['cheer_deck', '엘 덱', 20],
];

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function oshiNames(oshi) {
  return Object.hasOwn(aliasesByJapaneseNameFragment, oshi)
    ? aliasesByJapaneseNameFragment[oshi]
    : [];
}

export function deckTitle(deck) {
  const localized = oshiNames(deck.oshi)[0];
  return localized || deck.oshi || deck.title || deck.code;
}

const deckDateFormatter = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'UTC' });

export function formatDeckDate(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.valueOf()) ? deckDateFormatter.format(date) : value;
}
