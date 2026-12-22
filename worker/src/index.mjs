const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const groups = ['oshi_cards', 'main_deck', 'cheer_deck'];
const deckFields = ['id', 'name', 'sourceCode', 'printings', ...groups];
const maxDecks = 100;
const maxBytes = 64 * 1024;
const sessionLifetime = 90 * 24 * 60 * 60_000;
const sessionError = '기기 연결이 만료되었거나 해제되었습니다. 개인 코드로 다시 연결해 주세요.';

function fail(status, error) {
  throw Response.json({ error }, { status });
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function readBody(request) {
  if (!request.body || !/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type'))) {
    fail(400, 'JSON 형식으로 보내 주세요.');
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, text = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      void reader.cancel();
      fail(413, '요청 크기는 64KB 이하여야 합니다.');
    }
    text += decoder.decode(value, { stream: true });
  }
  let body;
  try { body = JSON.parse(text + decoder.decode()); } catch { /* handled below */ }
  if (!record(body)) fail(400, '입력 형식을 확인해 주세요.');
  return body;
}

function validDeck(deck, id) {
  if (!record(deck) || deck.id !== id || typeof deck.name !== 'string' || deck.name.length > 80 ||
      Object.keys(deck).some((key) => !deckFields.includes(key))) return false;
  if ('sourceCode' in deck && (typeof deck.sourceCode !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(deck.sourceCode))) return false;
  if ('printings' in deck && (!record(deck.printings) || Object.keys(deck.printings).some((key) => !groups.includes(key)))) return false;

  let remaining = 1000;
  for (const group of groups) {
    const cards = deck[group];
    if (!record(cards)) return false;
    for (const [number, count] of Object.entries(cards)) {
      if (number.length > 32 || !/^h[A-Z]+\d*-\d+$/.test(number) || !Number.isSafeInteger(count) || count <= 0) return false;
      remaining -= count;
      if (remaining < 0) return false;
    }
    const printings = deck.printings?.[group];
    if (printings === undefined) continue;
    if (!record(printings)) return false;
    for (const [number, variants] of Object.entries(printings)) {
      if (!Object.hasOwn(cards, number) || !record(variants)) return false;
      let copies = cards[number];
      for (const [key, count] of Object.entries(variants)) {
        if (!/^[\w./:%-]{1,160}$/.test(key) || key in Object.prototype ||
            !Number.isSafeInteger(count) || count <= 0 || count > copies) return false;
        copies -= count;
      }
    }
  }
  return true;
}

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => alphabet[b % 32]).join('');
}

function secret(bytes) {
  const random = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...random)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function hash(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

async function checkTurnstile(env, response) {
  if (!env.TURNSTILE_SECRET) return;
  const message = '보안 확인을 다시 진행해 주세요.';
  if (typeof response !== 'string' || !response || response.length > 2048) fail(403, message);
  const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response }),
  });
  const data = await result.json();
  if (!result.ok || !data.success || data.hostname !== new URL(env.ALLOWED_ORIGIN).hostname) fail(403, message);
}

async function issueSession(db, path, { device, ...body }) {
  if (typeof device !== 'string' || !device.trim() || device.length > 80) fail(400, '기기 이름을 확인해 주세요.');
  const sessionId = crypto.randomUUID();
  const token = secret(32);
  const now = Date.now();
  const params = [sessionId, await hash(token), device.trim(), now];
  const insert = 'INSERT INTO sessions (id, token_hash, device, created_at, user_id) ';
  if (path === '/pair/redeem') {
    if (typeof body.ticket !== 'string' || !/^[\w-]{32}$/.test(body.ticket)) fail(400, '연결 링크를 확인해 주세요.');
    const ticketHash = await hash(body.ticket);
    // Creating the session and consuming the ticket must be one D1 transaction.
    const [created] = await db.batch([
      db.prepare(insert + `SELECT ?, ?, ?, ?, s.user_id FROM pairs p JOIN sessions s ON s.id = p.session_id
        WHERE p.ticket_hash = ? AND p.expires_at > ? AND s.created_at > ? RETURNING user_id`)
        .bind(...params, ticketHash, now, now - sessionLifetime),
      db.prepare('DELETE FROM pairs WHERE ticket_hash = ?').bind(ticketHash),
    ]);
    const userId = created.results[0]?.user_id;
    if (!userId) fail(401, '이미 사용했거나 만료된 링크입니다. 새 QR 코드를 만들어 주세요.');
    return { token, userId, sessionId };
  }

  const code = path === '/login'
    ? (typeof body.code === 'string' ? body.code.toUpperCase().replace(/[-\s]/g, '') : '')
    : randomCode();
  if (!/^[A-HJ-NP-Z2-9]{16}$/.test(code)) fail(400, '개인 코드 16자리를 확인해 주세요.');
  const codeHash = await hash(code);
  const statements = [];
  if (path === '/register') {
    statements.push(db.prepare('INSERT INTO users (id, code_hash) VALUES (?, ?)').bind(crypto.randomUUID(), codeHash));
  }
  statements.push(db.prepare(insert + 'SELECT ?, ?, ?, ?, id FROM users WHERE code_hash = ? RETURNING user_id')
    .bind(...params, codeHash));
  const created = (await db.batch(statements)).at(-1);
  const userId = created.results[0]?.user_id;
  if (!userId) fail(401, '개인 코드가 올바르지 않습니다.');
  const result = { token, userId, sessionId };
  if (path !== '/login') result.code = code.match(/.{4}/g).join('-');
  return result;
}

async function rotateCode(db, sessionId, token) {
  const code = randomCode();
  const codeHash = await hash(code);
  const cutoff = Date.now() - sessionLifetime;
  // Preserve the caller's credentials so a lost response can be retried. Check the
  // session again inside the batch in case a different device has just revoked it.
  const owner = '(SELECT user_id FROM sessions WHERE id = ? AND created_at > ?)';
  const [updated] = await db.batch([
    db.prepare(`UPDATE users SET code_hash = ? WHERE id = ${owner} RETURNING id`)
      .bind(codeHash, sessionId, cutoff),
    db.prepare(`DELETE FROM sessions WHERE user_id = ${owner} AND id <> ?`)
      .bind(sessionId, cutoff, sessionId),
    // Tickets from the other sessions are removed by ON DELETE CASCADE.
    db.prepare('DELETE FROM pairs WHERE session_id IN (SELECT id FROM sessions WHERE id = ? AND created_at > ?)')
      .bind(sessionId, cutoff),
  ]);
  const userId = updated.results[0]?.id;
  if (!userId) fail(401, sessionError);
  return { token, userId, sessionId, code: code.match(/.{4}/g).join('-') };
}

function deckRow(row) {
  return { deck: JSON.parse(row.payload), version: row.version };
}

async function writeDeck(db, sessionId, id, method, { deck, version }) {
  if (!Number.isSafeInteger(version) || version < 0) fail(400, '덱의 저장 버전을 확인해 주세요.');
  const deleting = method === 'DELETE';
  if (!deleting && !validDeck(deck, id)) fail(400, '덱 이름과 카드 목록을 확인해 주세요.');
  const payload = deleting ? null : JSON.stringify(deck);
  const create = !deleting && version === 0;
  // A slow request may outlive its session. Resolve ownership at the time of the write.
  const cutoff = Date.now() - sessionLifetime;
  const write = create
    ? db.prepare(`INSERT INTO decks (user_id, id, payload, version)
        SELECT s.user_id, ?, ?, 1 FROM sessions s WHERE s.id = ? AND s.created_at > ?
        AND (SELECT count(*) FROM decks WHERE user_id = s.user_id AND payload IS NOT NULL) < ?
        ON CONFLICT (user_id, id) DO NOTHING`).bind(id, payload, sessionId, cutoff, maxDecks)
    : db.prepare(`UPDATE decks SET payload = ?, version = version + 1
        WHERE user_id = (SELECT user_id FROM sessions WHERE id = ? AND created_at > ?)
        AND id = ? AND version = ? AND payload IS NOT NULL`).bind(payload, sessionId, cutoff, id, version);
  const { meta } = await write.run();
  if (meta.changes) return deleting ? { ok: true } : { deck, version: version + 1 };
  const row = await db.prepare(`SELECT d.payload, d.version FROM sessions s
    LEFT JOIN decks d ON d.user_id = s.user_id AND d.id = ? WHERE s.id = ? AND s.created_at > ?`)
    .bind(id, sessionId, cutoff).first();
  if (!row) fail(401, sessionError);
  if (create && row.version === null) fail(422, '계정에는 덱을 최대 100개까지 저장할 수 있습니다.');
  return Response.json({ current: row.payload ? deckRow(row) : null }, { status: 409 });
}

async function tournamentRecords(db, session, request) {
  const owner = '(SELECT user_id FROM sessions WHERE id = ? AND created_at > ?)';
  if (request.method === 'GET') {
    const { results } = await db.prepare(`SELECT payload, version FROM tournament_records WHERE user_id = ${owner}`)
      .bind(session.id, Date.now() - sessionLifetime).all();
    return { rows: results.map(row => ({ ...JSON.parse(row.payload), version: row.version })) };
  }
  const { entry, id, version } = await readBody(request);
  const validId = value => typeof value === 'string' && /^[\w-]{1,100}$/.test(value);
  if (version !== '' && !validId(version)) fail(400, '저장 버전을 확인해 주세요.');
  const conflict = '다른 기기에서 변경된 기록입니다. 최신 목록을 확인해 주세요.';
  if (request.method === 'DELETE') {
    if (!validId(id) || !version) fail(400, '삭제할 기록을 확인해 주세요.');
    const { meta } = await db.prepare(`DELETE FROM tournament_records WHERE user_id = ${owner} AND id = ? AND version = ?`)
      .bind(session.id, Date.now() - sessionLifetime, id, version).run();
    if (!meta.changes) fail(409, conflict);
    return { ok: true };
  }
  const text = (v, n) => typeof v === 'string' && v.length <= n;
  if (!record(entry) || !validId(entry.id) || !text(entry.shop,200) || !entry.shop.trim() ||
      !['monthly','casual','other'].includes(entry.kind) || !text(entry.startsAt,32) ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+09:00$/.test(entry.startsAt) || !Number.isFinite(Date.parse(entry.startsAt)) ||
      !text(entry.url,300) || (entry.url && !/^https:\/\/www\.en\.bushi-navi\.com\/event\?organizerId=\d+&seriesId=\d+#detail$/.test(entry.url)) ||
      !text(entry.deck,100) || !text(entry.note,1000) || typeof entry.played !== 'boolean' ||
      !Array.isArray(entry.rounds) || entry.rounds.length > 32 || (!entry.played && entry.rounds.length) ||
      entry.rounds.some(r => !record(r) || !text(r.opponent,80) || !['win','loss','draw'].includes(r.result) || Object.keys(r).length !== 2) ||
      Object.keys(entry).length !== 9) fail(400, '대회 정보와 라운드 결과를 확인해 주세요.');
  const next = crypto.randomUUID();
  const cutoff = Date.now() - sessionLifetime;
  const stmt = version
    ? db.prepare(`UPDATE tournament_records SET payload = ?, version = ? WHERE user_id = ${owner} AND id = ? AND version = ?`)
      .bind(JSON.stringify(entry), next, session.id, cutoff, entry.id, version)
    : db.prepare(`INSERT INTO tournament_records (user_id, id, payload, version)
       SELECT user_id, ?, ?, ? FROM sessions WHERE id = ? AND created_at > ?
       ON CONFLICT(user_id,id) DO NOTHING`).bind(entry.id, JSON.stringify(entry), next, session.id, cutoff);
  const { meta } = await stmt.run();
  if (!meta.changes) fail(409, conflict);
  return { ...entry, version: next };
}

async function route(request, env) {
  const { pathname: path } = new URL(request.url);
  const { method } = request;
  const db = env.DB;
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (method === 'POST' && ['/register', '/login', '/pair/redeem'].includes(path)) {
    const key = request.headers.get('CF-Connecting-IP') ?? 'local';
    const { success } = await env.AUTH_LIMIT.limit({ key });
    if (!success) fail(429, '요청이 많습니다. 잠시 후 다시 시도해 주세요.');
    const body = await readBody(request);
    if (path !== '/pair/redeem') await checkTurnstile(env, body.turnstile);
    return issueSession(db, path, body);
  }

  const token = request.headers.get('Authorization')?.match(/^Bearer ([\w-]{43})$/i)?.[1];
  if (!token) fail(401, sessionError);
  const cutoff = Date.now() - sessionLifetime;
  const session = await db.prepare('SELECT id, user_id FROM sessions WHERE token_hash = ? AND created_at > ?')
    .bind(await hash(token), cutoff).first();
  if (!session) fail(401, sessionError);
  const userId = session.user_id;
  if (method === 'POST' && path === '/rotate') {
    await readBody(request);
    return rotateCode(db, session.id, token);
  }
  if (method === 'POST' && path === '/pair') {
    const ticket = secret(24);
    const now = Date.now();
    const expiresAt = now + 5 * 60_000;
    const [, created] = await db.batch([
      db.prepare('DELETE FROM pairs WHERE expires_at <= ?').bind(now),
      db.prepare(`INSERT INTO pairs (ticket_hash, session_id, expires_at)
        SELECT ?, id, ? FROM sessions WHERE id = ? AND created_at > ? RETURNING session_id`)
        .bind(await hash(ticket), expiresAt, session.id, now - sessionLifetime),
    ]);
    if (!created.results.length) fail(401, sessionError);
    return { ticket, expiresAt };
  }
  if (method === 'GET' && path === '/sessions') {
    const { results } = await db.prepare(`SELECT id, device, created_at AS createdAt FROM sessions
      WHERE user_id = ? AND created_at > ? ORDER BY created_at DESC`).bind(userId, cutoff).all();
    return { sessions: results };
  }
  const sessionId = path.match(/^\/sessions\/([\w-]{1,64})$/)?.[1];
  if (method === 'DELETE' && sessionId) {
    const { meta } = await db.prepare('DELETE FROM sessions WHERE user_id = ? AND id = ?').bind(userId, sessionId).run();
    if (!meta.changes) fail(404, '연결된 기기를 찾지 못했습니다.');
    return { ok: true };
  }
  if (path === '/records' && ['GET','PUT','DELETE'].includes(method)) return tournamentRecords(db, session, request);
  if (path === '/collection' && ['GET', 'PUT'].includes(method)) {
    if (method === 'PUT') {
      const { changes } = await readBody(request);
      const patch = {}, expected = {};
      if (!Array.isArray(changes) || !changes.length || changes.length > 500)
        fail(400, '저장할 카드 수를 확인해 주세요.');
      for (const change of changes) {
        if (!Array.isArray(change) || change.length !== 3) fail(400, '잘못된 수량 변경입니다.');
        const [key, before, after] = change;
        if (typeof key !== 'string' || !/^(own:h[A-Z]{1,8}\d{0,5}-\d{1,6}:[\w-]{1,100}|wish:h[A-Z]{1,8}\d{0,5}-\d{1,6})$/.test(key) ||
            Object.hasOwn(patch, key) || ![before, after].every(n => Number.isInteger(n) && n >= 0 && n <= 1000))
          fail(400, '카드 번호와 수량을 확인해 주세요.');
        expected[key] = before;
        patch[key] = after || null;
      }
      // Compare only the edited quantities and apply the entire patch atomically.
      const row = await db.prepare(`INSERT INTO collection (user_id, counts)
        SELECT s.user_id, json_patch(coalesce(c.counts, '{}'), ?)
        FROM sessions s LEFT JOIN collection c ON c.user_id = s.user_id
        WHERE s.id = ? AND s.created_at > ?
        AND NOT EXISTS (SELECT 1 FROM json_each(?) e
          WHERE coalesce(json_extract(c.counts, '$.' || e.key), 0) <> e.value)
        AND length(json_patch(coalesce(c.counts, '{}'), ?)) <= 512000
        ON CONFLICT(user_id) DO UPDATE SET counts = excluded.counts RETURNING counts`)
        .bind(JSON.stringify(patch), session.id, Date.now() - sessionLifetime, JSON.stringify(expected), JSON.stringify(patch)).first();
      if (!row) fail(409, '수량이 변경됐거나 저장 공간이 부족합니다. 목록을 새로고침해 주세요.');
      return { counts: JSON.parse(row.counts) };
    }
    const row = await db.prepare('SELECT counts FROM collection WHERE user_id = ?').bind(userId).first();
    return { counts: row ? JSON.parse(row.counts) : {} };
  }
  if (path === '/selections' && ['GET', 'PUT', 'DELETE'].includes(method)) {
    if (method !== 'GET') {
      const { items } = await readBody(request);
      if (!Array.isArray(items) || !items.length || items.length > 500 ||
          items.some(item => typeof item !== 'string' || !/^(oshi|card|deck):\S.{0,199}$/u.test(item) ||
            item.includes('\0') || item !== item.trim())) fail(400, '저장할 항목을 확인해 주세요.');
      const values = JSON.stringify([...new Set(items)]);
      const cutoff = Date.now() - sessionLifetime;
      if (method === 'DELETE') {
        await db.prepare(`DELETE FROM selections WHERE user_id =
          (SELECT user_id FROM sessions WHERE id = ? AND created_at > ?)
          AND item IN (SELECT value FROM json_each(?))`).bind(session.id, cutoff, values).run();
      } else {
        await db.prepare(`INSERT OR IGNORE INTO selections (user_id, item)
          SELECT s.user_id, j.value FROM sessions s, json_each(?) j
          WHERE s.id = ? AND s.created_at > ? AND
          (SELECT count(*) FROM (SELECT item FROM selections WHERE user_id = ?
            UNION SELECT value FROM json_each(?))) <= 5000`)
          .bind(values, session.id, cutoff, userId, values).run();
      }
    }
    const { results } = await db.prepare(`SELECT item FROM selections WHERE user_id =
      (SELECT user_id FROM sessions WHERE id = ? AND created_at > ?) ORDER BY rowid`)
      .bind(session.id, Date.now() - sessionLifetime).all();
    return { items: results.map(row => row.item) };
  }
  if (path === '/venues' && ['GET', 'PUT', 'DELETE'].includes(method)) {
    if (method !== 'GET') {
      const body = await readBody(request);
      const names = method === 'PUT' ? body.venues : [body.venue];
      if (!Array.isArray(names) || !names.length || names.length > 500 ||
          names.some(name => typeof name !== 'string' || !name.trim() || name.length > 200 || name.includes('\0'))) {
        fail(400, '대회장 이름을 확인해 주세요.');
      }
      const venues = [...new Set(names.map(name => name.trim().normalize().replace(/\s+/gu, ' ')))];
      if (method === 'DELETE') {
        await db.prepare(`DELETE FROM venue_favorites WHERE venue = ? AND user_id =
          (SELECT user_id FROM sessions WHERE id = ? AND created_at > ?)`)
          .bind(venues[0], session.id, Date.now() - sessionLifetime).run();
      } else {
        await db.prepare(`INSERT OR IGNORE INTO venue_favorites (user_id, venue)
          SELECT s.user_id, j.value FROM sessions s, json_each(?) j
          WHERE s.id = ? AND s.created_at > ?
          AND (SELECT count(*) FROM (
            SELECT venue FROM venue_favorites WHERE user_id = ?
            UNION SELECT value FROM json_each(?)
          )) <= 500`)
          .bind(JSON.stringify(venues), session.id, Date.now() - sessionLifetime, userId, JSON.stringify(venues)).run();
        const count = await db.prepare('SELECT count(*) AS total FROM venue_favorites WHERE user_id = ? AND venue IN (SELECT value FROM json_each(?))')
          .bind(userId, JSON.stringify(venues)).first();
        if (count.total !== venues.length) fail(409, '즐겨찾기는 최대 500개까지 저장할 수 있습니다.');
      }
    }
    const { results } = await db.prepare('SELECT venue FROM venue_favorites WHERE user_id = ? ORDER BY venue')
      .bind(userId).all();
    return { venues: results.map(row => row.venue) };
  }
  if (method === 'GET' && path === '/decks') {
    const { results } = await db.prepare('SELECT payload, version FROM decks WHERE user_id = ? AND payload IS NOT NULL ORDER BY rowid')
      .bind(userId).all();
    return { decks: results.map(deckRow) };
  }
  const deckId = path.match(/^\/decks\/([\w-]{1,64})$/)?.[1];
  if (deckId && (method === 'PUT' || method === 'DELETE')) {
    return writeDeck(db, session.id, deckId, method, await readBody(request));
  }
  fail(404, '요청한 항목을 찾지 못했습니다.');
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    let response;
    try {
      if (origin && origin !== env.ALLOWED_ORIGIN) fail(403, '허용되지 않은 사이트입니다.');
      const result = await route(request, env);
      response = result instanceof Response ? result : Response.json(result);
    } catch (error) {
      response = error instanceof Response ? error : Response.json({ error: '서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.' }, { status: 500 });
    }
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Vary', 'Origin');
    if (origin && origin === env.ALLOWED_ORIGIN) {
      response.headers.set('Access-Control-Allow-Origin', origin);
      response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      response.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      if (request.method === 'OPTIONS') response.headers.set('Access-Control-Max-Age', '600');
    }
    return response;
  },
};
