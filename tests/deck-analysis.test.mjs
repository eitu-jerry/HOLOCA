import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeDeck, openingOdds, cardStats, buildSnapshot, periodsFor, differences } from '../deck-analysis.mjs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const source = read('tournament-decks');
const catalog = new Map(read('official-cards').map(c => [c.cardNumber, c]));
const find = code => source.decks.find(d => d.code === code);
const sample = find('S02DS');
const stats = buildSnapshot(source, catalog);

test('counts stages, support types, limited and cheer independently of printings', () => {
  const { counts, key, members, cheer } = analyzeDeck(sample, catalog);
  assert.equal(key, 'hBP06-006/ムーナ・ホシノヴァ');
  assert.deepEqual([counts.holomem, counts.support, counts.debut, counts.first, counts.second], [31,19,11,12,8]);
  assert.deepEqual([counts.event, counts.item, counts.staff, counts.limited, counts.buzz], [9,8,2,11,0]);
  assert.equal(members[0].total, 31);
  assert.deepEqual(cheer, { blue: 20 });
  const kaela = analyzeDeck(find('2524TW'), catalog).counts;
  assert.deepEqual([kaela.buzz, kaela.first, kaela.tool], [4,11,10]);
});

test('same oshi with a different main line stays separate, ties prefer oshi', () => {
  assert.equal(analyzeDeck(find('DKWAL'), catalog).key, 'hBP07-006/AZKi');
  assert.equal(analyzeDeck(find('1A0VFE'), catalog).key, 'hBP07-006/沙花叉クロヱ');
  const tie = { ...find('DKWAL'), main_deck: { 'hBP02-035': 1, 'hBP07-063': 1 } };
  assert.equal(analyzeDeck(tie, catalog).key, 'hBP07-006/AZKi');
  assert.equal(analyzeDeck({...tie, oshi_cards:{}}, catalog).key, null);
  assert.equal(analyzeDeck({...tie, main_deck:{unknown:50}}, catalog).key, null);
});

test('opening hand without replacement and boundary counts', () => {
  assert.equal(openingOdds(0), 0);
  assert.equal(openingOdds(50, 2), 1);
  assert.equal(openingOdds(1, 2), 0);
  assert.equal(openingOdds(12).toFixed(4), '0.8737');
  assert.equal(openingOdds(11, 2).toFixed(3), '0.487');
});

test('filters incomplete, unknown and duplicate records and groups valid decks by month', () => {
  assert.equal(stats.included, 5333);
  assert.equal(stats.excluded, 11);
  const key = analyzeDeck(sample, catalog).key;
  const months = periodsFor(stats, key);
  assert.equal(months['2026-11'].size, 256);
  assert.equal(months.all.size, 441);
  assert.equal(months['2026-11'].totals.holomem, 7923);
  assert.equal(periodsFor(stats, 'absent').all, undefined);
  const invalid = [{...sample,code:'A',cheer_deck:{}},{...sample,code:'B',main_deck:{unknown:50}},
    {...sample,code:'C',oshi_cards:{}},{...sample,code:'D',main_deck:{'hY01-001':50}}];
  const small = buildSnapshot({...source,decks:[sample,sample,...invalid]},catalog);
  assert.equal(small.included, 1);
  assert.equal(small.excluded, 5);
});

test('adoption excludes zeros from mode and conditional mean, including ties and Extra Debut', () => {
  const group = periodsFor(stats, analyzeDeck(sample, catalog).key)['2026-11'];
  const watermelon = cardStats(group, 'hBP09-098');
  assert.deepEqual(watermelon.distribution, {0:190,1:14,2:15,3:9,4:28});
  assert.equal(watermelon.used,66);
  assert.deepEqual(watermelon.modes,[4]);
  assert.equal(watermelon.mean, 183/66);
  assert.equal(watermelon.average,183/256);
  assert.deepEqual(cardStats(group, 'missing').modes, []);
  assert.deepEqual(cardStats({size:5,cards:{a:{1:2,35:2}}}, 'a').modes,[1,35]);
  assert.ok(differences(sample, group).some(x=>x.number==='hBP09-098'));
  const unusual = { ...sample, main_deck: { ...sample.main_deck, 'hBP01-104': 1, 'hBP06-095': 2 } };
  const diff = differences(unusual, group).find(x => x.number === 'hBP06-095');
  assert.equal(diff.sameCount, 0);
  assert.deepEqual(differences(sample, {size:1,cards:{}}),[]);
});

test('checked in analysis matches the same source as Pages', () => {
  assert.deepEqual(read('deck-analysis'), stats);
});
