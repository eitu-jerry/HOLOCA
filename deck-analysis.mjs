import { analyzeMainDeck, cardGroup, groupTotal } from './deck-builder-model.mjs';
import { oshiNames } from './deck-view.mjs';

export const stages = { debut: 'Debut', first: '1st', second: '2nd', spot: 'Spot' };
export const supports = {
  event: '이벤트', item: '아이템', staff: '스태프', tool: '도구', mascot: '마스코트', fan: '팬',
};
const supportKeys = new Map(Object.keys(supports).map(key => ['support' + key[0].toUpperCase() + key.slice(1), key]));
const original = card => card?.translations?.ja?.name;
const tieName = name => oshiNames(name)[0] || name;

export function analyzeDeck(deck, catalog) {
  const { total, holomem, support, unknown, bloom } = analyzeMainDeck(deck, catalog);
  const counts = { holomem, support, debut: bloom.debut, first: bloom.first, second: bloom.second,
    spot: bloom.spot, buzz: 0, limited: 0, event: 0, item: 0, staff: 0, tool: 0, mascot: 0, fan: 0 };
  const lines = new Map();
  let unresolved = unknown + bloom.unknown;
  for (const [number, copies] of Object.entries(deck.main_deck)) {
    const card = catalog.get(number);
    if (!card || cardGroup(card.cardTypeCode) !== 'main_deck') continue;
    const type = card.cardTypeCode;
    if (type.startsWith('support')) {
      const kind = supportKeys.get(type.replace(/Limited$/, ''));
      if (kind) counts[kind] += copies;
      else unresolved += copies;
      if (type.endsWith('Limited')) counts.limited += copies;
      continue;
    }
    if (type === 'buzzCharacter') counts.buzz += copies;
    if (!Object.hasOwn(stages, card.bloomLevelCode)) continue;
    const name = original(card);
    if (!name) { unresolved += copies; continue; }
    if (!lines.has(name)) lines.set(name, { name, number, total: 0, debut: 0, first: 0, second: 0, spot: 0 });
    const line = lines.get(name);
    line[card.bloomLevelCode] += copies;
    line.total += copies;
  }
  const oshi = Object.keys(deck.oshi_cards)[0];
  const leader = catalog.get(oshi);
  const sameName = line => Number(line.name === original(leader));
  const members = [...lines.values()].sort((a, b) => b.total - a.total || sameName(b) - sameName(a)
    || (tieName(a.name) < tieName(b.name) ? 1 : -1));
  const key = members.length && !unresolved && groupTotal(deck.oshi_cards) === 1 && leader?.cardTypeCode === 'oshiCharacter'
    ? oshi + '/' + members[0].name : null;
  const cheer = {};
  for (const [number, copies] of Object.entries(deck.cheer_deck)) {
    const card = catalog.get(number);
    const color = card?.cardTypeCode === 'supportCheer' && card.colorCodes?.[0] || 'unknown';
    cheer[color] = (cheer[color] ?? 0) + copies;
  }
  return { total, counts, members, cheer, oshi, key, unresolved };
}

// Probability of drawing at least one or two targets, before mulligans.
export function openingOdds(copies, minimum = 1) {
  if (copies < minimum) return 0;
  let none = 1, one = 0;
  for (let draw = 0; draw < 7; draw++) {
    const remaining = 50 - draw;
    one = one * (remaining - copies + 1) / remaining + none * copies / remaining;
    none *= (remaining - copies) / remaining;
  }
  return Math.max(0, Math.min(1, 1 - none - (minimum === 2 ? one : 0)));
}

function emptyGroup() {
  return { size: 0, totals: {}, cards: {}, extras: {}, examples: {}, records: [] };
}

function addCounts(target, source) {
  for (const [key, n] of Object.entries(source)) target[key] = (target[key] ?? 0) + n;
}

export function buildSnapshot(source, catalog) {
  const types = {};
  const seen = new Set();
  // Store presence once per deck. Copy distributions stay in the histograms.
  const ids = new Map();
  function indexOf(number) {
    if (!ids.has(number)) ids.set(number, ids.size);
    return ids.get(number);
  }
  for (const deck of source.decks) {
    if (!deck.code || seen.has(deck.code) || !/^\d{4}-\d{2}-\d{2}$/.test(deck.event_date)) continue;
    if (![deck.oshi_cards, deck.main_deck, deck.cheer_deck].every(group =>
      group && Object.values(group).every(q => Number.isSafeInteger(q) && q > 0))) continue;
    const { total, key, counts, cheer } = analyzeDeck(deck, catalog);
    if (!key || total !== 50 || groupTotal(cheer) !== 20 || cheer.unknown) continue;
    seen.add(deck.code);
    const months = types[key] ??= {};
    const group = months[deck.event_date.slice(0, 7)] ??= emptyGroup();
    group.size++;
    const extras = { ...deck.oshi_cards, ...deck.cheer_deck };
    group.records.push({ code: deck.code, date: deck.event_date, rank: deck.rank ?? null,
      ids: [...Object.keys(deck.main_deck), ...Object.keys(extras)].map(indexOf) });
    for (const [number, copies] of Object.entries(extras)) {
      const histogram = group.extras[number] ??= {};
      histogram[copies] = (histogram[copies] ?? 0) + 1;
    }
    addCounts(group.totals, counts);
    for (const [number, copies] of Object.entries(deck.main_deck)) {
      const histogram = group.cards[number] ??= {};
      histogram[copies] = (histogram[copies] ?? 0) + 1;
      group.examples[number] ??= deck.code;
    }
  }
  return { numbers: [...ids.keys()], snapshotDate: source.snapshotDate, included: seen.size, excluded: source.decks.length - seen.size, types };
}

export function periodsFor(snapshot, key) {
  const months = snapshot.types[key];
  if (!months) return {};
  return { all: combineGroups(Object.keys(months).sort().reverse().map(m => months[m])), ...months };
}

export function combineGroups(groups) {
  const all = emptyGroup();
  for (const group of groups) {
    all.records.push(...group.records);
    for (const [number, histogram] of Object.entries(group.extras)) {
      addCounts(all.extras[number] ??= {}, histogram);
    }
    all.size += group.size;
    addCounts(all.totals, group.totals);
    for (const [number, histogram] of Object.entries(group.cards)) {
      addCounts(all.cards[number] ??= {}, histogram);
      all.examples[number] ??= group.examples[number];
    }
  }
  return all;
}

export function cardStats(group, number) {
  const histogram = group.cards[number] ?? {};
  const used = groupTotal(histogram);
  const copies = Object.entries(histogram).reduce((sum, [n, count]) => sum + Number(n) * count, 0);
  const peak = Math.max(0, ...Object.values(histogram));
  return { number, used, rate: used / group.size, mean: used ? copies / used : 0, average: copies / group.size,
    modes: Object.keys(histogram).filter(n => histogram[n] === peak).map(Number),
    distribution: { 0: group.size - used, ...histogram } };
}

export function differences(deck, group) {
  if (group.size < 10) return [];
  return [...new Set([...Object.keys(group.cards), ...Object.keys(deck.main_deck)])].map(number => {
    const stats = cardStats(group, number);
    const copies = deck.main_deck[number] ?? 0;
    return { ...stats, copies, sameCount: stats.distribution[copies] ?? 0, delta: copies - stats.average };
  }).filter(row => Math.abs(row.delta) >= 0.75 || (row.copies && row.rate < 0.1) || (!row.copies && row.rate >= 0.5))
    .sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 3);
}
