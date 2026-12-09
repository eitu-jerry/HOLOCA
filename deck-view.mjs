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


export function deckListParams(source) {
  const params = new URLSearchParams();
  for (const name of ['card', 'q', 'rank', 'page']) {
    const value = source.get(name);
    if (value) params.set(name, value);
  }
  return params;
}

export function deckCardListHref(cardNumber) {
  return `./decks.html?${new URLSearchParams({ card: cardNumber })}`;
}

export function deckCardCount(deck, cardNumber) {
  const number = cardNumber.toLowerCase();
  let quantity = 0;
  for (const [group] of groups) {
    const cards = deck[group];
    if (Object.hasOwn(cards, cardNumber)) {
      quantity += cards[cardNumber];
      continue;
    }
    const key = Object.keys(cards).find((key) => key.toLowerCase() === number);
    if (key) quantity += cards[key];
  }
  return quantity;
}

export function recentDeckAdoption(decks, cardNumber) {
  return decks
    .filter((deck) => Number.isInteger(deck.rank) && deck.rank >= 1 && deck.rank <= 4 &&
      /^\d{4}-\d{2}-\d{2}$/u.test(deck.event_date))
    .flatMap((deck) => {
      const quantity = deckCardCount(deck, cardNumber);
      return quantity > 0 ? [{ deck, quantity }] : [];
    })
    .sort((a, b) => b.deck.event_date.localeCompare(a.deck.event_date) ||
      a.deck.rank - b.deck.rank || a.deck.code.localeCompare(b.deck.code))
    .slice(0, 3);
}

export function deckSummary(deck) {
  const summary = element('span', '', 'deck-summary');
  if (deck.placement) summary.append(element('span', deck.placement, 'deck-placement'));
  const date = formatDeckDate(deck.event_date);
  if (date) summary.append(element('span', date));
  return summary;
}


export function deckEventName(name) {
  const event = element('span', name);
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name)) event.lang = 'ja';
  return event;
}
