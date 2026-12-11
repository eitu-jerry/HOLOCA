import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const manifestURL = new URL('manifest.webmanifest', root);

function checkIcon(url, size) {
  const png = readFileSync(url);
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), size);
  assert.equal(png.readUInt32BE(20), size);
}

test('every page advertises the same web app and iOS home screen icon', () => {
  for (const page of readdirSync(root).filter(name => name.endsWith('.html'))) {
    const head = readFileSync(new URL(page, root), 'utf8').split('</head>')[0];
    assert.match(head, /rel="manifest" href="\.\/manifest\.webmanifest"/, page);
    assert.match(head, /rel="apple-touch-icon"[^>]*href="\.\/icons\/apple-touch-icon\.png"/, page);
    assert.match(head, /name="apple-mobile-web-app-title" content="HOLOCA"/, page);
  }
  checkIcon(new URL('icons/apple-touch-icon.png', root), 180);
});

test('standalone app starts at the library and stays within the Pages project', () => {
  assert.ok(existsSync(manifestURL), 'missing web app manifest');
  const manifest = JSON.parse(readFileSync(manifestURL, 'utf8'));
  const project = 'https://example.github.io/HOLOCA/';
  const base = new URL('manifest.webmanifest', project);
  assert.equal(manifest.short_name, 'HOLOCA');
  assert.equal(manifest.display, 'standalone');
  assert.equal(new URL(manifest.start_url, base).href, project);
  assert.equal(new URL(manifest.scope, base).href, project);
  for (const [size, purpose] of [[192, 'any'], [512, 'any'], [512, 'maskable']]) {
    const icon = manifest.icons.find(item => item.sizes === `${size}x${size}` && (item.purpose ?? 'any') === purpose);
    assert.ok(icon, `missing ${size}px ${purpose} app icon`);
    assert.equal(icon.type, 'image/png');
    assert.ok(new URL(icon.src, base).href.startsWith(project));
    checkIcon(new URL(icon.src, manifestURL), size);
  }
});
