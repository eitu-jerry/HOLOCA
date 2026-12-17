import { cardStats, combineGroups, periodsFor } from './deck-analysis.mjs';

export function monthOptions(snapshot) {
  const months = [...new Set(Object.values(snapshot.types).flatMap(Object.keys))].sort().reverse();
  return { months, selected: months.find(month => month < snapshot.snapshotDate.slice(0, 7)) ?? 'all' };
}

export function overview(snapshot, period) {
  const types = [];
  for (const [key, months] of Object.entries(snapshot.types)) {
    const group = period === 'all' ? periodsFor(snapshot, key).all : months[period];
    if (group) types.push({ key, group });
  }
  types.sort((a,b) => b.group.size - a.group.size || a.key.localeCompare(b.key));
  const total = combineGroups(types.map(t => t.group));
  return { ...total, cards: { ...total.cards, ...total.extras }, types };
}

export function majorTypes(period, number) {
  return period.types.map(({key, group}) => {
    const histogram = group.cards[number] ?? group.extras[number];
    const used = histogram ? Object.values(histogram).reduce((a,b) => a+b, 0) : 0;
    return { key, used, size: group.size };
  }).filter(t => t.used).sort((a,b) => b.used - a.used);
}

export function companions(snapshot, group, number) {
  const id = snapshot.numbers.indexOf(number);
  const counts = new Map();
  let used = 0;
  for (const record of group.records) {
    if (!record.ids.includes(id)) continue;
    used++;
    for (const other of record.ids) {
      const n = snapshot.numbers[other];
      // Show main-deck partners only, including when the focus is an oshi or cheer.
      if (other !== id && group.cards[n] && !group.extras[n]) counts.set(n, (counts.get(n) ?? 0) + 1);
    }
  }
  return [...counts].map(([number,count]) => ({ number, count, rate: count / used }))
    .sort((a,b) => b.count - a.count || a.number.localeCompare(b.number));
}

export function recentFirsts(group) {
  return group.records.filter(r => r.rank === 1).sort((a,b) => b.date.localeCompare(a.date) || a.code.localeCompare(b.code));
}

export function classify(rate) {
  return rate >= .9 ? '핵심' : rate >= .3 ? '선택' : rate > 0 ? '특이 채용' : null;
}

export function suggestions(group, main, strategy) {
  return Object.keys(group.cards).filter(n => !main[n]).map(number => {
    const stats = cardStats(group, number);
    return { ...stats, tier: classify(stats.rate), role: strategy?.roles?.[number] };
  }).filter(r => r.used).sort((a,b) => b.used - a.used || b.average - a.average);
}

export function interactions(strategy, number, present) {
  return (strategy?.pairs ?? []).flatMap(([a,b,text]) => {
    const other = a === number ? b : b === number ? a : null;
    return other && present[other] ? [{ other, text }] : [];
  });
}
