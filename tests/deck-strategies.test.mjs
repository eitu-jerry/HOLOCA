import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const readData = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const official = readData('official-cards');
const byNumber = new Map(official.map(card => [card.cardNumber, card]));
const mainNames = new Set(official
  .filter(card => ['character', 'buzzCharacter'].includes(card.cardTypeCode))
  .map(card => card.translations.ja.name));

test('strategy keys use official oshi numbers and Japanese main names', () => {
  const { types, cards } = readData('deck-strategies');
  for (const key of Object.keys(types)) {
    const [oshi, main, ...extra] = key.split('/');
    assert.equal(byNumber.get(oshi)?.cardTypeCode, 'oshiCharacter', key);
    assert.equal(extra.length, 0, key);
    if (main !== undefined) assert.ok(mainNames.has(main), key);
  }
  for (const number of Object.keys(cards)) {
    const type = byNumber.get(number)?.cardTypeCode;
    assert.ok(type && !['oshiCharacter', 'supportCheer'].includes(type), number);
  }
  for (const [key, text] of [...Object.entries(types), ...Object.entries(cards)]) {
    assert.match(text, /[가-힣].+\.$/u, key);
    assert.doesNotMatch(text, /…|\.\.\.|TODO|undefined|승리 보장|필승/, key);
    for (const number of text.match(/h[A-Z]+\d+-\d+/g) ?? []) assert.ok(byNumber.has(number), key);
  }
});

test('AZKi and Kobo distinguish different primary attackers from their generic skills', () => {
  const { types } = readData('deck-strategies');
  assert.match(types['hBP07-006/AZKi'], /프론티어 스피릿.{0,8}4장/);
  assert.match(types['hBP07-006/沙花叉クロヱ'], /같은 (?:블룸 )?단계/);
  assert.doesNotMatch(types['hBP07-006'], /클로에|프론티어 스피릿/);
  assert.match(types['hBP01-008/ムーナ・ホシノヴァ'], /엘 3장/);
  assert.doesNotMatch(types['hBP01-008'], /무나/);
  assert.match(types['hBP06-006'], /6장 이상/);
});

test('card reasons preserve deployment, damage and life-loss conditions', () => {
  const { cards } = readData('deck-strategies');
  assert.match(cards['hBP01-104'], /Debut/);
  assert.match(cards['hBP05-074'], /매수 제한/);
  assert.match(cards['hBP06-090'], /라이프가? 4 이하/);
  assert.match(cards['hBP02-079'], /라이프.{0,10}않/);
  assert.match(cards['hBP07-069'], /홀로파워 4장/);
  assert.match(cards['hBP09-062'], /무나.{0,10}오시|오시.{0,10}무나/);
  assert.match(cards['hBP09-062'], /파란 엘 5장/);
  assert.match(cards['hBP02-040'], /턴에 1회/);
});

test('attack sequencing and cheer thresholds stay specific to each attacker', () => {
  const { cards } = readData('deck-strategies');
  assert.match(cards['hBP08-039'], /파란 엘이? 6장 이상/);
  assert.match(cards['hBP08-059'], /빨간 엘이? 6장 이상/);
  assert.match(cards['hBP09-057'], /두 번째.+세 번째/);
  assert.match(cards['hBP09-083'], /5장 이상/);
  assert.match(cards['hBP07-083'], /상대.{0,20}40/);
});
