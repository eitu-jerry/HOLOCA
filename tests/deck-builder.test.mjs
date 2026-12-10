import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hasUnlimitedCopies } from '../deck-builder-catalog.mjs';
import { analyzeMainDeck, cardGroup, changeQuantity, createDeck, deckIssues, deckText, orderedDeckNumbers, parseDeckText } from '../deck-builder-model.mjs';

const data = JSON.parse(readFileSync(new URL('../data/tournament-decks.json', import.meta.url)));
const deck = (source) => createDeck('test', source);

test('restores a copied deck with its name, sections and quantities', () => {
  const original = deck(data.decks[0]);
  original.name = '[연습] 다른 기기의 덱';
  const notes = new Map([[Object.keys(original.main_deck)[0], new Set(['선공개 · 12/18 발매'])]]);
  const text = deckText(original, notes).replaceAll('\n', '\r\n');
  const imported = parseDeckText('new-id', `\r\n${text}\r\n`);
  const { oshi_cards, main_deck, cheer_deck, name } = original;
  assert.deepEqual(imported, { id: 'new-id', name, oshi_cards, main_deck, cheer_deck });
  assert.deepEqual(parseDeckText('test', deckText(deck())), deck());
});

test('rejects malformed, truncated or oversized lists without importing a partial deck', () => {
  const text = '내 덱\n[오시 홀로멤 1장]\nhSD01-001 ×1\n[메인 덱 2장]\nhSD01-002 ×2\n[엘 덱 0장]';
  for (const input of ['', 'ZUA9A', text.replace('[엘 덱 0장]', ''),
    text.replace('×2', '×1'), text.replace('hSD01-002', '__proto__'),
    text.replace('×2', '×0'), text.replace('×2', '×2\nhSD01-002 ×2'),
    text.replace('덱 2장', '덱 99999장').replace('×2', '×99999')]) {
    assert.equal(parseDeckText('test', input), null);
  }
});

test('routes oshi, cheer, Holomem and support cards to their groups', () => {
  assert.equal(cardGroup('oshiCharacter'), 'oshi_cards');
  assert.equal(cardGroup('supportCheer'), 'cheer_deck');
  assert.equal(cardGroup('buzzCharacter'), 'main_deck');
  assert.equal(cardGroup('supportTool'), 'main_deck');
  assert.equal(cardGroup('unknown'), undefined);
});

test('allows incomplete drafts and reports card-number limits per group', () => {
  const draft = deck();
  for (let i = 0; i < 5; i++) changeQuantity(draft, 'main_deck', 'hBP09-022', 1);
  changeQuantity(draft, 'cheer_deck', 'hY01-001', 20);
  assert.equal(draft.main_deck['hBP09-022'], 5);
  const checks = deckIssues(draft, new Map());
  assert.deepEqual(checks.groups.main_deck, ['45장 부족']);
  assert.deepEqual(checks.groups.cheer_deck, []);
  assert.match(checks.cards.main_deck.get('hBP09-022'), /4장/);
  changeQuantity(draft, 'main_deck', 'hBP09-022', -5);
  assert.equal(Object.keys(draft.main_deck).length, 0);
});

test('copies actual tournament lists and keeps the source intact', () => {
  const source = data.decks.find(({ code }) => code === 'Z5XFA');
  const copy = deck(source);
  assert.equal(copy.sourceCode, source.code);
  const checks = deckIssues(copy, new Map([['hBP07-001', 'oshi_cards']]));
  assert.equal(checks.complete, true);
  changeQuantity(copy, 'main_deck', 'hBP07-008', -1);
  assert.equal(source.main_deck['hBP07-008'], 3);
  assert.equal(deckIssues(copy, new Map()).complete, false);
  assert.match(deckText(copy), /hBP07-008 ×2/);
});

test('detects excess cards and known cards in the wrong section', () => {
  const draft = deck();
  changeQuantity(draft, 'oshi_cards', 'hY01-001', 2);
  const checks = deckIssues(draft, new Map([['hY01-001', 'cheer_deck']]));
  assert.deepEqual(checks.groups.oshi_cards, ['1장 초과']);
  assert.match(checks.cards.oshi_cards.get('hY01-001'), /구역/);
});

test('Extra Debut allows more than four copies while counting toward the 50-card main deck', () => {
  const draft = deck();
  changeQuantity(draft, 'main_deck', 'hBP01-028', 50);
  const extras = new Set(['hBP01-028']);
  const groups = new Map([['hBP01-028', 'main_deck']]);
  const checks = deckIssues(draft, groups, extras);
  assert.deepEqual(checks.groups.main_deck, []);
  assert.equal(checks.cards.main_deck.has('hBP01-028'), false);
  changeQuantity(draft, 'main_deck', 'hBP01-028', 1);
  changeQuantity(draft, 'main_deck', 'hBP09-022', 5);
  const overflow = deckIssues(draft, groups, extras);
  assert.deepEqual(overflow.groups.main_deck, ['6장 초과']);
  assert.equal(overflow.cards.main_deck.has('hBP01-028'), false);
  assert.match(overflow.cards.main_deck.get('hBP09-022'), /4장/);
});

test('detects the Extra from the card text and supports known cards in the local snapshot', () => {
  const text = 'このホロメンはデッキに何枚でも入れられる';
  const makeCard = (cardTypeCode, ja, cardNumber = 'test') => ({
    cardNumber, cardTypeCode, translations: { ja },
  });
  assert.equal(hasUnlimitedCopies(makeCard('character', { extra: text })), true);
  assert.equal(hasUnlimitedCopies(makeCard('character', { originalSections: [['エクストラ', text]] })), true);
  assert.equal(hasUnlimitedCopies(makeCard('supportItem', { abilityText: `「${text}」を持つDebutホロメン` })), false);
  assert.equal(hasUnlimitedCopies(makeCard(undefined, {}, 'hBP01-028')), true);
});

test('matches the tournament OUR printing across image hosts', async () => {
  const { findPrinting } = await import('../card-printing.mjs');
  const images = JSON.parse(readFileSync(new URL('../data/deck-card-images.json', import.meta.url)));
  const cards = JSON.parse(readFileSync(new URL('../data/official-cards.json', import.meta.url)));
  const number = 'hBP09-001';
  const variants = cards.filter((card) => card.cardNumber === number);
  assert.equal(findPrinting(variants, images[number]).rarityCode, 'OUR');
});

test('saves each printing while keeping legacy quantities and card-number limits', async () => {
  const { deckPrintings } = await import('../deck-builder-model.mjs');
  const draft = deck();
  const number = 'hBP09-022';
  const group = 'main_deck';
  changeQuantity(draft, group, number, 1);
  changeQuantity(draft, group, number, 2, 'regular.png');
  changeQuantity(draft, group, number, 2, 'parallel.png');
  const saved = JSON.parse(JSON.stringify(draft));
  assert.deepEqual(deckPrintings(saved, group, number), [[null, 1], ['regular.png', 2], ['parallel.png', 2]]);
  assert.match(deckIssues(saved, new Map()).cards[group].get(number), /4장/);
  changeQuantity(saved, group, number, -1, 'missing.png');
  assert.equal(saved[group][number], 5);
  changeQuantity(saved, group, number, -2, 'parallel.png');
  assert.deepEqual(deckPrintings(saved, group, number), [[null, 1], ['regular.png', 2]]);
  assert.match(deckText(saved), /hBP09-022 ×3/);
});

test('copies the printing shown in the source tournament deck', async () => {
  const { deckPrintings } = await import('../deck-builder-model.mjs');
  const images = JSON.parse(readFileSync(new URL('../data/deck-card-images.json', import.meta.url)));
  const source = data.decks.find(({ code }) => code === 'ZUA9A');
  const draft = createDeck('copy', source, images);
  assert.deepEqual(deckPrintings(draft, 'oshi_cards', 'hBP09-001'), [['hBP09-001_OUR.png', 1]]);
  assert.deepEqual(draft.oshi_cards, source.oshi_cards);
});

test('includes missing official printings in the deck catalog', async (t) => {
  const { loadBuilderCardData } = await import('../deck-builder-catalog.mjs');
  const cards = JSON.parse(readFileSync(new URL('../data/official-cards.json', import.meta.url)));
  const variants = cards.filter((card) => card.cardNumber === 'hBP09-001');
  const base = variants.find((card) => card.rarityCode === 'OSR');
  t.mock.method(globalThis, 'fetch', async (path) => ({
    ok: true,
    json: async () => path.startsWith('https:') ? [base]
      : path.endsWith('official-cards.json') ? variants : {},
  }));
  const { incoming } = await loadBuilderCardData();
  assert.equal(incoming.filter((card) => card.rarityCode === 'OSR').length, 1);
  assert.equal(incoming.filter((card) => card.rarityCode === 'OUR').length, 1);
});

test('library supplements an official promo even when the wiki has its normal printing', async (t) => {
  const { loadLibraryCardData } = await import('../card-data.mjs');
  const official = JSON.parse(readFileSync(new URL('../data/official-cards.json', import.meta.url)));
  const promo = official.find((card) => card.id === '2715');
  assert.equal(promo?.cardNumber, 'hBP08-079');
  assert.deepEqual(promo.cardSets, ['PRカード']);
  const base = {
    ...promo, id: '2282', rarityCode: 'C', imageUrl: promo.imageUrl.replace('/hPR/', '/hBP08/').replace('_P.png', '_C.png'),
  };
  t.mock.method(globalThis, 'fetch', async (path) => ({
    ok: true,
    json: async () => path.startsWith('https:') ? [base]
      : path.endsWith('official-cards.json') ? [base, promo] : path.endsWith('card-previews.json') ? [] : {},
  }));
  const { incoming } = await loadLibraryCardData();
  assert.deepEqual(incoming.map((card) => card.rarityCode), ['C', 'P']);
  assert.match(incoming[1].image, /hBP08-079_P\.png$/);
});

test('library and builder preserve distinct official reprints with the same image filename', async (t) => {
  const { loadLibraryCardData } = await import('../card-data.mjs');
  const { prepareCards } = await import('../deck-builder-catalog.mjs');
  const { builderPrintingKey } = await import('../card-previews.mjs');
  const official = JSON.parse(readFileSync(new URL('../data/official-cards.json', import.meta.url)));
  const reprint = official.find((card) => card.id === '3007');
  assert.ok(reprint);
  const base = { ...reprint, id: '1656', printingVariantKey: undefined, imageUrl: reprint.imageUrl.replace('/hCO03/', '/hBP06/') };
  t.mock.method(globalThis, 'fetch', async (path) => ({
    ok: true, json: async () => path.startsWith('https:') ? [base]
      : path.endsWith('official-cards.json') ? [reprint] : path.endsWith('card-previews.json') ? [] : {},
  }));
  const { incoming } = await loadLibraryCardData();
  assert.equal(incoming.length, 2);
  const cards = prepareCards([], incoming);
  assert.equal(builderPrintingKey(cards[0]), 'hBP06-059_SR.png');
  assert.notEqual(builderPrintingKey(cards[0]), builderPrintingKey(cards[1]));
});

test('analyzes main deck copies by type and Bloom stage, including unidentified cards', () => {
  const draft = deck();
  draft.oshi_cards = { oshi: 1 };
  draft.cheer_deck = { cheer: 20 };
  draft.main_deck = { debut: 8, buzz: 3, support: 4, unknown: 2, unstaged: 1 };
  const cards = new Map([
    ['debut', { cardTypeCode: 'character', bloomLevelCode: 'debut' }],
    ['buzz', { cardTypeCode: 'buzzCharacter', bloomLevelCode: 'first' }],
    ['support', { cardTypeCode: 'supportTool' }],
    ['unstaged', { cardTypeCode: 'character' }],
  ]);
  assert.deepEqual(analyzeMainDeck(draft, cards), {
    total: 18, holomem: 12, support: 4, unknown: 2,
    bloom: { debut: 8, first: 3, second: 0, spot: 0, unknown: 1 },
  });
  assert.equal(analyzeMainDeck(deck(), cards).total, 0);
});

test('orders Holomem by Bloom stage and support with LIMITED last, then by card number', () => {
  const draft = deck();
  const cards = new Map([
    ['h-1', { cardTypeCode: 'supportEventLimited' }],
    ['h-2', { cardTypeCode: 'character', bloomLevelCode: 'second' }],
    ['h-3', { cardTypeCode: 'character', bloomLevelCode: 'spot' }],
    ['h-4', { cardTypeCode: 'supportTool' }],
    ['h-5', { cardTypeCode: 'buzzCharacter', bloomLevelCode: 'first' }],
    ['h-10', { cardTypeCode: 'character', bloomLevelCode: 'debut' }],
    ['h-8', { cardTypeCode: 'character', bloomLevelCode: 'debut' }],
    ['h-11', { cardTypeCode: 'character' }],
    ['h-12', { cardTypeCode: 'supportStaffLimited' }],
  ]);
  draft.main_deck = Object.fromEntries([...cards.keys(), 'h-0'].map((number) => [number, 1]));
  assert.deepEqual(orderedDeckNumbers(draft, 'main_deck', cards, 'bloom'), [
    'h-8', 'h-10', 'h-5', 'h-2', 'h-3', 'h-11', 'h-4', 'h-1', 'h-12', 'h-0',
  ]);
  assert.deepEqual(orderedDeckNumbers(draft, 'oshi_cards', cards), []);
});

test('defaults to Bloom stage then Holomem name and keeps the individual sort options', () => {
  const draft = deck();
  const cards = new Map([
    ['h-1', { cardTypeCode: 'supportEventLimited' }],
    ['h-2', { cardTypeCode: 'character', bloomLevelCode: 'first', translations: { ja: { name: '熱千めら' } } }],
    ['h-7', { cardTypeCode: 'character', bloomLevelCode: 'debut', translations: { ja: { name: 'シオリ・ノヴェラ' } } }],
    ['h-4', { cardTypeCode: 'character', bloomLevelCode: 'second', translations: { ja: { name: 'シオリ・ノヴェラ' } } }],
    ['h-5', { cardTypeCode: 'character', bloomLevelCode: 'debut', translations: { ja: { name: '熱千めら' } } }],
    ['h-6', { cardTypeCode: 'supportTool' }],
  ]);
  draft.main_deck = Object.fromEntries([...cards.keys(), 'h-0'].map((number) => [number, 1]));
  assert.deepEqual(orderedDeckNumbers(draft, 'main_deck', cards), [
    'h-7', 'h-5', 'h-2', 'h-4', 'h-6', 'h-1', 'h-0',
  ]);
  assert.deepEqual(orderedDeckNumbers(draft, 'main_deck', cards, 'bloom'), [
    'h-5', 'h-7', 'h-2', 'h-4', 'h-6', 'h-1', 'h-0',
  ]);
  assert.deepEqual(orderedDeckNumbers(draft, 'main_deck', cards, 'holomem'), [
    'h-7', 'h-4', 'h-5', 'h-2', 'h-6', 'h-1', 'h-0',
  ]);
});
