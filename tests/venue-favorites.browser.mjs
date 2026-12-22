import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
const site = 'http://127.0.0.1:8000/';
try {
  for (const width of [320, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(5000);
    const events = ['서울점', '대전점', '서울점'].map((shop, i) => ({
      shop, kind: i === 2 ? 'casual' : 'monthly', url: 'https://example.org/',
      startsAt: '2099-01-' + ['01', '01', '15'][i] + 'T12:00:00+09:00',
    }));
    await page.route('**/data/events.json', route => route.fulfill({ json: { events } }));
    await page.goto(site + 'events.html');
    const stars = page.locator('.venue-star:visible');
    await stars.first().click();
    await page.click('#favorite-only');
    assert.equal(await stars.count(), 2);
    assert.equal(await page.locator('[aria-pressed=true].venue-star:visible').count(), 2);
    await page.selectOption('#event-kind', 'casual');
    assert.equal(await stars.count(), 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    events.length = 0;
    await page.goto(site + 'rules.html');
    await page.click('#open-account');
    await page.getByText('즐겨찾기 대회장', { exact: true }).click();
    await page.getByRole('button', { name: '서울점 즐겨찾기 해제' }).click();
    await page.getByText(/즐겨찾기한 대회장이 없습니다/).waitFor();
    await page.goto(site + 'events.html?favorites=1');
    await page.locator('#events-status').filter({ hasText: '즐겨찾기한 대회장이 없습니다' }).waitFor();
    console.log('PASS', width);
    await page.close();
  }
} finally {
  await browser.close();
}
