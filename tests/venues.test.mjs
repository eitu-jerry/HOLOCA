import test from 'node:test';
import assert from 'node:assert/strict';
import { VenueFavorites } from '../venue-favorites.mjs';

test('guest favorites survive account use and only copy on request', async () => {
  const api = { session: null };
  const storage = { getItem() { return this.value }, setItem(key, value) { this.value = value } };
  const favorites = new VenueFavorites(api, storage);
  await favorites.set(' 서울점 ', true);
  assert.deepEqual(new VenueFavorites(api, storage).names, ['서울점']);
  api.session = {};
  const calls = [];
  api.call = async (...args) => {
    calls.push(args);
    return { venues: args[2]?.venues ?? [] };
  };
  await favorites.refresh();
  assert.deepEqual(favorites.names, []);
  assert.equal(calls.length, 1);
  await favorites.addGuest();
  assert.deepEqual(favorites.names, ['서울점']);
  await favorites.set('서울점', false);
  assert.deepEqual(favorites.names, []);
  api.session = null;
  await favorites.refresh();
  assert.deepEqual(favorites.names, ['서울점']);
});

test('a late account response cannot replace guest favorites after logout', async () => {
  let finish;
  const api = { session: {}, call: () => new Promise(resolve => { finish = resolve; }) };
  const favorites = new VenueFavorites(api, { getItem: () => '["기기 매장"]' });
  const pending = favorites.refresh();
  api.session = null;
  await favorites.refresh();
  finish({ venues: ['이전 계정 매장'] });
  await pending;
  assert.deepEqual(favorites.names, ['기기 매장']);
});
