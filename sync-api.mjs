const device = () => {
  const ua = globalThis.navigator?.userAgent ?? '';
  const system = /iPhone|iPad|Android|Windows|Macintosh|Linux/.exec(ua)?.[0] ?? '기기';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome|CriOS/.test(ua)
      ? 'Chrome'
      : /Firefox|FxiOS/.test(ua)
        ? 'Firefox'
        : /Safari/.test(ua)
          ? 'Safari'
          : '웹';
  return system + ' · ' + browser;
};

function apiError(status, data) {
  const messages = {
    400: '입력 내용을 확인해 주세요.',
    401: '개인 코드 또는 연결이 유효하지 않습니다. 내 HOLOCA에서 다시 연결해 주세요.',
    403: '인증을 확인할 수 없습니다. 다시 시도해 주세요.',
    404: '항목을 찾지 못했습니다.',
    409: '다른 기기에서 변경된 덱입니다.',
    410: '연결 시간이 지났습니다. 새 QR 코드를 만들어 주세요.',
    413: '덱 데이터의 크기가 너무 큽니다.',
    429: '요청이 많습니다. 잠시 후 다시 시도해 주세요.',
  };
  const message = /[가-힣]/u.test(data.error) ? data.error : messages[status];
  return Object.assign(new Error(message || '동기화 서버에 연결할 수 없습니다. 다시 시도해 주세요.'), {
    status,
    current: data.current,
  });
}

export class SyncApi {
  constructor({ url, siteKey = '', storage, request = fetch }) {
    this.url = url.replace(/\/$/, '');
    this.siteKey = siteKey;
    this.configured = Boolean(this.url);
    this.key = 'holoca.sync.session.' + this.url;
    this.request = request;
    this.session = null;
    try {
      this.storage = storage ?? globalThis.localStorage;
      this.restoreSession();
    } catch {
      /* The editor can still work in memory. */
    }
  }

  restoreSession() {
    if (!this.configured || !this.storage) return false;
    let saved;
    try {
      saved = JSON.parse(this.storage.getItem(this.key));
    } catch {
      return false;
    }
    const next = saved?.token && saved.userId && saved.sessionId ? saved : null;
    if (JSON.stringify(next) === JSON.stringify(this.session)) return false;
    this.session = next;
    return true;
  }

  async call(path, method = 'GET', body, authenticated = true) {
    if (!this.configured) throw new Error('동기화 서버가 설정되지 않았습니다.');
    const { request, session } = this;
    const headers = {};
    if (authenticated) {
      if (!this.session) throw apiError(401, {});
      headers.Authorization = 'Bearer ' + this.session.token;
    }
    if (body) headers['Content-Type'] = 'application/json';
    let response, data;
    try {
      response = await request(this.url + path, {
        method,
        headers,
        body: JSON.stringify(body),
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(15000),
      });
      data = await response.json();
    } catch {
      throw apiError(0, {});
    }
    if (authenticated && response.status === 401 && session === this.session) {
      this.forget();
      this.onExpired?.();
    }
    if (!response.ok) throw apiError(response.status, data);
    return data;
  }

  async connect(path, fields) {
    const result = await this.call(path, 'POST', { device: device(), ...fields }, path === '/rotate');
    const { token, userId, sessionId } = result;
    if (!token || !userId || !sessionId) throw apiError(0, {});
    this.session = { token, userId, sessionId };
    try {
      this.storage.setItem(this.key, JSON.stringify(this.session));
    } catch {
      /* Still show the recovery code if persistence is unavailable. */
    }
    return result;
  }

  register(turnstile) {
    return this.connect('/register', { turnstile });
  }
  login(code, turnstile) {
    return this.connect('/login', { code, turnstile });
  }
  redeem(ticket) {
    return this.connect('/pair/redeem', { ticket });
  }
  rotate() {
    return this.connect('/rotate', {});
  }
  pair() {
    return this.call('/pair', 'POST', {});
  }
  sessions() {
    return this.call('/sessions');
  }
  async revoke(id) {
    await this.call('/sessions/' + encodeURIComponent(id), 'DELETE');
    if (this.session?.sessionId === id) this.forget();
  }

  forget() {
    if (!this.session) return;
    const { userId: id, sessionId } = this.session;
    this.session = null;
    try {
      const latest = JSON.parse(this.storage.getItem(this.key));
      if (latest?.sessionId === sessionId) this.storage.removeItem(this.key);
      else if (latest?.userId === id) return;
      this.storage.removeItem('holoca.sync.decks.' + id);
      this.storage.removeItem('holoca.sync.last.' + id);
    } catch {
      /* No storage available. */
    }
  }

  list() {
    return this.call('/decks');
  }
  put(deck, version) {
    return this.call('/decks/' + encodeURIComponent(deck.id), 'PUT', { deck, version });
  }
  remove(id, version) {
    return this.call('/decks/' + encodeURIComponent(id), 'DELETE', { version });
  }
}
