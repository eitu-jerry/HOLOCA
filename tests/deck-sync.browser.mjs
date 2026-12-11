import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const site = 'http://127.0.0.1:8000/deck-builder.html';
const server = 'http://127.0.0.1:8787';
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
const errors = [];
async function tab(width) {
  const ctx = await browser.newContext({ viewport: { width, height: 930 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on('requestfailed', request => {
    if (request.url().startsWith(site.split('deck-builder')[0]) && request.resourceType() === 'script')
      console.error(request.url(), request.failure());
  });
  p.on('pageerror', e => {
    console.error(e);
    errors.push(e);
  });
  p.on('dialog', d => d.accept());

  await p.route('**/*', route =>
    route.request().url().startsWith('http://127.0.0.1:') ? route.continue() : route.abort()
  );
  await p.goto(site);
  await p.waitForSelector('#builder-name:enabled', { state: 'attached' });
  return p;
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
const account = p => p.click('#open-account');
const close = p => p.click('#account-dialog .dialog-top button:enabled');
const nameIs = (p, name) => p.waitForFunction(n => document.querySelector('#builder-name').value === n, name);
const save = async (p, name) => {
  await p.fill('#builder-name', name);
  await p.click('#save-deck');
  await p.waitForFunction(() => document.querySelector('#save-status').textContent.endsWith('저장됨'));
};
const login = async (p, code) => {
  await account(p);
  await click(p, '개인 코드 로그인');
  await p.fill('#account-dialog input', code);
  await click(p, '로그인');
  await p.waitForSelector('#open-account[data-connected="true"]');
  await close(p);
};
const decks = p =>
  p.evaluate(() =>
    Object.keys(localStorage)
      .filter(k => k.startsWith('holoca.builder.deck.v1.'))
      .map(k => JSON.parse(localStorage[k]))
  );
try {
  const p = await tab(1280);
  assert.equal((await decks(p)).length, 0);
  await p.fill('#builder-name', '테스트 덱');
  await p.locator('.builder-add').first().click();
  assert.equal((await decks(p)).length, 0);
  await p.click('#save-deck');
  assert.equal((await decks(p))[0].name, '테스트 덱');
  await p.fill('#builder-name', '변경');
  await p.click('#new-deck');
  await p.getByRole('button', { name: '취소', exact: true }).click();
  assert.equal(await p.inputValue('#builder-name'), '변경');
  await p.click('#new-deck');
  await p.getByRole('button', { name: '저장 안 함' }).click();
  assert.equal((await decks(p))[0].name, '테스트 덱');
  await p.waitForFunction(() => document.querySelector('#builder-name').value === '새 덱');
  await p.selectOption('#saved-decks', (await decks(p))[0].id);
  await p.waitForFunction(() => document.querySelector('#builder-name').value === '테스트 덱');
  await p.click('#save-copy');
  await p.fill('#decision-input', '사본');
  await p.locator('#deck-decision button[value="save"]').click();
  await p.waitForFunction(() => document.querySelector('#builder-name').value === '사본');
  assert.equal((await decks(p)).length, 2);
  await p.fill('#builder-name', '버리기');
  await p.click('#revert-deck');
  await p.locator('#deck-decision button[value="revert"]').click();
  await p.waitForFunction(() => document.querySelector('#builder-name').value === '사본');
  await p.click('#delete-deck');
  await p.locator('#deck-decision button[value="delete"]').click();
  await p.waitForFunction(() => document.querySelector('#builder-name').value === '테스트 덱');
  assert.equal((await decks(p)).length, 1);
  await p.reload();
  await p.waitForSelector('#builder-name:enabled');
  assert.equal(await p.inputValue('#builder-name'), '테스트 덱');

  const source = await p.evaluate(
    async () => (await (await fetch('./data/tournament-decks.json')).json()).decks[0].code
  );
  await p.goto(site + '?from=' + encodeURIComponent(source));
  await p.waitForSelector('#save-status[data-state="dirty"]');
  assert.equal((await decks(p)).length, 1);
  await p.click('#new-deck');
  await click(p, '저장 안 함');
  await nameIs(p, '새 덱');
  await p.click('#open-deck-import');
  await p.fill('#deck-import-text', '가져옴\n[오시 홀로멤 0장]\n[메인 덱 1장]\nhBP01-001 ×1\n[엘 덱 0장]');
  await click(p, '새 덱으로 가져오기');
  await nameIs(p, '가져옴');
  assert.equal((await decks(p)).length, 1);
  await p.fill('#builder-name', '탐색 전 저장');
  await p.click('.site-nav a[href="./decks.html"]');
  await p.click('#deck-decision [value="save"]');
  await p.waitForURL('**/decks.html');
  assert.equal((await decks(p)).length, 2);
  console.log('PASS guest saves, navigation, tournament import, paste, duplicate, revert, delete');
  await p.context().close();
  const mobile = await tab(375);
  for (const width of [320, 375, 390, 430, 768, 1024]) {
    await mobile.setViewportSize({ width, height: 900 });
    assert.equal(await mobile.evaluate(() => document.body.scrollWidth), width);
  }
  await mobile.context().close();
  const a = await tab(1230);

  await a.locator('.builder-add').first().click();
  await save(a, '로컬 덱');
  await account(a);
  await click(a, '새 개인 코드 만들기');
  await click(a, '개인 코드 발급');
  const code = await a.textContent('.account-code');
  await click(a, '코드를 보관했습니다');
  await nameIs(a, '새 덱');
  await click(a, '이 기기의 덱 업로드');
  await nameIs(a, '로컬 덱');
  const pair = a.waitForResponse(r => r.url() === server + '/pair');
  await click(a, '다른 기기 연결');
  await a.waitForSelector('.account-qr');
  const { ticket } = await (await pair).json();
  await close(a);
  const b = await tab(390);
  await b.goto(site + '#pair=' + ticket);
  await click(b, '이 기기 연결');
  await b.waitForSelector('#open-account[data-connected="true"]');
  await close(b);
  assert.equal(b.url(), site);
  await b.click('.builder-switch [data-pane="deck"]');
  await nameIs(b, '로컬 덱');
  await b.fill('#builder-name', '스마트폰');
  await save(a, 'PC 덱');
  await b.click('#save-deck');
  await b.waitForSelector('#deck-decision[open]');
  await click(b, '새 덱으로 저장');
  await b.fill('#decision-input', '스마트폰 덱');
  await b.click('#deck-decision [value="save"]');
  await nameIs(b, '스마트폰 덱');
  const c = await tab(1024);
  await login(c, code.toLowerCase().replaceAll('-', ''));
  assert.equal(await c.locator('#saved-decks option').count(), 2);
  await nameIs(c, 'PC 덱');
  await c.route(server + '/decks/*', route => route.abort());
  await c.fill('#builder-name', '연결 실패 후 재시도');
  await c.click('#save-deck');
  await c.waitForSelector('#save-status[data-state="error"]');
  await nameIs(c, '연결 실패 후 재시도');
  assert.equal(await c.isEnabled('#save-deck'), true);
  await c.unroute(server + '/decks/*');
  await save(c, '연결 실패 후 재시도');
  await account(a);
  await click(a, '연결된 기기');
  await a.waitForSelector('.account-devices li');
  assert.equal(await a.locator('.account-devices li').count(), 3);
  await click(a, '돌아가기');
  await click(a, '개인 코드 재발급');
  assert.notEqual(await a.textContent('.account-code'), code);
  await click(a, '코드를 보관했습니다');
  await click(a, '로그아웃');
  await a.waitForSelector('#open-account[data-connected="false"]');
  await close(a);
  await nameIs(a, '로컬 덱');
  await account(b);
  await click(b, '연결된 기기');
  await click(b, '이 기기 연결 정보 지우기');
  await b.waitForSelector('#open-account[data-connected="false"]');
  await close(b);
  await nameIs(b, '새 덱');
  assert.deepEqual(errors, []);
  console.log('PASS D1 guest migration, pairing, conflict copy, login, failed save + retry, rotation and logout');
} finally {
  await browser.close();
}
