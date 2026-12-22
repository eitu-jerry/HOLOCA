import assert from 'node:assert/strict';
import test from 'node:test';
import { Selections } from '../selections.mjs';

test('guest selections persist and merge only on explicit copy', async () => {
  const storage = { getItem() { return this.value }, setItem(k,v) { this.value = v } };
  const api = { session: null, call: async (path, method, body) => ({ items: body?.items ?? [] }) };
  const store = new Selections(api, storage);
  await store.refresh();
  await store.toggle('card:A');
  await store.toggle('oshi:そら');
  await store.toggle('card:A');
  api.session = {};
  await store.refresh();
  assert.deepEqual(store.items, []);
  await store.copy();
  assert.deepEqual(store.items, ['oshi:そら']);
  api.session = null;
  await store.refresh();
  assert.deepEqual(store.items, ['oshi:そら']);
});

test('late selections cannot cross a session boundary', async () => {
  let finish;
  const api = { session: {}, call: () => new Promise(resolve => { finish = resolve }) };
  const store = new Selections(api, { getItem: () => '[]' });
  const pending = store.refresh();
  api.session = null;
  await store.refresh();
  finish({ items: ['deck:A'] });
  await pending;
  assert.deepEqual(store.items, []);
});

test('each selected member gets a card before the next round, preserving order per member', async () => {
  const { memberPicks } = await import('../selections.mjs');
  const cards = ['a1', 'a2', 'a3', 'b1', 'b2'];
  assert.deepEqual(memberPicks(cards, ['a','b','c'], card => card[0], 4), ['a1','b1','a2','b2']);
});
