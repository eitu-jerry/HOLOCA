import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { winningPeriod, winningCards, dailyWins } from '../winning-decks.mjs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const source = read('tournament-decks');
const catalog = new Map(read('official-cards').map(card => [card.cardNumber, card]));
const sample = source.decks.find(deck => deck.code === 'S02DS');

test('latest tournament day anchors inclusive 7, 14 and 30 day windows', () => {
  for (const [days, start, size, types, pc] of [[7,'2026-11-25',19,8,19],[14,'2026-11-18',61,16,59],[30,'2026-11-02',126,20,119]]) {
    const group = winningPeriod(source, catalog, days);
    assert.deepEqual([group.start,group.end,group.size,group.types.length],[start,'2026-12-01',size,types]);
    assert.equal(group.types.reduce((sum,t) => sum+t.group.size,0), size);
    const rows = winningCards(group, catalog);
    assert.deepEqual([rows[0].number,rows[0].used,rows[0].rate],['hBP01-104',pc,pc/size]);
    assert.ok(rows.every(r => !group.extras[r.number]));
    const raw = source.decks.filter(d => d.rank === 1 && d.event_date >= start && d.main_deck['hBP01-104']);
    assert.equal(rows[0].mean, raw.reduce((sum,d) => sum+d.main_deck['hBP01-104'],0)/pc);
  }
});

test('only main deck supports rank, with the selected type as denominator', () => {
  const group = winningPeriod(source, catalog, 7);
  const first = group.types[0];
  assert.deepEqual([first.key,first.group.size],['hBP07-006/AZKi',8]);
  const supports = winningCards(first.group,catalog);
  assert.ok(supports.length);
  assert.ok(supports.every(r => catalog.get(r.number).cardTypeCode.startsWith('support') && r.rate === r.used/8));
  assert.ok(winningCards(group,catalog).every(r => catalog.get(r.number).cardTypeCode.startsWith('support')));
  assert.deepEqual(winningCards({cards:{'hBP09-062':{1:1}, 'hY01-001':{20:1}, missing:{1:1}},size:1},catalog),[]);
});

test('daily stacked counts include empty dates and match each leading type and the remainder', () => {
  for (const days of [7,14,30]) {
    const period = winningPeriod(source,catalog,days);
    const daily = dailyWins(period);
    assert.equal(daily.length,days);
    assert.equal(daily[0].date,period.start);
    assert.equal(daily.at(-1).date,period.end);
    assert.equal(daily.reduce((sum,d) => sum + d.total,0),period.size);
    for (const day of daily) {
      assert.equal(day.total,day.counts.reduce((sum,n) => sum+n,0));
      assert.equal(day.total,period.records.filter(r=>r.date===day.date).length);
    }
    for (const [i, type] of period.types.slice(0,3).entries()) {
      assert.equal(daily.reduce((sum,d) => sum+d.counts[i],0),type.group.size);
    }
    assert.equal(daily.find(d=>d.date==='2026-11-27').total,0);
    assert.equal(daily.find(d=>d.date==='2026-11-29').total,11);
  }
  assert.deepEqual(dailyWins(winningPeriod({...source,decks:[]},catalog,7)),[]);
});

test('denominator skips invalid, duplicate, non-winning, future and out-of-range decks', () => {
  const deck = (code, event_date, rank = 1) => ({...sample,code,event_date,rank});
  const data = {snapshotDate:'2024-03-06',decks:[
    deck('SECOND','2024-03-05',2), deck('YES','2024-02-28'), deck('YES','2024-02-29'),
    deck('OLD','2024-02-27'), deck('BAD','2024-02-31'), deck('FUTURE','2024-03-10'),
    {...deck('SHORT','2024-03-01'),main_deck:{}},
  ]};
  const group = winningPeriod(data,catalog,7);
  assert.deepEqual([group.start,group.end,group.size],['2024-02-28','2024-03-05',1]);
  assert.equal(group.records[0].code,'YES');
  assert.equal(winningPeriod({...data,decks:[]},catalog,7).size,0);
  assert.equal(winningPeriod({...data,decks:[data.decks[0]]},catalog,7).size,0);
});
