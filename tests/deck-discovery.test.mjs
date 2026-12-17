import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { cardStats, periodsFor } from '../deck-analysis.mjs';
import { overview, companions, majorTypes, monthOptions, recentFirsts, classify, suggestions, interactions } from '../deck-discovery.mjs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const snapshot = read('deck-analysis');
const raw = read('tournament-decks').decks;
const strategy = read('deck-strategies');
const key = 'hBP06-006/ムーナ・ホシノヴァ';
const month = '2026-11';
const period = overview(snapshot, month);
const moona = periodsFor(snapshot, key)[month];
const pc = 'hBP01-104';

test('full month defaults and conditional statistics include all zones', () => {
  assert.equal(monthOptions(snapshot).selected, month);
  assert.equal(period.size, 1046);
  const row = cardStats(period, pc);
  assert.equal(row.used, 941);
  assert.equal(row.mean, 3421/941);
  assert.deepEqual(row.modes, [4]);
  assert.equal(cardStats(period, 'hBP06-006').used, period.types.filter(t=>t.key.startsWith('hBP06-006/')).reduce((n,t)=>n+t.group.size,0));
  assert.equal(cardStats(period,'hY04-007').used, raw.filter(d=>d.event_date.startsWith(month) && d.cheer_deck['hY04-007'] && period.records.some(r=>r.code===d.code)).length);
  assert.equal(overview(snapshot,'all').size, snapshot.included);
  assert.deepEqual(majorTypes(period, 'missing'), []);
  assert.equal(majorTypes(period, pc)[0].key, key);
});

test('joint counts come from individual qualifying decks and never count copies or the card itself', () => {
  const others = companions(snapshot, moona, 'hBP09-098');
  const expected = raw.filter(d=>moona.records.some(r=>r.code===d.code) && d.main_deck['hBP09-098'] && d.main_deck[pc]);
  assert.equal(others.find(c=>c.number===pc).count, expected.length);
  assert.equal(others[0].count, 66);
  assert.ok(others.every(c=>c.number!=='hBP09-098' && c.rate===c.count/66));
  assert.deepEqual(companions(snapshot, moona, 'missing'), []);
  assert.equal(new Set(overview(snapshot,'all').records.map(r=>r.code)).size, 5333);
});

test('type records and first places are scoped to month, sorted newest first', () => {
  assert.equal(moona.size,256);
  assert.equal(recentFirsts(moona).length,46);
  assert.ok(recentFirsts(moona).every((r,i,a)=>r.rank===1 && r.date.startsWith(month) && (!i || r.date<=a[i-1].date)));
  assert.ok(period.types.some(t=>t.key==='hBP07-006/AZKi' && t.group.size===132));
  assert.ok(period.types.some(t=>t.key==='hBP07-006/沙花叉クロヱ' && t.group.size===12));
});

test('recommendations separate missing cards and never classify unused cards', () => {
  assert.deepEqual([1,.9,.899,.3,.299,0].map(classify), ['핵심','핵심','선택','선택','특이 채용',null]);
  const deck = raw.find(d=>d.code==='S02DS');
  const rows = suggestions(moona, deck.main_deck, strategy);
  assert.ok(rows.every(r=>!deck.main_deck[r.number] && r.used>0));
  assert.equal(rows.find(r=>r.number==='hBP01-108').tier, '선택');
  assert.ok(rows.find(r=>r.number==='hBP01-108').role);
  assert.ok(interactions(strategy,'hBP07-069',{'hBP07-100':4}).length);
  assert.deepEqual(interactions(strategy,'hBP07-069',{}),[]);
  assert.ok(interactions(strategy,'hBP07-100',{'hBP07-069':2}).length);
});

test('strategy roles and pairs refer to actual cards with observed joint adoption', () => {
  const all = overview(snapshot, 'all');
  for (const number of Object.keys(strategy.roles)) assert.ok(strategy.cards[number],number);
  for (const [a,b,text] of strategy.pairs) {
    assert.ok(strategy.cards[a] && strategy.cards[b] && a!==b && text.length>20);
    assert.ok(companions(snapshot,all,a).some(row=>row.number===b),a+' '+b);
  }
});

test('popular support options and the November Moona pool have role explanations', () => {
  const cards = new Map(read('official-cards').map(c=>[c.cardNumber,c]));
  for (const {group} of period.types.filter(t=>t.group.size>=10)) {
    for (const number of Object.keys(group.cards)) {
      if (group === moona || (cards.get(number).cardTypeCode.startsWith('support') && cardStats(group,number).rate>=.3)) {
        assert.ok(strategy.roles[number] && strategy.cards[number],number);
      }
    }
  }
});

test('rare adoptions stay distinct from zero and non-unanimous rates from 100%', async () => {
  const {percent} = await import('../deck-insights-view.mjs');
  assert.equal(percent(0),'0.0%');
  assert.equal(percent(2/5333),'<0.1%');
  assert.equal(percent(5332/5333),'>99.9%');
  assert.equal(percent(1),'100.0%');
  assert.equal(percent(941/1046),'90.0%');
});
