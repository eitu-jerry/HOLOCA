import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeCardEffects, effectLabels } from '../card-effects.mjs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const cards = read('official-cards');
const previews = read('card-previews');
const byNumber = new Map(cards.map(card => [card.cardNumber, card]));
const profile = number => analyzeCardEffects(byNumber.get(number));

test('Buzz and Spot defaults stay out of effects across printings and previews', () => {
  for (const card of [...cards, ...previews]) {
    const { traits, categories } = analyzeCardEffects(card);
    assert.equal(traits.includes('buzzDown'), card.cardTypeCode === 'buzzCharacter', card.cardNumber);
    assert.equal(traits.includes('noBloom'), card.bloomLevelCode === 'spot', card.cardNumber);
    if (card.cardTypeCode === 'buzzCharacter') assert.ok(!categories.includes('lifeLoss'), card.cardNumber);
    assert.ok(!categories.includes('noBloom') && !categories.includes('unlimited'));
  }
  assert.ok(profile('hBP03-023').categories.includes('boost'));
  assert.deepEqual(profile('hSD01-014').categories, []);
  assert.equal(effectLabels.noBloom, undefined);
  assert.equal(effectLabels.unlimited, undefined);
});

test('copy rules and permanent names are traits while granted attributes are effects', () => {
  assert.deepEqual(profile('hBP01-009').traits, ['unlimited']);
  assert.deepEqual(profile('hBP01-009').categories, ['restrict']);
  assert.deepEqual(profile('hBP08-062').traits, []);
  assert.deepEqual(profile('hBP09-100').traits, ['alternateName']);
  assert.ok(profile('hBP09-100').categories.includes('heal'));
  assert.ok(!profile('hBP09-100').categories.includes('identity'));
  assert.ok(profile('hBP08-006').categories.includes('identity'));
  assert.ok(profile('hBP09-022').categories.includes('identity'));
});

test('deck totals separate intrinsic traits from life penalties on equipped tools', async () => {
  const { deckEffectCounts, deckTraitCounts } = await import('../card-effects.mjs');
  const main = {'hSD01-006':3,'hSD01-014':2,'hBP08-103':1,'hBP10-100':3,'hBP01-009':5};
  const counts = deckEffectCounts(main, byNumber);
  assert.equal(counts.lifeLoss, 4);
  assert.equal(counts.noBloom, undefined);
  assert.equal(counts.unlimited, undefined);
  assert.deepEqual(deckTraitCounts(main, byNumber), {buzzDown:3, noBloom:2, unlimited:5});
  for (const [number, amount] of [['hBP08-103',1],['hBP10-100',2]]) {
    const penalty = profile(number).effects.flatMap(e => e.actions).find(a => a.kind === 'lifeLoss');
    assert.equal(penalty.amount, amount);
  }
});

test('direct deck deployment records the zone, target and quantity', () => {
  const pc = profile('hBP01-104');
  assert.deepEqual(pc.categories.sort(), ['deploy','search']);
  const action = pc.effects[0].actions.find(a=>a.kind==='deploy');
  assert.deepEqual([action.from,action.to,action.target,action.count],['deck','stage','Debutホロメン',1]);
  assert.ok(profile('hSD01-018').categories.includes('look'));
  assert.ok(profile('hSD01-018').categories.includes('search'));
  assert.ok(!profile('hSD01-018').categories.includes('draw'));
});

test('gift and arts keep their own condition, cost and result', () => {
  const {effects} = profile('hBP09-062');
  const gift = effects.find(e=>e.source==='gift');
  const art = effects.find(e=>e.source==='art');
  assert.deepEqual(gift.actions.map(a=>a.kind),['specialDamage']);
  assert.equal(gift.actions[0].amount,50);
  assert.match(gift.condition,/5人以上/);
  assert.match(art.cost,/青エール5枚/);
  assert.deepEqual(art.actions.map(a=>a.kind),['boost']);
  assert.equal(art.actions[0].amount,20);
  assert.equal(art.cheerCost,5);
});

test('oshi costs, triggers, and actions stay distinct', () => {
  const {effects} = profile('hBP06-006');
  assert.deepEqual(effects.map(e=>[e.source,e.powerCost]),[['oshi',1],['sp-oshi',2]]);
  assert.deepEqual(effects[0].actions.map(a=>a.kind),['specialDamage']);
  assert.deepEqual(effects[1].actions.map(a=>a.kind),['cheerGain']);
  assert.equal(profile('hBP09-098').effects[0].actions.find(a=>a.kind==='draw').count,4);
  assert.ok(profile('hBP01-108').categories.includes('switch'));
  assert.ok(profile('hBP07-100').categories.includes('recover'));
  assert.ok(profile('hBP07-100').categories.includes('cheerGain'));
});

test('QA, names, basic cheer reminders, and trigger-only text do not add effects', () => {
  assert.deepEqual(profile('hY01-002').categories,[]);
  assert.deepEqual(analyzeCardEffects({translations:{ja:{name:'デッキを2枚引く',qa_items:[{answer:'HP50回復'}],
    keyword:{effect:'特殊ダメージを与えた時に使える:自分のデッキを2枚引く。'}}}}).categories,['draw']);
  assert.ok(!profile('hBP09-106').categories.includes('heal'));
  assert.ok(profile('hBP09-106').categories.includes('hp'));
  assert.ok(profile('hBP09-100').categories.includes('heal'));
});

test('previews and official printings use the same vocabulary', () => {
  const botan = analyzeCardEffects(previews[0]);
  assert.ok(botan.categories.includes('draw'));
  assert.ok(botan.categories.includes('boost'));
  for (const card of [...cards,...previews]) {
    const {categories,effects} = analyzeCardEffects(card);
    assert.deepEqual(categories,[...new Set(effects.flatMap(e=>e.actions.map(a=>a.kind)))]);
    for (const id of categories) assert.ok(effectLabels[id],id);
  }
});

test('draw followed by discard, trigger references and opponent draws use the correct side', () => {
  assert.ok(profile('hBP07-065').categories.includes('draw'));
  assert.ok(!profile('hBP09-042').categories.includes('remove'));
  assert.ok(!profile('hBP10-001').categories.includes('copy'));
  assert.ok(profile('hBP07-048').categories.includes('copy'));
  assert.ok(profile('hBP07-094').categories.includes('disrupt'));
  const opponent = analyzeCardEffects({translations:{ja:{abilityText:'相手は、自身のデッキを1枚引く。'}}});
  assert.ok(!opponent.categories.includes('draw'));
});

test('costs and later conditions do not leak into unrelated results', () => {
  const paid = profile('hBP01-060').effects.find(e => e.cost);
  assert.match(paid.cost,/手札1枚/);
  assert.deepEqual(paid.actions.map(a => a.kind), ['draw']);
  assert.ok(profile('hBP07-065').categories.includes('discard'));
  assert.ok(profile('hBP01-081').categories.includes('target'));
  const watermelon = profile('hBP09-098').effects[0];
  assert.equal(watermelon.condition, undefined);
  assert.equal(watermelon.actions.find(a => a.kind === 'draw').condition, undefined);
  assert.match(watermelon.actions.find(a => a.kind === 'handReset').condition,/LIMITED/);
});

test('every printed ability with rules text can be inspected, including exceptions', () => {
  for (const card of cards) {
    for (const effect of analyzeCardEffects(card).effects) {
      assert.ok(effect.actions.length,card.cardNumber+' '+effect.text);
    }
  }
});

test('a physical card counts once per category even across two arts', async () => {
  const { deckEffectCounts } = await import('../card-effects.mjs');
  const card = { translations:{ja:{arts:[{effect:'自分のデッキを1枚引く。'},{effect:'自分のデッキを2枚引く。'}]}} };
  const counts = deckEffectCounts({a:3,b:4,missing:1},new Map([['a',card],['b',byNumber.get('hBP01-104')]]));
  assert.deepEqual(counts,{ draw:3, search:4, deploy:4 });
});
