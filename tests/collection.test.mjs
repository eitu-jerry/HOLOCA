import { Collection } from '../collection-store.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { totals, coverage, targets, shopping, ownedKey } from '../collection-model.mjs';

const deck = { oshi_cards: { A: 1 }, main_deck: { B: 4, C: 1 }, cheer_deck: { D: 20 } };
const data = { 'own:B:1': 1, 'own:B:2': 2, 'own:D:3': 22, 'wish:B': 6, 'wish:D': 20 };
test('variants combine, excess copies do not substitute, and larger goals survive repeated imports', () => {
  const result = coverage(deck, totals(data));
  assert.equal(result.held, 23);
  assert.equal(result.required, 26);
  assert.deepEqual(result.missing, { A: 1, B: 1, C: 1 });
  assert.deepEqual(targets(result, data), { 'wish:A': 1, 'wish:C': 1 });
  assert.deepEqual(targets(result, { ...data, ...targets(result, data) }), {});
  assert.deepEqual(shopping(data), { B: 3 });
  assert.equal(result.complete, false);
});
test('copies cannot be reused in two groups and empty or incomplete lists are not buildable', () => {
  assert.equal(coverage({}, {}).complete, false);
  assert.equal(coverage({main_deck:{A:1},oshi_cards:{A:1}}, {A:1}).held, 1);
  const full = { ...deck, main_deck: { B: 50 } };
  const result = coverage(full, {A:1,B:50,D:20});
  assert.equal(result.complete, true);
  assert.equal(result.held, 71);
  assert.notEqual(ownedKey({cardNumber:'B',id:'1'}), ownedKey({cardNumber:'B',id:'2'}));
});


test('guest merge uses maximum per printing, leaves guest intact and is repeatable', async () => {
  const store = new Collection();
  const guest = { 'own:hSD01-001:1': 2, 'wish:hSD01-001': 4 };
  const remote = { 'own:hSD01-001:1': 3, 'wish:hSD01-001': 1 };
  let writes = 0;
  const api = { session: null, storage: { getItem: () => JSON.stringify(guest) },
    async call(path, method, body) {
      assert.equal(path, '/collection');
      if (method === 'PUT') {
        writes++;
        for (const [key, before, after] of body.changes) {
          assert.equal(remote[key], before);
          remote[key] = after;
        }
      }
      return { counts: {...remote} };
    }
  };
  store.connect(api);
  store.start();
  assert.deepEqual(store.counts,guest);
  api.session = {};
  store.sessionChanged();
  await store.refresh();
  assert.equal(writes,0);
  await store.copyGuest();
  await store.copyGuest();
  assert.equal(writes,1);
  assert.deepEqual(remote, { 'own:hSD01-001:1': 3, 'wish:hSD01-001': 4 });
  api.session = null;
  store.sessionChanged();
  assert.deepEqual(store.counts,guest);
});

test('a late response cannot write another account into guest mode', async () => {
  let finish;
  const api = { session: {}, storage: { getItem: () => '{}' },
    call: () => new Promise(resolve => { finish = resolve }) };
  const store = new Collection();
  store.connect(api);
  store.start();
  api.session = null;
  store.sessionChanged();
  finish({ counts: { 'own:hSD01-001:1': 10 } });
  await Promise.resolve();
  assert.deepEqual(store.counts, {});
});

test('failed local saves leave the previous collection intact', async () => {
  const store = new Collection();
  store.connect({session:null,storage:{getItem:()=> '{}', setItem(){ throw new Error('quota'); }}});
  store.start();
  await assert.rejects(store.save({'wish:hSD01-001':1}), /quota/);
  assert.deepEqual(store.counts,{});
  assert.equal(store.busy,false);
});
