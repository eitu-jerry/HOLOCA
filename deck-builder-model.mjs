import { printingKey } from './card-printing.mjs';
import { deckTitle, groups } from './deck-view.mjs?v=type-review';

export function cardGroup(type) {
  if (type === 'oshiCharacter') return 'oshi_cards';
  if (type === 'supportCheer') return 'cheer_deck';
  if (type === 'character' || type === 'buzzCharacter' || type?.startsWith('support')) return 'main_deck';
}

export function createDeck(id, source, images = {}) {
  const deck = { id, name: source ? `${deckTitle(source)} 연습 덱` : '새 덱' };
  if (source) deck.sourceCode = source.code;
  for (const [key] of groups) {
    deck[key] = {};
    for (const [number, count] of Object.entries(source?.[key] ?? {})) {
      changeQuantity(deck, key, number, count, printingKey(images[number]));
    }
  }
  return deck;
}

export function deckPrintings(deck, key, number) {
  let unassigned = deck[key][number] ?? 0;
  const entries = [];
  for (const [printing, count] of Object.entries(deck.printings?.[key]?.[number] ?? {})) {
    if (!Number.isSafeInteger(count) || count <= 0 || count > unassigned) continue;
    entries.push([printing, count]);
    unassigned -= count;
  }
  if (unassigned > 0) entries.unshift([null, unassigned]);
  return entries;
}

export function changeQuantity(deck, key, number, delta, printing = null) {
  const cards = deck[key];
  const entries = new Map(deckPrintings(deck, key, number));
  const count = entries.get(printing) ?? 0;
  const change = Math.max(delta, -count);
  if (!change) return;
  const next = (cards[number] ?? 0) + change;
  if (next > 0) cards[number] = next;
  else delete cards[number];

  if (printing !== null) entries.set(printing, count + change);
  const saved = [...entries].filter(([variant, quantity]) => variant !== null && quantity > 0);
  if (saved.length) {
    deck.printings ??= {};
    deck.printings[key] ??= {};
    deck.printings[key][number] = Object.fromEntries(saved);
  } else if (deck.printings?.[key]) {
    delete deck.printings[key][number];
  }
}

export function groupTotal(cards) {
  return Object.values(cards).reduce((sum, count) => sum + count, 0);
}

function mainDeckType(card) {
  const type = card?.cardTypeCode;
  if (type === 'character' || type === 'buzzCharacter') return 'holomem';
  if (cardGroup(type) === 'main_deck') return 'support';
  return 'unknown';
}

const mainDeckTypeOrder = { holomem: 0, support: 1, unknown: 2 };
const bloomOrder = { debut: 0, first: 1, second: 2, spot: 3 };

function mainDeckSubgroup(card, type) {
  if (type === 'holomem') return bloomOrder[card.bloomLevelCode] ?? 4;
  if (type === 'support') return Number(card.cardTypeCode.endsWith('Limited'));
  return 0;
}

export function orderedDeckNumbers(deck, group, cardsByNumber) {
  const numbers = Object.keys(deck[group]).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (group === 'main_deck') {
    numbers.sort((a, b) => {
      const first = cardsByNumber.get(a);
      const second = cardsByNumber.get(b);
      const firstType = mainDeckType(first);
      const secondType = mainDeckType(second);
      return mainDeckTypeOrder[firstType] - mainDeckTypeOrder[secondType] ||
        mainDeckSubgroup(first, firstType) - mainDeckSubgroup(second, secondType);
    });
  }
  return numbers;
}

export function analyzeMainDeck(deck, cardsByNumber) {
  const analysis = {
    total: groupTotal(deck.main_deck), holomem: 0, support: 0, unknown: 0,
    bloom: { debut: 0, first: 0, second: 0, spot: 0, unknown: 0 },
  };
  for (const [number, count] of Object.entries(deck.main_deck)) {
    const card = cardsByNumber.get(number);
    const type = mainDeckType(card);
    analysis[type] += count;
    if (type === 'holomem') {
      const stage = Object.hasOwn(analysis.bloom, card.bloomLevelCode) ? card.bloomLevelCode : 'unknown';
      analysis.bloom[stage] += count;
    }
  }
  return analysis;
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

export function deckText(deck, previewIssues = new Map()) {
  const labels = [...previewIssues.values()].flatMap((entries) => [...entries]);
  const notice = labels.some((label) => label.startsWith('선공개')) ? '선공개 카드 포함 · 연습용'
    : labels.length ? '공식 목록 대조 대기 카드 포함' : '';
  return [deck.name || '새 덱', ...(notice ? [notice] : []), ...groups.map(([key, label]) => [
    `[${label} ${groupTotal(deck[key])}장]`,
    ...Object.entries(deck[key]).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      .map(([number, count]) => {
        const labels = previewIssues.get(number);
        return `${number} ×${count}${labels?.size ? ` (${[...labels].join(', ')})` : ''}`;
      }),
  ].join('\n'))].join('\n\n');
}
