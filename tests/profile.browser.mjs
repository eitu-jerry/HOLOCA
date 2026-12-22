import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
const site = 'http://127.0.0.1:8000/';
try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 860 } });
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const checkWidth = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());
    await page.goto(site + 'index.html');
    const card = page.locator('#cards .selection-toggle').first();
    await card.click();
    assert.equal(await card.getAttribute('aria-pressed'), 'true');
    await checkWidth();
    await page.locator('#cards .card').first().click();
    await page.waitForSelector('#detail [aria-pressed=true].selection-toggle');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !history.state?.holocaCardModal);
    await page.goto(site + 'decks.html');
    await page.locator('.deck-entry .selection-toggle').first().click();
    await checkWidth();
    await page.locator('.deck-entry .deck-row').first().click();
    await page.waitForSelector('.deck-intro-actions [aria-pressed=true]');
    await page.click('#open-account');
    await page.click('.account-profile');
    await page.waitForSelector('#choose-oshi:enabled');
    await page.click('#choose-oshi');
    await page.fill('#member-search', '스바루');
    await page.locator('#members button').first().click();
    await page.fill('#member-search', '소라');
    await page.locator('#members button').first().click();
    await page.click('#done');
    await page.reload();
    await page.waitForSelector('#oshi-decks .profile-row');
    await checkWidth();
    assert.equal(await page.locator('#my-oshi button').count(), 2);
    assert.equal(await page.locator('#my-cards button').count(), 1);
    assert.equal(await page.locator('#my-decks button').count(), 1);
    await page.click('#my-decks button');
    await page.click('#my-cards button');
    await page.reload();
    await page.waitForSelector('#choose-oshi:enabled');
    assert.equal(await page.locator('#my-cards button,#my-decks button').count(), 0);
    const remote = new Set(['deck:ZUA9A']);
    await page.route('http://127.0.0.1:8787/**', route => {
      const req = route.request();
      const headers = { 'access-control-allow-origin': site.slice(0,-1),
        'access-control-allow-methods': 'GET,PUT,DELETE,OPTIONS', 'access-control-allow-headers': 'Authorization,Content-Type' };
      if (req.method() === 'PUT') for (const item of req.postDataJSON().items) remote.add(item);
      if (req.method() === 'DELETE') for (const item of req.postDataJSON().items) remote.delete(item);
      return route.fulfill({ headers, json: { items: [...remote], venues: [], decks: [] } });
    });
    const key = 'holoca.sync.session.http://127.0.0.1:8787';
    await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ token:'test', sessionId:'s', userId:'u' })), key);
    await page.reload();
    await page.waitForSelector('#my-decks button:enabled');
    assert.equal(await page.locator('#my-oshi button').count(), 0);
    await page.click('#copy-guest');
    await page.waitForSelector('#my-oshi button:enabled');
    assert.equal(remote.size, 3);
    await page.evaluate(key => localStorage.removeItem(key), key);
    await page.reload();
    await page.waitForSelector('#my-oshi button:enabled');
    assert.equal(await page.locator('#my-decks button').count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS', width);
    await page.close();
  }
} finally { await browser.close(); }
