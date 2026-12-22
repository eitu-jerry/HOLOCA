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
    const fits = async (selector = 'body') => assert.ok(await page.locator(selector).evaluate(e => e.scrollWidth <= e.clientWidth + 1), selector + page.url());
    const open = path => page.goto(origin + '/' + path);
    await open('collection.html?q=hBP09-001');
    if (width <= 640) await page.click('#stock-filter-options summary');
    await page.waitForSelector('#stock-product');
    await page.waitForSelector('#stock-member');
    if (width <= 640) await page.click('#stock-filter-options summary');
    const first = page.locator('.stock-entry').first();
    await first.locator('.quantity').first().locator('button').last().click();
    await first.locator('.quantity').last().locator('button').last().click();
    await first.locator('.quantity').last().locator('button').last().click();
    assert.match(await first.innerText(), /1장 부족/);
    await fits();
    await page.click('[data-view=wish]');
    assert.equal(await page.locator('.stock-entry').count(), 1);
    const [file] = await Promise.all([page.waitForEvent('download'),page.click('#export-stock')]);
    assert.match(await (await import('node:fs/promises')).readFile(await file.path(),'utf8'),/hBP09-001.*1장/);
    await open('index.html?q=hBP09-001');
    await page.locator('#cards .card').first().click();
    await page.click('.card-inventory summary');
    await page.getByText(/같은 번호 총 1장/).waitFor();
    await fits('#detail-content');
    await open('deck.html?code=ZUA9A');
    await page.click('#deck-analyze');
    await page.getByRole('button',{name:'보유 카드',exact:true}).click();
    await page.getByText('보유 1 / 71장').waitFor();
    await fits('#deck-analysis');
    await page.getByText('부족한 카드 위시리스트에 추가').click();
    await page.getByText(/모두 위시리스트에 반영/).waitFor();
    await open('collection.html?view=wish');
    await page.waitForSelector('.stock-entry');
    assert.ok(await page.locator('.stock-entry').count() > 5);
    await fits();
    await open('deck-builder.html?from=ZUA9A');
    await page.click('#builder-analyze');
    await page.getByRole('button',{name:'보유 카드',exact:true}).click();
    await page.getByText('보유 1 / 71장').waitFor();
    await fits('#deck-analysis');

    page.on('dialog', d => d.accept());
    await open('decks.html?stock=rate');
    await page.waitForSelector('.stock-result');
    await fits();
    await page.selectOption('#deck-stock','ready');
    assert.equal(await page.locator('.deck-entry').count(),0);
    const { decks } = JSON.parse(await (await import('node:fs/promises')).readFile('data/tournament-decks.json','utf8'));
    const deck = decks.find(d => d.code === 'ZUA9A');
    const fill = async count => {
      await page.evaluate(({deck, count}) => {
        const data = {};
        for (const [id, n] of Object.entries({...deck.oshi_cards,...deck.main_deck,...deck.cheer_deck}))
          data['own:' + id + ':1'] = n;
        data['own:hY01-001:1'] = count;
        localStorage.setItem('holoca.collection.v1',JSON.stringify(data));
      }, {deck,count});
    };
    await fill(15);
    await open('decks.html?stock=near&q=ZUA9A');
    await page.getByText(/66 .* 71장 · 5장 부족/).first().waitFor();
    await fill(20);
    await open('decks.html?stock=ready&q=ZUA9A');
    await page.getByText(/71 .* 71장 · 바로 구성 가능/).first().waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS',width);
    await page.close();
  }
} finally { await browser.close(); }
