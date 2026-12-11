import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function publicConfig({ SYNC_API_URL = '', TURNSTILE_SITE_KEY = '' }) {
  if (!SYNC_API_URL) return { url: '', siteKey: '' };
  const url = new URL(SYNC_API_URL);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw new Error('SYNC_API_URL must be a public HTTPS origin without credentials or paths.');
  }
  return { url: url.origin, siteKey: TURNSTILE_SITE_KEY };
}

export function workerConfig({ D1_DATABASE_ID }) {
  const config = JSON.parse(readFileSync(new URL('../worker/wrangler.jsonc', import.meta.url), 'utf8'));
  const db = config.d1_databases[0];
  if (
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(D1_DATABASE_ID) ||
    D1_DATABASE_ID === db.database_id
  ) {
    throw new Error('Set the D1_DATABASE_ID repository variable to the holoca-sync database UUID.');
  }
  db.database_id = D1_DATABASE_ID;
  return config;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === 'pages') {
    writeFileSync(
      '_site/sync-config.mjs',
      'export const syncConfig = ' + JSON.stringify(publicConfig(process.env)) + ';\n'
    );
  } else if (process.argv[2] === 'worker') {
    writeFileSync('worker/wrangler.deploy.json', JSON.stringify(workerConfig(process.env), null, 2));
  } else throw new Error('Specify pages or worker.');
}
