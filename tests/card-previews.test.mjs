import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareCards } from '../deck-builder-catalog.mjs';
import { changeQuantity, createDeck, deckPrintings, deckText } from '../deck-builder-model.mjs';
import { builderPrintingKey, previewLabel, previewDeckIssues } from '../card-previews.mjs';

const cardNumber = 'hBP10-098';
const card = { cardNumber, cardTypeCode: 'supportEventLimited', translations: { ja: { name: "Ririka's Kitchen" } } };
const preview = {
  ...card, imageUrl: 'https://example.test/reveal.jpg',
  preview: { id: 'preview:hBP10-098:C', officialImageKey: 'official.png', releaseDate: '2026-12-18' },
};
const official = { ...card, image: 'https://example.test/official.png' };

test('keeps a saved preview printing key when the exact official image appears', () => {
  const deck = createDeck('test');
  const [revealed] = prepareCards([], [], [preview]);
  changeQuantity(deck, revealed.group, cardNumber, 2, builderPrintingKey(revealed));
  const [released] = prepareCards([], [official], [preview]);
  assert.equal(released.image, official.image);
  assert.deepEqual(deckPrintings(JSON.parse(JSON.stringify(deck)), 'main_deck', cardNumber), [[builderPrintingKey(released), 2]]);
  assert.equal(previewLabel(released, '2026-12-17'), '선공개 · 12/18 발매');
  assert.equal(previewLabel(released, '2026-12-18'), '');
});

test('retains a separate preview when a different printing of the same number exists', () => {
  const [existing, revealed] = prepareCards([], [{ ...official, image: 'https://example.test/other.png' }], [preview]);
  assert.ok(existing && revealed);
  assert.notEqual(builderPrintingKey(existing), builderPrintingKey(revealed));
  assert.equal(previewLabel(revealed, '2026-12-18'), '발매 · 공식 목록 대조 대기');
});

test('flags a preview printing in export even when the same number has an available printing', () => {
  const deck = createDeck('test');
  changeQuantity(deck, 'main_deck', cardNumber, 1, preview.preview.id);
  const issues = previewDeckIssues(deck, (_, printing) => printing ? preview : official, '2026-12-17');
  assert.deepEqual([...issues.get(cardNumber)], ['선공개 · 12/18 발매']);
  assert.match(deckText(deck, issues), /선공개 카드 포함 · 연습용/);
  assert.match(deckText(deck, issues), /hBP10-098 ×1 \(선공개 · 12\/18 발매\)/);
});

test('links a numbered set printing only when its official image confirms the same set and filename stem', () => {
  const proxy = {
    ...preview, rarityCode: 'C', imageUrl: 'https://hocg-preview.com/proxy-cards/hBP10/hBP10-098_C.jpg',
    preview: { ...preview.preview, officialImageKey: undefined },
  };
  const released = {
    ...official, rarityCode: 'C',
    image: 'https://hololive-official-cardgame.com/wp-content/images/cardlist/hBP10/hBP10-098_C.png',
  };
  assert.equal(prepareCards([], [released], [proxy]).length, 1);
  const reprint = { ...released, image: released.image.replace('/hBP10/', '/hBP11/') };
  assert.equal(prepareCards([], [reprint], [proxy]).length, 2);
});

test('keeps the warning for a saved preview whose data is temporarily unavailable', () => {
  const deck = createDeck('test');
  changeQuantity(deck, 'main_deck', cardNumber, 1, preview.preview.id);
  const issues = previewDeckIssues(deck, () => undefined);
  assert.deepEqual([...issues.get(cardNumber)], ['선공개 인쇄판 확인 필요']);
});

test('loads the Glory Echo fixture through the deck catalog with stable, distinct printing keys', async () => {
  const { readFile } = await import('node:fs/promises');
  const entries = JSON.parse(await readFile(new URL('../data/card-previews.json', import.meta.url), 'utf8'));
  const cards = prepareCards([], [], entries);
  assert.equal(cards.length, entries.length);
  assert.equal(new Set(cards.map(builderPrintingKey)).size, cards.length);
  for (const card of cards) {
    assert.equal(card.preview.releaseDate, '2026-12-18');
    assert.ok(card.translations.ja.originalSections.length && card.preview.sourceUrl);
    assert.equal(previewLabel(card, '2026-12-17'), '선공개 · 12/18 발매');
  }
  assert.ok(cards.find((card) => card.cardNumber === 'hBP10-072').unlimitedCopies);
});

test('prepares library previews with display fields without treating them as official card IDs', async () => {
  const { mergeLibraryPreviews } = await import('../card-data.mjs');
  const [entry] = mergeLibraryPreviews([], [preview], { "Ririka's Kitchen": '리리카의 키친' });
  assert.equal(entry.name, '리리카의 키친');
  assert.equal(entry.image, preview.imageUrl);
  assert.equal(entry.id, undefined);
  assert.equal(entry.preview.id, preview.preview.id);
  const [officialEntry] = mergeLibraryPreviews([{ ...official, id: '123', name: card.translations.ja.name }], [preview], {});
  assert.equal(officialEntry.id, '123');
  assert.equal(officialEntry.officialPrinting, true);
});

test('shows Korean preview names in both catalogs and Korean effects with Japanese available', async () => {
  const { readFile } = await import('node:fs/promises');
  const { cardSections } = await import('../card-dialog.mjs');
  const { mergeLibraryPreviews } = await import('../card-data.mjs');
  const previews = JSON.parse(await readFile(new URL('../data/card-previews.json', import.meta.url), 'utf8'));
  const dictionary = JSON.parse(await readFile(new URL('../data/local-ko-translations.json', import.meta.url), 'utf8'));
  const entry = previews.find((card) => card.cardNumber === 'hBP10-098');
  assert.equal(prepareCards([], [], [entry], dictionary)[0].name, '리리카의 키친');
  assert.equal(mergeLibraryPreviews([], [entry], dictionary)[0].name, '리리카의 키친');
  for (const card of previews) {
    const ja = card.translations.ja;
    assert.ok(dictionary[ja.name], card.cardNumber);
    for (const [, text] of ja.originalSections) assert.ok(dictionary[text], card.cardNumber);
  }
  const effects = (original) => cardSections(entry, dictionary, { original })
    .flatMap(([, lines]) => lines.filter(Boolean).map((line) => line.text ?? line)).join('\n');
  assert.match(effects(false), /초기 라이프보다 7 이상 줄었어야/);
  assert.match(effects(true), /初期ライフから7以上/);
});
