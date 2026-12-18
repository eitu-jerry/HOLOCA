import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { deckCardCount, deckCardListHref, deckListParams, recentDeckAdoption, tournamentInfo } from '../deck-view.mjs';

test('tournament format and stage are independent, ignoring player names, titles and blocks', () => {
  const { decks } = JSON.parse(readFileSync(new URL('../data/tournament-decks.json', import.meta.url)));
  const byCode = code => decks.find(deck => deck.code === code);
  for (const [code, format, stage] of [
    ['7BB9X','trio','qualifier'], ['6LYS1','individual','qualifier'], ['6RLEH','trio','main'],
    ['6882Y','individual','unknown'], ['1J9DM','unknown','qualifier'], ['Y6J9','trio','unknown'],
    ['ZUA9A','individual','swiss'], ['DUKHN','individual','area'],
  ]) {
    const info = tournamentInfo(byCode(code));
    assert.deepEqual([info.format,info.stage],[format,stage],code);
  }
  const cases = [
    ['ショップ大会','1st A Block (Trio Final)','unknown','unknown'],
    ['Trio Battle','Preliminary A 1st','trio','qualifier'],
    ['店舗予選 [決勝ラウンド]','1st','unknown','main'],
    ['本戦 個人戦','Qualifier 2nd','individual','qualifier'],
    ['Individual Finals','3rd','individual','main'],
  ];
  for (const [event,placement,format,stage] of cases) {
    const info = tournamentInfo({event,placement,title:'個人戦 トリオ 予選'});
    assert.deepEqual([info.format,info.stage],[format,stage]);
  }
});

test('card detail links to deck results by card number across printings', () => {
  const href = deckCardListHref('hBP01-104');
  assert.equal(href, './decks.html?card=hBP01-104');
});

test('deck counts match the complete number across all deck groups', () => {
  const deck = {
    oshi_cards: { 'hBP01-001': 1 },
    main_deck: { 'hBP01-104': 4 },
    cheer_deck: { 'hY01-001': 20 },
  };
  assert.equal(deckCardCount(deck, 'hbp01-104'), 4);
  assert.equal(deckCardCount(deck, 'hBP01-1040'), 0);
  assert.equal(deckCardCount(deck, 'hBP01-10'), 0);
  assert.equal(deckCardCount(deck, 'hBP01-001'), 1);
  assert.equal(deckCardCount(deck, 'hY01-001'), 20);
});

test('deck detail preserves card, search, rank, and page on return', () => {
  const params = new URLSearchParams('card=hBP01-104&q=AZKi&rank=top4&page=2&code=ABCD&format=trio&stage=qualifier');
  assert.deepEqual(Object.fromEntries(deckListParams(params)), {
    card: 'hBP01-104', q: 'AZKi', rank: 'top4', page: '2', format:'trio', stage:'qualifier',
  });
});

test('card lookup matches the published tournament deck data', () => {
  const { decks } = JSON.parse(readFileSync(new URL('../data/tournament-decks.json', import.meta.url)));
  const deck = decks[0];
  for (const group of [deck.oshi_cards, deck.main_deck, deck.cheer_deck]) {
    const [number, count] = Object.entries(group)[0];
    assert.equal(deckCardCount(deck, number), count);
  }
});

test('recent adoption uses dated top-four results and exact card numbers', () => {
  const entry = (code, rank, event_date, main_deck) => ({ code, rank, event_date, main_deck, oshi_cards: {}, cheer_deck: {} });
  const decks = [
    entry('OLD', 1, '2026-11-01', { 'hBP01-104': 1 }),
    entry('NEW3', 3, '2026-12-01', { 'hBP01-104': 4 }),
    entry('NEW1', 1, '2026-12-01', { 'hBP01-104': 2 }),
    entry('LOW', 5, '2026-12-02', { 'hBP01-104': 3 }),
    entry('PREFIX', 1, '2026-12-02', { 'hBP01-1040': 4 }),
    entry('UNDATED', 1, '', { 'hBP01-104': 4 }),
  ];
  assert.deepEqual(recentDeckAdoption(decks, 'hBP01-104').map(({ deck, quantity }) => [deck.code, quantity]),
    [['NEW1', 2], ['NEW3', 4], ['OLD', 1]]);
  assert.deepEqual(recentDeckAdoption(decks, 'hBP01-10'), []);
});
