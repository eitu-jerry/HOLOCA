import { collection, connectCollection } from './collection-store.mjs';
import { connectSelections, sessionChanged } from './selection-ui.mjs';
import { VenueFavorites, guestKey } from './venue-favorites.mjs';

export function pairingURL(href, ticket) {
  const url = new URL('./deck-builder.html', href);
  url.hash = new URLSearchParams({ pair: ticket });
  return url.href;
}

export function takePairingTicket({ location, history }) {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has('pair')) return null;
  history.replaceState(history.state, '', location.pathname + location.search);
  const ticket = params.get('pair');
  return params.size === 1 && /^[a-zA-Z0-9_-]{32}$/.test(ticket) ? ticket : null;
}

// Clear the fragment before the deck catalog loads or any verification script runs.
let incomingTicket = typeof window === 'undefined' ? null : takePairingTicket(window);

function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function actions(...buttons) {
  const row = element('div', '', 'account-actions');
  row.append(...buttons);
  return row;
}

function downloadCode(code) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 440;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f2ead8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#172b28';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText('HOLOCA  /  개인 코드', 68, 95);
  ctx.font = 'bold 74px monospace';
  ctx.fillText(code, 68, 240, 944);
  ctx.font = '32px sans-serif';
  ctx.fillText('이 코드로 계정에 접근할 수 있습니다. 다른 사람과 공유하지 마세요.', 68, 360, 944);
  const link = document.createElement('a');
  link.download = 'HOLOCA-code.png';
  link.href = canvas.toDataURL();
  link.click();
}

async function pairingQR(ticket) {
  const { default: QRCode } = await import('./vendor/qrcode.mjs');
  const qr = new QRCode(0, 0); // Automatic version, medium error correction.
  qr.addData(pairingURL(location.href, ticket));
  qr.make();
  const canvas = element('canvas', '', 'account-qr');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '다른 기기의 카메라로 스캔할 일회용 연결 QR 코드');
  const size = qr.getModuleCount();
  const scale = 8;
  canvas.width = canvas.height = (size + 8) * scale;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (qr.isDark(y, x)) ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
    }
  }
  return canvas;
}

let turnstileReady;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  return turnstileReady ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      script.remove();
      turnstileReady = null;
      reject(new Error('보안 확인을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.'));
    };
    document.head.append(script);
  });
}

export function mountAccount({ api, button, beforeChange = () => true, onChange = () => {}, onSessionChange = onChange, importLocal, localCount = () => 0 }) {
  connectCollection(api);
  connectSelections(api);
  const favorites = new VenueFavorites(api);
  const dialog = element('dialog');
  dialog.id = 'account-dialog';
  dialog.setAttribute('aria-labelledby', 'account-title');
  dialog.setAttribute('closedby', 'closerequest');
  const top = element('div', '', 'dialog-top');
  const title = element('h2');
  title.id = 'account-title';
  title.tabIndex = -1;
  const close = element('button', '닫기', 'secondary');
  const body = element('div', '', 'account-body');
  const message = element('p', '', 'account-message');
  message.setAttribute('role', 'status');
  const error = element('p', '', 'account-error');
  error.setAttribute('role', 'alert');
  top.append(title, close);
  dialog.append(top, body, message, error);
  document.body.append(dialog);
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', dialog.id);
  let busy = false;
  let backupPending = false;
  let widget;
  let expiryTimer;

  const onExpired = api.onExpired;
  api.onExpired = () => {
    onExpired?.();
    updateButton();
  };

  let activeSession = api.session;
  function updateButton() {
    if (api.session !== activeSession) {
      activeSession = api.session;
      window.dispatchEvent(new Event('holoca-session'));
    }
    collection.sessionChanged();
    sessionChanged();
    if (favorites.owner !== api.session) favorites.dispatchEvent(new Event('sessionchange'));
    button.textContent = '내 HOLOCA';
    button.dataset.connected = String(Boolean(api.session));
    button.title = api.session ? '즐겨찾기와 연결된 기기 관리' : '즐겨찾기 관리 및 개인 코드 로그인';
  }

  function clear() {
    if (widget != null) window.turnstile.remove(widget);
    widget = undefined;
    clearTimeout(expiryTimer);
    backupPending = false;
    body.replaceChildren();
    message.textContent = error.textContent = '';
  }

  function show(heading, ...content) {
    clear();
    title.textContent = heading;
    body.append(...content);
    dialog.scrollTop = 0;
    title.focus({ preventScroll: true });
  }

  function requestClose() {
    if (busy) return;
    if (backupPending && !confirm('개인 코드는 다시 표시되지 않습니다. 코드를 보관하셨나요?')) return;
    clear();
    dialog.close();
  }

  close.onclick = requestClose;
  dialog.oncancel = event => {
    event.preventDefault();
    requestClose();
  };
  window.addEventListener('beforeunload', event => {
    if (backupPending) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  window.addEventListener('pagehide', () => {
    if (dialog.open) {
      clear();
      dialog.close();
    }
  });

  async function run(task, trigger) {
    if (busy) return;
    busy = true;
    dialog.setAttribute('aria-busy', 'true');
    const wasConnected = Boolean(api.session);
    close.disabled = trigger.disabled = true;
    error.textContent = message.textContent = '';
    try {
      await task();
    } catch (cause) {
      if (cause.status === 401 && wasConnected && !backupPending) {
        show('기기 연결 만료', element('p', '이 브라우저의 연결 정보를 지운 뒤 개인 코드로 다시 연결해 주세요.'),
          action('이 기기 연결 정보 지우기', forget, true));
      }
      error.textContent = cause.message || '처리하지 못했습니다. 다시 시도해 주세요.';
      if (widget != null) window.turnstile.reset(widget);
    } finally {
      busy = false;
      close.disabled = trigger.disabled = false;
      dialog.removeAttribute('aria-busy');
      updateButton();
    }
  }

  function action(label, task, primary = false) {
    const control = element('button', label, primary ? 'secondary account-primary' : 'secondary');
    control.type = 'button';
    control.onclick = () => run(task, control);
    return control;
  }

  function showCode(code) {
    const value = element('code', code, 'account-code');
    value.translate = false;
    const copy = action('코드 복사', async () => {
      try {
        await navigator.clipboard.writeText(code);
        message.textContent = '개인 코드를 복사했습니다.';
      } catch {
        const selection = window.getSelection();
        selection.selectAllChildren(value);
        message.textContent = '선택된 코드를 직접 복사해 주세요.';
      }
    });
    show('개인 코드를 보관해 주세요', element('p', '이 화면을 닫으면 코드를 다시 볼 수 없습니다.'),
      value, actions(copy, action('이미지 저장', () => downloadCode(code))),
      element('p', '코드를 아는 사람은 누구나 내 덱, 컬렉션과 개인 설정을 확인하고 변경할 수 있습니다. 안전한 곳에 보관해 주세요.', 'account-warning'),
      action('코드를 보관했습니다', home, true));
    backupPending = true;
  }

  function authenticate(mode, ticket) {
    const login = mode === 'login';
    const register = mode === 'register';
    const form = element('form');
    const input = element('input');
    if (login) {
      input.type = 'password';
      input.required = true;
      input.autocomplete = 'current-password';
      input.placeholder = 'XXXX-XXXX-XXXX-XXXX';
      const label = element('label', '개인 코드');
      label.append(input);
      form.append(label);
    }
    const challenge = element('div');
    const submit = element('button', login ? '로그인' : register ? '개인 코드 발급' : '이 기기 연결', 'secondary account-primary');
    const verify = api.siteKey && !ticket;
    if (verify) form.append(challenge);
    form.append(actions(action('취소', home), submit));
    const explanation = login ? '다른 기기에서 발급받은 개인 코드를 입력해 주세요.'
      : register ? '개인 코드와 연결된 기기를 모두 잃으면 계정 데이터를 복구할 수 없습니다. 이 기기에 저장한 덱은 로그인 후 직접 업로드할 수 있습니다.'
      : '본인의 다른 기기에서 직접 만든 QR 코드인지 확인해 주세요. 연결하면 두 기기에서 덱과 컬렉션을 함께 보고 수정할 수 있습니다.';
    show(login ? '개인 코드 로그인' : register ? '새 개인 코드 만들기' : 'QR 코드로 연결', element('p', explanation), form);
    form.onsubmit = event => {
      event.preventDefault();
      run(async () => {
        const token = verify && widget != null ? window.turnstile.getResponse(widget) : '';
        if (verify && !token) throw new Error('보안 확인을 완료해 주세요.');
        if (register) showCode((await api.register(token)).code);
        else {
          if (login) await api.login(input.value.trim(), token);
          else await api.redeem(ticket);
          home();
          message.textContent = '이 기기를 연결했습니다.';
        }
        await onChange();
      }, submit);
    };
    if (!verify) return;
    submit.disabled = true;
    loadTurnstile().then(turnstile => {
      if (!challenge.isConnected) return;
      widget = turnstile.render(challenge, {
        sitekey: api.siteKey, theme: 'dark', size: challenge.clientWidth < 300 ? 'compact' : 'normal',
        callback: () => {
          if (!challenge.isConnected) return;
          error.textContent = '';
          submit.disabled = false;
        },
        'expired-callback': () => { submit.disabled = true; },
        'error-callback': () => {
          if (!challenge.isConnected) return;
          submit.disabled = true;
          error.textContent = '보안 확인에 실패했습니다. 잠시 후 다시 시도해 주세요.';
        },
      });
    }).catch(() => {
      if (challenge.isConnected) error.textContent = '보안 확인을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.';
    });
  }

  async function pair() {
    const { ticket, expiresAt } = await api.pair();
    const canvas = await pairingQR(ticket);
    const expiry = element('p', '', 'account-expiry');
    show('다른 기기 연결', element('p', '연결할 기기의 카메라로 QR 코드를 스캔한 뒤 연결을 승인해 주세요.'),
      canvas, expiry, element('p', '한 번만 사용할 수 있습니다. QR 코드를 다른 사람에게 보여 주지 마세요.', 'account-warning'),
      actions(action('돌아가기', home), action('새 QR 코드 만들기', pair)));
    function tick() {
      const seconds = Math.ceil((expiresAt - Date.now()) / 1000);
      if (seconds <= 0) {
        canvas.remove();
        expiry.textContent = '만료되었습니다. 새 QR 코드를 만들어 주세요.';
        return;
      }
      expiry.textContent = '남은 시간 ' + Math.floor(seconds / 60) + '분 ' + seconds % 60 + '초';
      expiryTimer = setTimeout(tick, 1000);
    }
    tick();
  }

  async function devices() {
    const { sessions } = await api.sessions();
    const list = element('ul', '', 'account-devices');
    for (const session of sessions) {
      const item = element('li');
      const name = element('span', session.device);
      name.append(element('small', new Date(session.createdAt).toLocaleString('ko-KR') + ' 연결'));
      const current = session.id === api.session.sessionId;
      item.append(name, current ? element('strong', '이 기기') : action('연결 해제', async () => {
        if (!confirm('이 기기의 계정 접근 권한을 해제하시겠어요?')) return;
        await api.revoke(session.id);
        item.remove();
        message.textContent = '해당 기기의 연결을 해제했습니다.';
      }));
      list.append(item);
    }
    show('연결된 기기', list, action('돌아가기', home));
  }

  async function forget() {
    api.forget();
    home();
    await onChange();
  }

  async function logout() {
    if (!confirm('개인 코드나 다른 연결 기기가 없으면 계정 데이터를 복구할 수 없습니다. 이 기기에서 로그아웃하시겠어요?')) return;
    try {
      await api.revoke(api.session.sessionId);
    } catch (cause) {
      if (cause.status !== 401) {
        show('로그아웃 실패', element('p', '이 브라우저에서만 연결 정보를 지우면 서버에 연결 기록이 남을 수 있습니다.'),
          actions(action('돌아가기', home), action('이 기기 연결 정보 지우기', forget)));
        throw cause;
      }
      api.forget();
    }
    home();
    message.textContent = '이 기기에서 로그아웃했습니다.';
    await onChange();
  }

  async function rotate() {
    if (!confirm('기존 개인 코드는 더 이상 사용할 수 없고 다른 기기는 모두 로그아웃됩니다. 새 코드를 발급하시겠어요?')) return;
    showCode((await api.rotate()).code);
    await onChange();
  }

  function venueList() {
    const list = element('ul', '', 'account-devices venue-list');
    const note = element('p', api.session ? '연결된 기기와 동기화됩니다.' : '이 기기에만 저장됩니다.', 'account-note');
    const schedule = element('a', '대회 일정 보기', 'secondary');
    schedule.href = './events.html?favorites=1';
    show('즐겨찾기 대회장', note, list);
    for (const venue of favorites.names) {
      const row = element('li');
      const remove = action('해제', async () => {
        await favorites.set(venue, false);
        venueList();
      });
      remove.setAttribute('aria-label', venue + ' 즐겨찾기 해제');
      row.append(element('span', venue), remove);
      list.append(row);
    }
    if (!favorites.names.length) {
      list.append(element('li', '즐겨찾기한 대회장이 없습니다. 일정에서 매장 옆 ☆을 눌러 추가하세요.'));
      schedule.href = './events.html';
    }
    if (api.session && favorites.guest().some(name => !favorites.names.includes(name))) {
      body.append(action('이 기기의 즐겨찾기 복사', async () => {
        await favorites.addGuest();
        venueList();
      }));
    }
    body.append(actions(schedule, action('돌아가기', home)));
  }

  function home() {
    if (!api.configured) {
      show('내 HOLOCA', element('p', '현재 덱, 대회 기록, 컬렉션, 오시 설정과 즐겨찾기는 이 기기에만 저장됩니다. 기기 간 동기화는 아직 설정되지 않았습니다.'));
    } else if (!api.session) {
      show('내 HOLOCA', element('p', '로그인 없이 덱, 대회 기록, 컬렉션, 오시 설정과 즐겨찾기를 이 기기에 저장할 수 있습니다. 여러 기기에서 동기화하려면 개인 코드로 로그인하세요.'),
        actions(action('개인 코드 로그인', () => authenticate('login'), true), action('새 개인 코드 만들기', () => authenticate('register'))),
        element('p', '이미 연결된 기기가 있다면 해당 기기에서 ‘다른 기기 연결’을 누른 후 이 기기의 카메라로 QR 코드를 스캔해 주세요.', 'account-note'));
    } else {
      show('내 HOLOCA', element('p', '이 기기가 연결되었습니다. 덱, 대회 기록, 컬렉션, 오시 설정과 즐겨찾기를 다른 기기에서도 불러올 수 있습니다.'),
        actions(action('다른 기기 연결', pair, true), action('연결된 기기', devices)));
      const count = localCount();
      if (count) {
        body.append(element('p', '로그인 전에 이 기기에 저장한 덱 ' + count + '개가 있습니다. 업로드해도 원본은 이 기기에 남습니다.', 'account-note'),
          action('이 기기의 덱 업로드', async () => {
            if (confirm('이 기기에 저장된 덱 ' + count + '개를 계정에 업로드하시겠어요?')) message.textContent = await importLocal();
          }));
      }
      body.append(actions(action('개인 코드 재발급', rotate), action('로그아웃', logout)));
    }
    const profile = element('a', '마이페이지 →', 'secondary account-profile');
    profile.href = './my.html';
    const inventory = element('a', '컬렉션 · 위시리스트', 'secondary account-profile');
    inventory.href = './collection.html';
    body.prepend(profile, inventory, action('즐겨찾기 대회장', async () => {
      await favorites.refresh();
      venueList();
    }));
  }

  async function open(ticket) {
    if (dialog.open || !(await beforeChange())) return;
    dialog.showModal();
    if (ticket && api.configured && !api.session) authenticate('redeem', ticket);
    else {
      home();
      if (ticket && api.session) message.textContent = '이미 연결된 기기입니다. 다른 계정에 연결하려면 로그아웃한 뒤 다시 스캔해 주세요.';
    }
  }

  window.addEventListener('hashchange', () => {
    const ticket = takePairingTicket(window);
    if (ticket) open(ticket);
  });
  function syncSession() {
    if (!api.restoreSession()) return;
    clear();
    dialog.close();
    updateButton();
    onSessionChange();
  }
  window.addEventListener('storage', event => {
    if (event.key === guestKey && !api.session) {
      favorites.refresh();
      if (dialog.open && body.querySelector('.venue-list')) venueList();
    }
    if (event.key === api.key || event.key === null) syncSession();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) syncSession();
  });
  button.onclick = () => open();
  button.disabled = false;
  updateButton();
  if (incomingTicket) {
    const ticket = incomingTicket;
    incomingTicket = null;
    open(ticket);
  }
  return favorites;
}
