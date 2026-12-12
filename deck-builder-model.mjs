import { printingKey } from './card-printing.mjs';
import { deckTitle, groups, oshiNames } from './deck-view.mjs?v=type-review';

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
const holomemNameOrder = new Intl.Collator('ko');

function holomemName(card) {
  const original = card.translations?.ja?.name;
  return (oshiNames(original)[0] || original || card.name || '').trim();
}

function mainDeckSubgroup(card, type) {
  if (type === 'holomem') return bloomOrder[card.bloomLevelCode] ?? 4;
  if (type === 'support') return Number(card.cardTypeCode.endsWith('Limited'));
  return 0;
}

export function orderedDeckNumbers(deck, group, cardsByNumber, sort = 'bloom-holomem') {
  const numbers = Object.keys(deck[group]).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (group === 'main_deck') {
    numbers.sort((a, b) => {
      const first = cardsByNumber.get(a);
      const second = cardsByNumber.get(b);
      const firstType = mainDeckType(first);
      const secondType = mainDeckType(second);
      const typeOrder = mainDeckTypeOrder[firstType] - mainDeckTypeOrder[secondType];
      if (typeOrder) return typeOrder;
      const subgroupOrder = mainDeckSubgroup(first, firstType) - mainDeckSubgroup(second, secondType);
      const compareNames = sort === 'holomem' || (sort === 'bloom-holomem' && subgroupOrder === 0);
      if (compareNames && firstType === 'holomem') {
        const firstName = holomemName(first);
        const secondName = holomemName(second);
        const nameOrder = Number(!firstName) - Number(!secondName) || holomemNameOrder.compare(firstName, secondName);
        if (nameOrder) return nameOrder;
      }
      return subgroupOrder;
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
  const report = { groups: {}, cards: {}, complete: true, unconfirmed: [] };
  for (const [key, , expected] of groups) {
    const difference = groupTotal(deck[key]) - expected;
    report.groups[key] = difference
      ? [`${Math.abs(difference)}장 ${difference > 0 ? '초과' : '부족'}`]
      : [];
    const issues = new Map();
    for (const [number, count] of Object.entries(deck[key])) {
      const expectedGroup = expectedGroups.get(number);
      if (!expectedGroup) report.unconfirmed.push(number);
      if (expectedGroup && expectedGroup !== key) issues.set(number, '카드 종류와 덱 구역이 달라요.');
      else if (key === 'main_deck' && count > 4 && !unlimitedCopies.has(number)) issues.set(number, '기본 상한 4장 초과');
    }
    report.cards[key] = issues;
    report.complete &&= !difference && !issues.size;
  }
  report.verified = !report.unconfirmed.length;
  return report;
}

const previewNotice = '선공개 카드 포함 · 연습용';
const unconfirmedNotice = '공식 목록 대조 대기 카드 포함';

export function deckText(deck, previewIssues = new Map()) {
  const labels = [...previewIssues.values()].flatMap((entries) => [...entries]);
  const notice = labels.some((label) => label.startsWith('선공개')) ? previewNotice
    : labels.length ? unconfirmedNotice : '';
  return [deck.name || '새 덱', ...(notice ? [notice] : []), ...groups.map(([key, label]) => [
    `[${label} ${groupTotal(deck[key])}장]`,
    ...Object.entries(deck[key]).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      .map(([number, count]) => {
        const labels = previewIssues.get(number);
        return `${number} ×${count}${labels?.size ? ` (${[...labels].join(', ')})` : ''}`;
      }),
  ].join('\n'))].join('\n\n');
}

export function parseDeckText(id, text) {
  const lines = text.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean);
  const [name] = lines;
  if (!name) return null;
  const deck = createDeck(id);
  deck.name = name;
  let index = [previewNotice, unconfirmedNotice].includes(lines[1]) ? 2 : 1;
  // The editor renders one tile per copy. Bound the number created by pasted input.
  let capacity = 1000;
  for (const [key, label] of groups) {
    const header = lines[index++]?.match(/^\[(.+) (\d+)장\]$/u);
    if (header?.[1] !== label) return null;
    let remaining = Number(header[2]);
    if (remaining > capacity) return null;
    capacity -= remaining;
    while (remaining > 0) {
      const row = lines[index++]?.match(/^(h[A-Z]+\d*-\d+) ×(\d+)(?: \(.+\))?$/u);
      if (!row) return null;
      const [, number, quantity] = row;
      const count = Number(quantity);
      if (!count || count > remaining || Object.hasOwn(deck[key], number)) return null;
      deck[key][number] = count;
      remaining -= count;
    }
  }
  return index === lines.length ? deck : null;
}
