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
  for (const name of ['card', 'q', 'rank', 'format', 'stage', 'stock', 'page']) {
    const value = source.get(name);
    if (value) params.set(name, value);
  }
  return params;
}

export const formatNames = { individual:'개인전', trio:'트리오', unknown:'형식 미표기' };
export const stageNames = {
  main:'본선', qualifier:'예선 라운드', area:'지역 예선', shop:'매장 예선', swiss:'스위스', unknown:'단계 미표기',
};

export function tournamentInfo(deck) {
  // Only the rank prefix describes the result. The parenthesized text is a player or team name.
  const placement = (deck.placement ?? '').normalize('NFKC').split(/\d+(?:st|nd|rd|th)\b|\(/i)[0];
  const event = (deck.event ?? '').normalize('NFKC');
  const cup = /(?:ブルームカップ|セレクションカップ|\b(?:bloom|selection)\s*cup\b)(?!\s*DX)/i.test(event);
  const area = /エリア予選|地区予選/.test(event);
  const formatOf = text => /トリオ|\btrio\b/i.test(text) ? 'trio'
    : /個人戦|\bindividual\b/i.test(text) ? 'individual' : null;
  const roundOf = text => /\b(?:qualifiers?|preliminar(?:y|ies))\b|予選ラウンド/i.test(text) ? 'qualifier'
    : /決勝ラウンド|決勝トーナメント|本戦|本選|\b(?:finals?|playoffs?)\b/i.test(text) ? 'main' : null;
  const explicitFormat = formatOf(placement) ?? formatOf(event);
  const areaCup = area && /Exstreamer Cup 25-26|エクストリーマーカップ25-26/i.test(event);
  const format = explicitFormat ?? (cup || areaCup ? 'individual' : 'unknown');
  const stage = roundOf(placement) ?? roundOf(event) ?? (area ? 'area'
    : /店舗予選/.test(event) ? 'shop' : /予選/.test(event) ? 'qualifier'
    : cup && format === 'individual' ? 'swiss' : 'unknown');
  return {format,stage};
}

export function tournamentLabels(deck) {
  const {format,stage} = tournamentInfo(deck);
  const labels = element('span','','tournament-labels');
  if (format === 'unknown' && stage === 'unknown') {
    labels.append(element('span','형식·단계 미표기'));
  } else {
    labels.append(element('span',formatNames[format],format === 'unknown' ? '' : 'event-format'),
      element('span',stageNames[stage],stage === 'unknown' ? '' : 'event-stage'));
  }
  return labels;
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
