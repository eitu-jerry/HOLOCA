import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, stats, calendar, Records } from '../records-model.mjs';

const event = { shop:'서울, 점', kind:'monthly', startsAt:'2026-12-22T17:30:00+09:00',
  url:'https://www.en.bushi-navi.com/event?organizerId=1485&seriesId=15418#detail' };
test('same series at different times stays distinct, and calendar uses KST', () => {
  const a = plan(event);
  assert.notEqual(a.id, plan({...event,startsAt:'2026-12-23T17:30:00+09:00'}).id);
  assert.match(calendar(a), /DTSTART:20261222T083000Z/);
  assert.match(calendar(a), /서울\\, 점/);
  assert.equal(plan({...event,canceled:true}), null);
});
test('only played rounds count, including draws and grouped records', () => {
  const round = {opponent:'미오',result:'win'};
  const result = stats([plan(event), {...plan(event), played:true, deck:'내 덱', rounds:[round,{...round,result:'draw'},{opponent:'소라',result:'loss'}]}]);
  assert.equal(result.played,1);
  assert.deepEqual(result.total,{win:1,loss:1,draw:1});
  assert.equal(result.decks.get('내 덱').loss,1);
  assert.equal(result.opponents.get('미오').draw,1);
});
test('guest plans persist, stale edits conflict and deletion allows re-adding', async () => {
  const storage = {getItem(){return this.value}, setItem(k,v){this.value=v}};
  const api = {storage,session:null};
  const a = new Records(api), b = new Records(api);
  const item = plan(event);
  await a.save(item);
  await b.refresh();
  assert.equal(b.rows[0].shop,event.shop);
  await a.save({...a.rows[0],deck:'A'});
  await assert.rejects(b.save({...b.rows[0],deck:'B'}));
  await a.save(a.rows[0],true);
  await a.save(item);
  assert.equal(a.rows.length,1);
});

test('concurrent account saves retain both entries even if responses arrive out of order', async () => {
  const pending = [];
  const store = new Records({session:{},call:(_path,_method,{entry}) =>
    new Promise(resolve => pending.push(() => resolve({...entry,version:'saved'})))});
  const first = store.save(plan(event));
  const second = store.save(plan({...event,startsAt:'2026-12-23T17:30:00+09:00'}));
  pending[1]();
  await second;
  pending[0]();
  await first;
  assert.equal(store.rows.length,2);
});

test('late account reads do not replace local records after logout', async () => {
  let finish;
  const api = {session:{},storage:{getItem:()=> '[]'},call:()=>new Promise(resolve=>{finish=resolve;})};
  const store = new Records(api);
  const pending = store.refresh();
  api.session = null;
  await store.refresh();
  finish({rows:[plan(event)]});
  await pending;
  assert.deepEqual(store.rows,[]);
});
