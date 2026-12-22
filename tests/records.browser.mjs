import { createRequire } from 'node:module';
import { resolve, sep } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const origin = 'http://127.0.0.1:8123';
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
try {
  for (const width of [1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      const path = resolve('.' + url.pathname);
      if (url.origin !== origin || !path.startsWith(process.cwd() + sep)) return route.abort();
      return route.fulfill({path, contentType:path.endsWith('.mjs')?'application/javascript':undefined});
    });
    page.on('dialog', dialog => dialog.accept());
    const event = { shop:'테스트 매장',kind:'monthly',startsAt:'2099-01-01T17:30:00+09:00',
      url:'https://www.en.bushi-navi.com/event?organizerId=1485&seriesId=15418#detail' };
    await page.route('**/data/events.json', r => r.fulfill({json:{events:[event,{...event,shop:'취소 매장',canceled:true}]}}));
    const fits = async (selector='body') => assert.ok(await page.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector);
    const capture = async name => {
      if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR+'/'+name+width+'.png'});
    };
    await page.goto(origin+'/events.html');
    const plan = page.locator('.plan-event:visible');
    await plan.waitFor();
    assert.equal(await plan.count(),1);
    assert.equal(await page.locator('.event-link:visible').first().getAttribute('href'),event.url);
    await plan.click();
    await fits();
    await capture('plans');
    await plan.click();
    await page.waitForSelector('#plans article');
    const [file] = await Promise.all([page.waitForEvent('download'),page.getByText('캘린더 저장').click()]);
    assert.match(file.suggestedFilename(),/ics$/);
    await page.getByText('전적 입력').click();
    await page.fill('#match-deck','내 소라 덱');
    for (const result of ['win','loss','draw']) {
      await page.click('#add-round');
      await page.locator('.match-round input').last().fill('미오');
      await page.locator('.match-round select').last().selectOption(result);
    }
    await fits('#record-editor');
    await page.click('#save-record');
    await page.reload();
    await page.waitForSelector('#history article');
    assert.match(await page.innerText('#score'),/1승 1패 1무 · 승률 33.3%/);
    await page.locator('summary').first().click();
    await fits();
    await capture('results');
    await page.goto(origin+'/my.html');
    await page.getByText(/참가 1회 · 1승/).waitFor();
    await page.click('#record-title + a');
    await page.click('#history .record-actions button:first-child');
    await page.locator('.match-round select').last().selectOption('win');
    await page.click('#save-record');
    assert.match(await page.innerText('#score'),/2승 1패/);
    await page.click('#history .record-actions button:last-child');
    assert.equal(await page.locator('#history article').count(),0);
    await page.click('#manual');
    await page.fill('#match-shop','과거 대회');
    await page.click('#save-record');
    await page.waitForSelector('#history article');
    assert.deepEqual(errors,[]);
    console.log('PASS',width);
    await page.close();
  }
} finally {await browser.close()}
