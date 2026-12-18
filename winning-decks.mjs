import { buildSnapshot, cardStats, combineGroups, periodsFor } from './deck-analysis.mjs';

export const windows = [7, 14, 30];

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function winningPeriod(source, catalog, days) {
  if (!windows.includes(days)) throw new RangeError('지원하지 않는 집계 기간');
  // Anchor to the latest tournament, even when that day only has lower placements.
  let end = '';
  const dates = new Set(source.decks.map(deck => deck.event_date));
  for (const date of dates) {
    if (!validDate(date) || date > source.snapshotDate) dates.delete(date);
    else if (date > end) end = date;
  }
  const first = new Date(end || source.snapshotDate);
  first.setUTCDate(first.getUTCDate() - days + 1);
  const start = end ? first.toISOString().slice(0, 10) : '';
  const decks = source.decks.filter(d => d.rank === 1 && dates.has(d.event_date) && d.event_date >= start);
  const snapshot = buildSnapshot({ decks, snapshotDate: source.snapshotDate }, catalog);
  const types = Object.keys(snapshot.types).map(key => ({ key, group: periodsFor(snapshot, key).all }))
    .sort((a,b) => b.group.size - a.group.size || a.key.localeCompare(b.key));
  return { ...combineGroups(types.map(t => t.group)), types, start, end, excluded: snapshot.excluded };
}

export function winningCards(group, catalog) {
  return Object.keys(group.cards).filter(number => {
    const type = catalog.get(number)?.cardTypeCode;
    return type?.startsWith('support') && type !== 'supportCheer';
  }).map(number => cardStats(group, number))
    .sort((a,b) => b.used - a.used || b.mean - a.mean || a.number.localeCompare(b.number));
}

// Keep the same top three series across the window, including days with no records.
export function dailyWins(period) {
  if (!period.start) return [];
  const byDate = new Map();
  const series = Math.min(4,period.types.length);
  for (const day = new Date(period.start); day <= new Date(period.end); day.setUTCDate(day.getUTCDate()+1)) {
    const date = day.toISOString().slice(0,10);
    byDate.set(date,{date,total:0,counts:Array(series).fill(0)});
  }
  period.types.forEach(({group},index) => {
    for (const record of group.records) {
      const day = byDate.get(record.date);
      day.total++;
      day.counts[Math.min(index,3)]++;
    }
  });
  return [...byDate.values()];
}
