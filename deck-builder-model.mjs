import { deckTitle, groups } from './deck-view.mjs?v=type-review';

export function cardGroup(type) {
  if (type === 'oshiCharacter') return 'oshi_cards';
  if (type === 'supportCheer') return 'cheer_deck';
  if (type === 'character' || type === 'buzzCharacter' || type?.startsWith('support')) return 'main_deck';
}

export function createDeck(id, source) {
  const deck = { id, name: source ? `${deckTitle(source)} 연습 덱` : '새 덱' };
  if (source) deck.sourceCode = source.code;
  for (const [key] of groups) deck[key] = { ...source?.[key] };
  return deck;
}

export function changeQuantity(deck, key, number, delta) {
  const cards = deck[key];
  const next = (Object.hasOwn(cards, number) ? cards[number] : 0) + delta;
  if (next > 0) cards[number] = next;
  else delete cards[number];
}

export function groupTotal(cards) {
  return Object.values(cards).reduce((sum, count) => sum + count, 0);
}

export function deckIssues(deck, expectedGroups, unlimitedCopies = new Set()) {
  const report = { groups: {}, cards: {}, complete: true };
  for (const [key, , expected] of groups) {
    const difference = groupTotal(deck[key]) - expected;
    report.groups[key] = difference
      ? [`${Math.abs(difference)}장 ${difference > 0 ? '초과' : '부족'}`]
      : [];
    const issues = new Map();
    for (const [number, count] of Object.entries(deck[key])) {
      const expectedGroup = expectedGroups.get(number);
      if (expectedGroup && expectedGroup !== key) issues.set(number, '카드 종류와 덱 구역이 달라요.');
      else if (key === 'main_deck' && count > 4 && !unlimitedCopies.has(number)) issues.set(number, '기본 상한 4장 초과');
    }
    report.cards[key] = issues;
    report.complete &&= !difference && !issues.size;
  }
  return report;
}

export function deckText(deck) {
  return [deck.name || '새 덱', ...groups.map(([key, label]) => [
    `[${label} ${groupTotal(deck[key])}장]`,
    ...Object.entries(deck[key]).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      .map(([number, count]) => `${number} ×${count}`),
  ].join('\n'))].join('\n\n');
}
