import assert from 'node:assert/strict';
import test from 'node:test';
import { pairingURL, takePairingTicket } from '../account.mjs';

const ticket = 'f87JkIA_d9-Lfe7LFtvTk_b-Rc760NnP';
const page = 'https://example.github.io/HOLOCA/deck-builder.html';

function browserAt(href) {
  const location = new URL(href);
  const history = {
    state: { saved: true },
    replaceState(state, title, url) {
      assert.deepEqual(state, { saved: true });
      location.href = new URL(url, location);
    },
  };
  return { location, history };
}

test('pairing QR only contains a ticket in the fragment and stays within the Pages project', () => {
  const url = pairingURL(page + '?deck=private#main-content', ticket);
  assert.equal(url, page + '#pair=' + ticket);
  const browser = browserAt(url);
  assert.equal(takePairingTicket(browser), ticket);
  assert.equal(browser.location.href, page);
  assert.equal(takePairingTicket(browser), null);
});

test('unrelated navigation is preserved and ambiguous pairing fragments are scrubbed and rejected', () => {
  const browser = browserAt(page + '?deck=42#main-content');
  assert.equal(takePairingTicket(browser), null);
  assert.equal(browser.location.href, page + '?deck=42#main-content');
  for (const hash of ['#pair=', '#pair=too-short', '#pair=bad%20ticket', '#pair=x&pair=y']) {
    browser.location.hash = hash;
    assert.equal(takePairingTicket(browser), null);
    assert.equal(browser.location.href, page + '?deck=42');
  }
});

test('each page offers one optional account entry in its masthead', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const page of ['index', 'decks', 'deck', 'deck-builder', 'news', 'events', 'rules', 'my', 'collection', 'records']) {
    const html = await readFile(new URL('../' + page + '.html', import.meta.url), 'utf8');
    assert.equal(html.match(/id="open-account"/g)?.length, 1, page);
    assert.ok(html.split('</header>')[0].includes('id="open-account"'), page);
    assert.ok(html.includes('./account.css'), page);
    assert.equal(html.includes('./site-account.mjs'), page !== 'deck-builder', page);
  }
});
