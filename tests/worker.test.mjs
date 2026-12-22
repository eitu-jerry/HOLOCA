import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createDeck } from '../deck-builder-model.mjs';
import worker from '../worker/src/index.mjs';

const origin = 'https://eitu-jerry.github.io';
const device = '노트북';
const codePattern = /^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){3}$/;
const deck = createDeck('abc-123', {
  title: '원본', code: 'ZUA9A', oshi_cards: { 'hBP09-001': 1 },
  main_deck: { 'hBP06-059': 3 }, cheer_deck: { 'hY01-001': 20 },
});
deck.printings = { main_deck: { 'hBP06-059': { 'hCO03/hBP06-059_SR.png': 2, 'hBP06-059_SR.png': 1 } } };

// Use SQLite for the actual schema, constraints, queries and batch transactions.
function setup(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('../worker/migrations/0001_init.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../worker/migrations/0002_venue_favorites.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../worker/migrations/0003_selections.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../worker/migrations/0004_collection.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../worker/migrations/0005_records.sql', import.meta.url), 'utf8'));
  const DB = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return {
        bind(...args) {
          return {
            first: () => stmt.get(...args) ?? null,
            all: () => ({ results: stmt.all(...args) }),
            run: () => ({ meta: stmt.run(...args) }),
          };
        },
      };
    },
    batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = statements.map((stmt) => stmt.all());
        sql.exec('COMMIT');
        return results;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const env = { DB, ALLOWED_ORIGIN: origin, AUTH_LIMIT: { limit: async () => ({ success: true }) } };
  function request(method, path, token, body, headers = {}) {
    return worker.fetch(new Request('https://sync.test' + path, {
      method,
      headers: {
        origin, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1',
        ...(token && { authorization: 'Bearer ' + token }), ...headers,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }), env);
  }
  async function api(method, path, token, body, status = 200) {
    const response = await request(method, path, token, body);
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    if (status >= 400 && status !== 409) assert.equal(typeof result.error, 'string');
    return result;
  }
  return { api, request, env, sql, register: () => api('POST', '/register', null, { device }) };
}

test('CORS only allows the configured site and credential responses are never cached', async (t) => {
  const { request } = setup(t);
  const options = await request('OPTIONS', '/decks');
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-origin'), origin);
  assert.match(options.headers.get('access-control-allow-methods'), /DELETE/);
  assert.match(options.headers.get('access-control-allow-headers'), /authorization/i);
  assert.equal(options.headers.get('access-control-max-age'), '600');
  const denied = await request('POST', '/register', null, { device }, { origin: origin + '.evil.test' });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.has('access-control-allow-origin'), false);
  const response = await request('POST', '/register', null, { device });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
});

test('rate limiting and optional Turnstile run before granting account access', async (t) => {
  const { env, api, register } = setup(t);
  const { code } = await register();
  env.TURNSTILE_SECRET = 'test-secret';
  await api('POST', '/register', null, { device }, 403);
  await api('POST', '/login', null, { device, code }, 403);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, hostname: 'other.test' }));
  await api('POST', '/register', null, { device, turnstile: 'bad' }, 403);
  globalThis.fetch.mock.mockImplementation(async () => Response.json({ success: true, hostname: new URL(origin).hostname }));
  await api('POST', '/login', null, { device, code, turnstile: 'verified' });
  env.AUTH_LIMIT.limit = async () => ({ success: false });
  for (const path of ['/register', '/login', '/pair/redeem']) {
    await api('POST', path, null, { device, code }, 429);
  }
});

test('personal codes are normalized on login, and only hashes are stored for credentials', async (t) => {
  const { api, register, sql } = setup(t);
  const account = await register();
  assert.match(account.code, codePattern);
  const login = await api('POST', '/login', null, { device, code: account.code.toLowerCase().replaceAll('-', '') });
  assert.equal(login.userId, account.userId);
  assert.notEqual(login.sessionId, account.sessionId);
  assert.notEqual(login.token, account.token);
  assert.equal(login.code, undefined);
  await api('POST', '/login', null, { device, code: 'ABCD-EFGH-2345-6789' }, 401);
  await api('GET', '/decks', null, undefined, 401);
  await api('GET', '/sessions', 'bogus', undefined, 401);
  const { ticket } = await api('POST', '/pair', login.token, {});
  const rows = ['users', 'sessions', 'pairs'].flatMap((table) => sql.prepare('SELECT * FROM ' + table).all());
  for (const secret of [account.code, account.code.replaceAll('-', ''), account.token, login.token, ticket]) {
    assert.equal(JSON.stringify(rows).includes(secret), false);
  }
});

test('pairing is one-use even with simultaneous redeems, and expires in minutes', async (t) => {
  const { api, request, register, sql } = setup(t);
  const account = await register();
  const { ticket, expiresAt } = await api('POST', '/pair', account.token, {});
  assert.ok(expiresAt > Date.now() && expiresAt <= Date.now() + 5 * 60_000);
  const redeem = () => request('POST', '/pair/redeem', null, { ticket, device: '휴대폰' });
  const responses = await Promise.all([redeem(), redeem()]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401]);
  const paired = await responses.find((r) => r.ok).json();
  assert.equal(paired.userId, account.userId);
  assert.equal(paired.code, undefined);
  const { sessions } = await api('GET', '/sessions', paired.token);
  assert.equal(sessions.length, 2);
  assert.deepEqual(sessions.find((s) => s.id === paired.sessionId), {
    id: paired.sessionId, createdAt: sessions.find((s) => s.id === paired.sessionId).createdAt, device: '휴대폰',
  });
  assert.ok(sessions.every((s) => s.createdAt > 0 && s.createdAt <= Date.now()));
  const expired = await api('POST', '/pair', account.token, {});
  sql.exec('UPDATE pairs SET expires_at = 0');
  await api('POST', '/pair/redeem', null, { ticket: expired.ticket, device }, 401);
});

test('only the owner can revoke a session, including its pending pairing links', async (t) => {
  const { api, register } = setup(t);
  const owner = await register();
  const other = await register();
  const login = await api('POST', '/login', null, { device, code: owner.code });
  await api('DELETE', '/sessions/' + login.sessionId, other.token, undefined, 404);
  const { ticket } = await api('POST', '/pair', login.token, {});
  await api('DELETE', '/sessions/' + login.sessionId, owner.token);
  await api('GET', '/sessions', login.token, undefined, 401);
  await api('POST', '/pair/redeem', null, { device, ticket }, 401);
  await api('DELETE', '/sessions/' + owner.sessionId, owner.token);
  await api('GET', '/decks', owner.token, undefined, 401);
});

test('sessions expire after 90 days and cannot grant access through an unused ticket', async (t) => {
  const { api, register, sql } = setup(t);
  const owner = await register();
  const old = await api('POST', '/login', null, { device, code: owner.code });
  const day = 86_400_000;
  const age = (days) => sql.prepare('UPDATE sessions SET created_at = ? WHERE id = ?')
    .run(Date.now() - days * day, old.sessionId);
  age(89);
  const { ticket } = await api('POST', '/pair', old.token, {});
  age(90);
  await api('GET', '/decks', old.token, undefined, 401);
  await api('POST', '/pair', old.token, {}, 401);
  await api('POST', '/rotate', old.token, {}, 401);
  await api('POST', '/pair/redeem', null, { device, ticket }, 401);
  const { sessions } = await api('GET', '/sessions', owner.token);
  assert.deepEqual(sessions.map((s) => s.id), [owner.sessionId]);
  await api('POST', '/login', null, { device, code: owner.code });
});

test('rotation keeps the calling session and invalidates the old code, all other sessions and all tickets', async (t) => {
  const { api, register } = setup(t);
  const owner = await register();
  const other = await api('POST', '/login', null, { device, code: owner.code });
  const tickets = await Promise.all([owner, owner, other].map(({ token }) => api('POST', '/pair', token, {})));
  const unrelated = await register();
  const valid = await api('POST', '/pair', unrelated.token, {});
  await api('PUT', '/decks/' + deck.id, owner.token, { deck, version: 0 });
  const next = await api('POST', '/rotate', owner.token, {});
  assert.match(next.code, codePattern);
  assert.notEqual(next.code, owner.code);
  assert.equal(next.userId, owner.userId);
  assert.equal(next.token, owner.token);
  assert.equal(next.sessionId, owner.sessionId);
  await api('GET', '/decks', other.token, undefined, 401);
  await api('POST', '/rotate', other.token, {}, 401);
  await api('POST', '/login', null, { device, code: owner.code }, 401);
  for (const { ticket } of tickets) await api('POST', '/pair/redeem', null, { device, ticket }, 401);
  await api('POST', '/pair/redeem', null, { device, ticket: valid.ticket });
  assert.deepEqual(await api('GET', '/decks', next.token), { decks: [{ deck, version: 1 }] });
  await api('POST', '/login', null, { device, code: next.code });
});

test('the original device can retry rotation after losing the entire response', async (t) => {
  const { api, request, register } = setup(t);
  const owner = await register();
  const lost = await request('POST', '/rotate', owner.token, {});
  assert.equal(lost.status, 200);
  await lost.body.cancel();
  await api('POST', '/login', null, { device, code: owner.code }, 401);
  const retry = await api('POST', '/rotate', owner.token, {});
  assert.deepEqual(retry, { ...owner, code: retry.code });
  const login = await api('POST', '/login', null, { device, code: retry.code });
  assert.equal(login.userId, owner.userId);
});

test('same deck IDs are independent across accounts and conflict responses stay private', async (t) => {
  const { api, register } = setup(t);
  const a = await register();
  const b = await register();
  const path = '/decks/' + deck.id;
  const own = { deck: { ...deck, name: '두 번째 계정' }, version: 0 };
  assert.deepEqual(await api('PUT', path, a.token, { deck, version: 0 }), { deck, version: 1 });
  assert.deepEqual(await api('GET', '/decks', b.token), { decks: [] });
  assert.deepEqual(await api('PUT', path, b.token, { ...own, version: 1 }, 409), { current: null });
  assert.deepEqual(await api('DELETE', path, b.token, { version: 1 }, 409), { current: null });
  await api('PUT', path, b.token, own);
  assert.deepEqual(await api('GET', '/decks', a.token), { decks: [{ deck, version: 1 }] });
});

test('one concurrent save wins, stale saves and deletes conflict, deleted IDs stay deleted', async (t) => {
  const { api, request, register } = setup(t);
  const { token } = await register();
  const path = '/decks/' + deck.id;
  await api('PUT', path, token, { deck, version: 0 });
  const results = await Promise.all(['첫째', '둘째'].map((name) =>
    request('PUT', path, token, { deck: { ...deck, name }, version: 1 })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const current = await results.find((r) => r.ok).json();
  assert.equal(current.version, 2);
  assert.deepEqual(await results.find((r) => !r.ok).json(), { current });
  assert.deepEqual(await api('DELETE', path, token, { version: 1 }, 409), { current });
  assert.deepEqual(await api('DELETE', path, token, { version: 2 }), { ok: true });
  for (const version of [0, 2, 3]) {
    assert.deepEqual(await api('PUT', path, token, { deck, version }, 409), { current: null });
  }
  assert.deepEqual(await api('GET', '/decks', token), { decks: [] });
});

test('validation bounds JSON, versions, card counts and printing assignments', async (t) => {
  const { api, register } = setup(t);
  const { token } = await register();
  const path = '/decks/' + deck.id;
  await api('PUT', path, token, '{', 400);
  await api('PUT', path, token, '가'.repeat(24_000), 413);
  for (const version of [null, -1, 1.2, '0']) await api('PUT', path, token, { deck, version }, 400);
  for (const patch of [
    { id: 'other' }, { name: 'a'.repeat(81) }, { main_deck: [] }, { userId: 'other' },
    { cheer_deck: { 'hY01-001': 999 } }, { main_deck: { 'hBP06-059': -1 } },
    { sourceCode: {} }, { oshi_cards: { constructor: 1 } }, { printings: { bad: {} } },
    { printings: { main_deck: { 'hBP06-059': { a: 3, b: 1 } } } },
    { printings: { main_deck: { 'hBP06-058': { a: 1 } } } },
  ]) await api('PUT', path, token, { deck: { ...deck, ...patch }, version: 0 }, 400);
  assert.deepEqual(await api('GET', '/decks', token), { decks: [] });
});

test('only active decks count against the account limit, and existing decks remain editable', async (t) => {
  const { api, register } = setup(t);
  const { token } = await register();
  const put = (id, version = 0, status = 200) =>
    api('PUT', '/decks/' + id, token, { deck: createDeck(id), version }, status);
  for (let n = 0; n < 100; n++) await put('deck-' + n);
  await put('overflow', 0, 422);
  await put('deck-0', 1);
  await api('DELETE', '/decks/deck-0', token, { version: 2 });
  await put('overflow');
});

test('a slow upload cannot finish saving after its device has been revoked', async (t) => {
  const { api, register, env } = setup(t);
  const owner = await register();
  const second = await api('POST', '/login', null, { device, code: owner.code });
  const upload = new TransformStream();
  const request = new Request('https://sync.test/decks/' + deck.id, {
    method: 'PUT', duplex: 'half', body: upload.readable,
    headers: { origin, authorization: 'Bearer ' + second.token, 'content-type': 'application/json' },
  });
  const saving = worker.fetch(request, env);
  const writer = upload.writable.getWriter();
  await writer.write(new TextEncoder().encode('{"version":0,'));
  await api('DELETE', '/sessions/' + second.sessionId, owner.token);
  await writer.write(new TextEncoder().encode('"deck":' + JSON.stringify(deck) + '}'));
  await writer.close();
  assert.equal((await saving).status, 401);
  assert.deepEqual(await api('GET', '/decks', owner.token), { decks: [] });
});

test('venue favorites are private, shared across devices and independent of current schedules', async t => {
  const { api, register } = setup(t);
  const a = await register(), b = await register();
  const other = await api('POST', '/login', null, { device, code: a.code });
  const path = '/venues';
  await api('GET', path, null, undefined, 401);
  for (const venues of [[], [' '], [123], ['x'.repeat(201)]])
    await api('PUT', path, a.token, { venues }, 400);
  await api('PUT', path, a.token, { venues: ['서울점', '대전점'] });
  await api('PUT', path, other.token, { venues: ['서울점'] });
  assert.deepEqual((await api('GET', path, other.token)).venues.sort(), ['대전점', '서울점']);
  assert.deepEqual((await api('GET', path, b.token)).venues, []);
  await api('DELETE', path, other.token, { venue: '서울점' });
  assert.deepEqual((await api('GET', path, a.token)).venues, ['대전점']);
});

test('personal selections merge across devices, stay private and remove independently', async t => {
  const { api, register } = setup(t);
  const user = await register(), stranger = await register();
  const other = await api('POST', '/login', null, { device, code: user.code });
  const url = '/selections';
  await api('GET', url, null, undefined, 401);
  const items = ['oshi:星街すいせい', 'card:hBP01-007', 'deck:ZUA9A'];
  await api('PUT', url, user.token, { items });
  await api('PUT', url, other.token, { items: [items[0]] });
  assert.deepEqual((await api('GET', url, other.token)).items, items);
  assert.deepEqual((await api('GET', url, stranger.token)).items, []);
  for (const item of ['other:x', 'card:', 'deck: ', 5, 'oshi:' + 'x'.repeat(201)])
    await api('PUT', url, user.token, { items: [item] }, 400);
  await api('DELETE', url, other.token, { items: [items[1]] });
  assert.deepEqual((await api('GET', url, user.token)).items, [items[0], items[2]]);
});

test('collection updates are private, preserve other keys and reject stale quantity changes', async t => {
  const { api, register } = setup(t);
  const a = await register(), b = await register();
  const second = await api('POST', '/login', null, { device, code: a.code });
  const url = '/collection';
  const key = 'own:hBP01-007:123', wish = 'wish:hBP01-007';
  const put = (token, changes, status) => api('PUT', url, token, { changes }, status);
  await api('GET', url, null, undefined, 401);
  await put(a.token, [[key,0,3],[wish,0,5]]);
  assert.deepEqual((await api('GET', url, second.token)).counts, {[key]:3,[wish]:5});
  assert.deepEqual((await api('GET', url, b.token)).counts, {});
  await put(second.token, [[key,0,4],[wish,5,6]],409);
  for (const changes of [[[key,3,-1]],[[key,3,1.2]],[[key,3,1001]],[['bad',0,1]],[[key,3,1],[key,3,2]]])
    await put(a.token,changes,400);
  await put(second.token, [[key,3,0]]);
  assert.deepEqual((await api('GET', url, a.token)).counts, {[wish]:5});
});

test('tournament records sync by account, reject stale edits and unsafe links', async t => {
  const {api,register} = setup(t);
  const a = await register(), b = await register();
  const other = await api('POST','/login',null,{device,code:a.code});
  const item = {id:'manual-123',shop:'서울',kind:'monthly',startsAt:'2026-12-22T17:30:00+09:00',url:'',
    deck:'소라',played:true,rounds:[{opponent:'미오',result:'win'}],note:''};
  const put = (entry,version='',status=200) => api('PUT','/records',a.token,{entry,version},status);
  await api('GET','/records',null,undefined,401);
  for (const bad of [{url:'javascript:x'},{rounds:[{result:'bad'}]},{played:false},{shop:''}]) await put({...item,...bad},'',400);
  const saved = await put(item);
  await put(item,'',409);
  assert.deepEqual((await api('GET','/records',b.token)).rows,[]);
  assert.deepEqual((await api('GET','/records',other.token)).rows,[saved]);
  const edited = await put({...item,note:'결승'},saved.version);
  await put(item,saved.version,409);
  await api('DELETE','/records',other.token,{id:item.id,version:edited.version});
  assert.deepEqual((await api('GET','/records',a.token)).rows,[]);
});
