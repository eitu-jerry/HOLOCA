import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeck, changeQuantity } from '../deck-builder-model.mjs';
import { DeckStorage, sameDeck } from '../deck-storage.mjs';
import { SyncApi } from '../sync-api.mjs';

class Memory extends Map {
  get length() {
    return this.size;
  }
  key(i) {
    return [...this.keys()][i];
  }
  getItem(k) {
    return this.get(k) ?? null;
  }
  setItem(k, v) {
    this.set(k, v);
  }
  removeItem(k) {
    this.delete(k);
  }
}
const guestKey = 'holoca.builder.deck.v1.';
const draft = () => createDeck(crypto.randomUUID());

test('legacy guest decks load without writes, edits stay in memory until saved', async () => {
  const a = draft();
  const memory = new Memory([
    [guestKey + a.id, JSON.stringify(a)],
    [guestKey + 'bad', '{'],
  ]);
  const store = new DeckStorage({}, memory);
  const [row] = store.cached();
  const changed = structuredClone(row.deck);
  changeQuantity(changed, 'main_deck', 'hBP01-001', 1, 'special.png');
  assert.equal(sameDeck(changed, row.deck), false);
  assert.deepEqual(store.cached()[0].deck, a);
  changeQuantity(changed, 'main_deck', 'hBP01-001', -1, 'special.png');
  assert.ok(sameDeck(changed, row.deck));
  assert.equal(memory.size, 2);
  changed.name = '수정';
  const saved = await store.save(changed, row);
  assert.deepEqual(store.cached()[0].deck, changed);
  await assert.rejects(store.save(a, row), e => e.status === 409 && e.current.deck.name === '수정');
  await assert.rejects(store.remove(row), e => e.status === 409);
  await store.remove(saved);
  assert.deepEqual(store.cached(), []);
});

test('server failures never save drafts, conflicts retain the old version, caches are isolated', async () => {
  const memory = new Memory();
  const a = draft();
  const guest = new DeckStorage({}, memory);
  await guest.save(a);
  const api = {
    session: { userId: 'one' },
    list: async () => ({ decks: [] }),
    put: async (deck, version) => ({ deck, version: version + 1 }),
  };
  const store = new DeckStorage(api, memory);
  assert.equal(store.cached().length, 0);
  await store.refresh();
  const first = await store.save({ ...a, name: '다른 계정' });
  assert.equal(first.version, 1);
  api.put = async () => {
    throw new Error('연결 실패');
  };
  await assert.rejects(store.save(a, first), /연결 실패/);
  assert.equal(store.cached()[0].deck.name, '다른 계정');
  assert.equal(guest.cached()[0].deck.name, a.name);
  api.session = { userId: 'two' };
  assert.equal(new DeckStorage(api, memory).cached().length, 0);
  await assert.rejects(store.save(a, first), /계정/);
});

test('manual import preserves both libraries and never overwrites an existing remote deck', async () => {
  const memory = new Memory();
  const guest = new DeckStorage({}, memory);
  const a = draft(),
    b = draft();
  await guest.save(a);
  await guest.save(b);
  const remote = [{ deck: { ...a, name: '원본' }, version: 2 }];
  const api = {
    session: { userId: 'one' },
    list: async () => ({ decks: structuredClone(remote) }),
    put: async (deck, version) => {
      assert.equal(version, 0);
      const row = { deck, version: 1 };
      remote.push(row);
      return row;
    },
  };
  const store = new DeckStorage(api, memory);
  await store.refresh();
  assert.equal(remote.length, 1);
  assert.deepEqual(await store.importGuest(), { added: 1, skipped: 1 });
  assert.deepEqual(await store.importGuest(), { added: 0, skipped: 2 });
  assert.equal(remote[0].deck.name, '원본');
  assert.equal(guest.cached().length, 2);
});

test('API never persists permanent codes, scopes tokens to the endpoint and handles conflicts', async () => {
  const memory = new Memory();
  const config = {
    url: 'https://api.example',
    storage: memory,
    request: async (url, init) => {
      if (url.endsWith('/register'))
        return Response.json({ token: 'private', userId: 'one', sessionId: 's', code: 'secret' });
      assert.equal(init.headers.Authorization, 'Bearer private');
      return Response.json({ current: null }, { status: 409 });
    },
  };
  const api = new SyncApi(config);
  assert.equal((await api.register()).code, 'secret');
  assert.ok(![...memory.values()].join('').includes('secret'));
  assert.equal(new SyncApi(config).session.userId, 'one');
  assert.equal(new SyncApi({ ...config, url: 'https://other.example' }).session, null);
  await assert.rejects(api.put(draft(), 3), e => e.status === 409 && e.current === null);
  api.forget();
  assert.equal(new SyncApi(config).session, null);
});

test('fetch is called without a custom receiver, as required by browser fetch', async () => {
  const api = new SyncApi({
    url: 'https://api.example',
    storage: new Memory(),
    request: async function () {
      if (this !== undefined) throw new TypeError('Illegal invocation');
      return Response.json({ token: 't', userId: 'u', sessionId: 's', code: 'private' });
    },
  });
  assert.equal((await api.register()).userId, 'u');
});

test('signing out in an old tab does not clear a new login, and an expired session is forgotten', async () => {
  const storage = new Memory();
  let id = 'a';
  const config = {
    url: 'https://api.example',
    storage,
    request: async url =>
      url.endsWith('/register')
        ? Response.json({ token: id, userId: id, sessionId: id, code: 'private' })
        : Response.json({ error: 'expired' }, { status: 401 }),
  };
  const a = new SyncApi(config);
  await a.register();
  const b = new SyncApi(config);
  id = 'b';
  await b.register();
  a.forget();
  assert.equal(new SyncApi(config).session?.userId, 'b');
  await assert.rejects(b.list(), e => e.status === 401);
  assert.equal(b.session, null);
  assert.equal(new SyncApi(config).session, null);
});

test('a late refresh cannot overwrite the cache of a newer explicit save', async () => {
  const memory = new Memory();
  const pending = Promise.withResolvers();
  const api = { session: { userId: 'a' }, list: () => pending.promise, put: async deck => ({ deck, version: 1 }) };
  const store = new DeckStorage(api, memory);
  const stale = store.refresh();
  const saved = await store.save(draft());
  pending.resolve({ decks: [] });
  await stale;
  assert.deepEqual(store.cached(), [saved]);
});

test('a blocked local write leaves the original guest deck unchanged', async () => {
  const memory = new Memory();
  const store = new DeckStorage({}, memory);
  const saved = await store.save(draft());
  memory.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  await assert.rejects(store.save({ ...saved.deck, name: 'new' }, saved), /저장 공간/);
  assert.deepEqual(store.cached(), [saved]);
});

test('open pages adopt login, account switches and logout without writing a session back', () => {
  const storage = new Memory();
  const api = new SyncApi({ url: 'https://sync.example', storage });
  for (const id of ['one', 'two']) {
    const session = { userId: id, sessionId: id, token: 'test-' + id };
    storage.setItem(api.key, JSON.stringify(session));
    assert.equal(api.restoreSession(), true);
    assert.deepEqual(api.session, session);
    const active = api.session;
    assert.equal(api.restoreSession(), false);
    assert.equal(api.session, active);
  }
  storage.removeItem(api.key);
  assert.equal(api.restoreSession(), true);
  assert.equal(api.session, null);
  assert.equal(storage.size, 0);
});
