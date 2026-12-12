import test from 'node:test';
import assert from 'node:assert/strict';
import { lookup, review } from '../translation-lookup.mjs';

test('exact keys win, ambiguous whitespace and changed quantities stay unresolved', () => {
  const dict = { '技 A': '가', '技\nA': '나', '1枚 引く': '한 장' };
  assert.equal(lookup(dict, '技 A').status, 'exact');
  assert.equal(lookup(dict, '技A').status, 'collision');
  assert.equal(lookup(dict, '1枚\n引く').key, '1枚 引く');
  assert.equal(lookup(dict, '2枚引く').status, 'missing');
  assert.equal(lookup(dict, 'FLOW GLOW').status, 'literal');
});

test('audit includes QA and counts a translated composite once', () => {
  const card = { id: '9', cardNumber: 'x', translations: { ja: {
    name: '名', arts: [{ name: '技', effect: '引く', printed: '［白］技　10\n引く' }],
    qa_items: [{ title: 'Q1', question: '質問', answer: '回答' }],
  } } };
  const rows = review(card, { '［白］技　10\n引く': '기술' });
  assert.deepEqual(rows.map(r => r.field), ['name', 'arts.0.printed', 'qa_items.0.question', 'qa_items.0.answer']);
  assert.equal(rows[1].status, 'exact');
});

test('resolve full paths, refuse ambiguous basenames, preserve explicit legacy keys', async () => {
  const { findPrinting } = await import('../card-printing.mjs');
  const cards = ['a', 'b'].map(set => ({ imageUrl: 'https://example.org/' + set + '/same.png' }));
  assert.equal(findPrinting(cards, 'same.png'), undefined);
  assert.equal(findPrinting(cards, cards[1].imageUrl), cards[1]);
});

test('quantity and verified identity are independent', async () => {
  const { deckIssues } = await import('../deck-builder-model.mjs');
  const result = deckIssues({ oshi_cards: { a: 1 }, main_deck: { b: 50 }, cheer_deck: { c: 20 } }, new Map(), new Set(['b']));
  assert.equal(result.complete, true);
  assert.equal(result.verified, false);
  assert.deepEqual(result.unconfirmed, ['a', 'b', 'c']);
});

test('a translated section lost during parsing blocks approval', async () => {
  const { lostTranslations } = await import('../scripts/official-compat.mjs');
  const before = { translations: { ja: { originalSections: [['能力', '1枚引く']] } } };
  const after = { translations: { ja: { abilityText: '2枚引く' } } };
  assert.deepEqual(lostTranslations(before, after, { '1枚引く': '한 장' }), ['1枚引く']);
  after.translations.ja.abilityText = '1枚\n引く';
  assert.deepEqual(lostTranslations(before, after, { '1枚引く': '한 장' }), []);
});

test('equivalent CRLF versions with identical translations resolve to LF', () => {
  const dict = { '技\n名': '기\n술', '技\r\n名': '기\r\n술' };
  assert.equal(lookup(dict, '技 \n名').key, '技\n名');
});

test('all published printings survive builder preparation including colorless cards', async () => {
  const { prepareCards } = await import('../deck-builder-catalog.mjs');
  const { readFileSync } = await import('node:fs');
  const cards = JSON.parse(readFileSync(new URL('../data/official-cards.json', import.meta.url)));
  const prepared = prepareCards([], cards);
  assert.equal(prepared.length, cards.length);
  assert.deepEqual(prepared.find(c => c.id === '14').colorCodes, ['colorless']);
});

test('each tournament image is a verified official printing of that number', async () => {
  const { readFileSync } = await import('node:fs');
  const read = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
  const images = new Map(read('official-cards').map(c => [c.imageUrl, c.cardNumber]));
  for (const [n, url] of Object.entries(read('deck-card-images'))) assert.equal(images.get(url), n);
});

test('ambiguous preview filename is not assigned to the first matching product', async () => {
  const { mergeCardPreviews } = await import('../card-previews.mjs');
  const cards = ['hBP01', 'hCO01'].map(set => ({ cardNumber: 'hBP01-001', imageUrl: 'https://hololive-official-cardgame.com/wp-content/images/cardlist/' + set + '/same.png' }));
  const preview = { cardNumber: 'hBP01-001', preview: { id: 'preview:x', officialImageKey: 'same.png' } };
  assert.equal(mergeCardPreviews(cards, [preview]).length, 3);
});
