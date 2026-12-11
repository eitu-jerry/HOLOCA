import test from 'node:test';
import assert from 'node:assert/strict';
import { publicConfig, workerConfig } from '../scripts/configure-sync.mjs';

test('Pages defaults to guest mode and emits only public settings', () => {
  assert.deepEqual(publicConfig({}), { url: '', siteKey: '' });
  const url = 'https://holoca-sync.example.workers.dev';
  assert.deepEqual(
    publicConfig({ SYNC_API_URL: url + '/', TURNSTILE_SITE_KEY: 'x', CLOUDFLARE_API_TOKEN: 'private' }),
    { url, siteKey: 'x' }
  );
  for (const bad of ['http://example.org', 'https://key@example.org', 'https://example.org/?token=secret']) {
    assert.throws(() => publicConfig({ SYNC_API_URL: bad }));
  }
});

test('Worker deploy requires a real D1 binding and keeps CORS scoped to the Pages origin', () => {
  assert.throws(() => workerConfig({}));
  assert.throws(() => workerConfig({ D1_DATABASE_ID: '00000000-0000-0000-0000-000000000000' }));
  const id = crypto.randomUUID();
  const config = workerConfig({ D1_DATABASE_ID: id });
  assert.equal(config.d1_databases[0].database_id, id);
  assert.equal(config.vars.ALLOWED_ORIGIN, 'https://eitu-jerry.github.io');
  assert.equal(config.d1_databases[0].binding, 'DB');
});
