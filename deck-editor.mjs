import { createDeck } from './deck-builder-model.mjs?v=combined-sort';
import { DeckStorage, sameDeck } from './deck-storage.mjs';
import { SyncApi } from './sync-api.mjs';
import { syncConfig } from './sync-config.mjs';
import { mountAccount } from './account.mjs';

const byId = id => document.getElementById(id);
const fresh = () => createDeck(crypto.randomUUID());
const label = deck => deck.name.trim() || '새 덱';

function decide(title, description, actions, initialName) {
  const dialog = byId('deck-decision');
  const input = byId('decision-input');
  byId('decision-title').textContent = title;
  byId('decision-description').textContent = description;
  input.parentElement.hidden = initialName === undefined;
  input.value = initialName ?? '';
  const options = [['cancel', '취소'], ...actions];
  dialog.querySelector('.decision-actions').replaceChildren(
    ...options.map(([value, text], index) => {
      const button = document.createElement('button');
      button.className = index === options.length - 1 ? 'secondary save-primary' : 'secondary';
      button.value = value;
      button.textContent = text;
      return button;
    })
  );
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      dialog.close('save');
    }
  };
  dialog.returnValue = 'cancel';
  dialog.showModal();
  if (initialName !== undefined) {
    input.focus();
    input.select();
  }
  return new Promise(resolve =>
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true })
  );
}

export function mountEditor({ initialDeck, render, showNew }) {
  const api = new SyncApi(syncConfig);
  let store = new DeckStorage(api);
  const picker = byId('saved-decks');
  const name = byId('builder-name');
  const status = byId('save-status');
  const account = byId('open-account');
  let rows = new Map();
  let draft,
    baseline,
    dirty = false,
    busy = false,
    generation = 0;

  function replaceRows(list) {
    rows = new Map(list.map(row => [row.deck.id, row]));
  }

  function update(message, state) {
    dirty = !sameDeck(draft, baseline?.deck ?? createDeck(draft.id));
    const location = store.user ? '동기화 보관함' : '이 기기';
    status.textContent =
      message ||
      (dirty
        ? '저장하지 않은 변경사항이 있습니다.'
        : baseline
          ? location + '에 저장됨'
          : location + ' · 저장을 누르면 내 덱에 추가됩니다.');
    status.dataset.state = state || (dirty ? 'dirty' : 'clean');
    byId('save-deck').disabled = busy || !dirty;
    byId('revert-deck').disabled = busy || !dirty;
    byId('delete-deck').disabled = busy || !baseline;
    byId('save-copy').disabled = busy || (!baseline && !dirty);
    byId('new-deck').disabled = account.disabled = busy;
    picker.disabled = busy || !rows.size;
    picker.selectedOptions[0].textContent = label(draft) + (dirty ? ' *' : '');
  }

  function renderPicker() {
    const decks = Array.from(rows.values(), row => row.deck);
    if (!baseline) decks.unshift(draft);
    picker.replaceChildren(...decks.map(item => new Option(label(item), item.id)));
    picker.value = draft.id;
  }

  function open(deck) {
    baseline = rows.get(deck.id);
    draft = structuredClone(deck);
    renderPicker();
    name.value = draft.name;
    name.disabled = false;
    byId('import-status').hidden = true;
    render(draft);
    update();
  }

  function first(id) {
    return rows.get(id)?.deck ?? rows.values().next().value?.deck ?? fresh();
  }

  function edit(change) {
    change(draft);
    update();
  }

  function lock(value) {
    busy = value;
    byId('main-content').inert = value;
    if (value) {
      generation++;
      update('저장소에 반영하고 있습니다…');
    }
  }

  async function conflict(current) {
    const answer = await decide(
      current ? '다른 곳에서 수정된 덱입니다' : '이미 삭제된 덱입니다',
      '현재 편집 내용을 새 덱으로 저장하거나 최신 상태를 불러올 수 있습니다.',
      [
        ['reload', '최신 덱 불러오기'],
        ['copy', '새 덱으로 저장'],
      ]
    );
    if (answer === 'cancel') return false;
    if (answer === 'copy') return saveAs(current);
    if (current) rows.set(draft.id, current);
    else rows.delete(draft.id);
    open(first(draft.id));
    return false;
  }

  async function commit(candidate, deleting = false, conflictRow = undefined) {
    if (busy) return false;
    lock(true);
    try {
      if (deleting) {
        await store.remove(baseline);
        rows.delete(draft.id);
        open(first());
      } else {
        const saved = await store.save(candidate, candidate.id === draft.id ? baseline : undefined);
        if (conflictRow === null) rows.delete(draft.id);
        else if (conflictRow) rows.set(draft.id, conflictRow);
        rows.set(saved.deck.id, saved);
        open(saved.deck);
      }
      lock(false);
      if (store.cacheFailed) update('서버에 반영했지만 기기 저장 공간이 부족합니다.', 'error');
      else update(deleting ? '덱을 삭제했습니다.' : undefined);
      return true;
    } catch (error) {
      lock(false);
      update(
        error.status === 401 && dirty
          ? '연결이 해제되었습니다. 저장을 누르면 이 기기에 새 덱으로 보관됩니다.'
          : error.message + ' 편집 내용은 이 화면에 남아 있습니다.',
        'error'
      );
      if (error.status === 409) return conflict(error.current);
      return false;
    }
  }

  async function saveAs(conflictRow) {
    const answer = await decide(
      '다른 이름으로 저장',
      '원본을 유지하고 새 덱을 만듭니다.',
      [['save', '저장']],
      label(draft).slice(0, 76) + ' 복사본'
    );
    if (answer !== 'save') return false;
    return commit(
      { ...draft, id: crypto.randomUUID(), name: byId('decision-input').value.trim() || '새 덱' },
      false,
      conflictRow
    );
  }

  async function beforeChange() {
    if (busy) return false;
    if (!dirty) return true;
    const answer = await decide('변경사항을 저장할까요?', '저장하지 않은 변경사항은 사라집니다.', [
      ['discard', '저장 안 함'],
      ['save', '저장'],
    ]);
    if (answer === 'save') return commit(draft);
    if (answer !== 'discard') return false;
    open(baseline?.deck ?? fresh());
    return true;
  }

  async function refresh(selectFirst = false) {
    if (!store.user || busy || (dirty && baseline) || byId('deck-decision').open) return;
    const request = ++generation;
    const requestedId = draft.id;
    try {
      const list = await store.refresh();
      if (generation !== request || busy || byId('deck-decision').open) return;
      // An in-progress edit always keeps the exact revision it started from.
      if (dirty && baseline) return;
      replaceRows(list);
      if (!baseline && (dirty || !selectFirst || requestedId !== draft.id)) {
        renderPicker();
        update();
      } else if (!baseline || baseline.version !== rows.get(draft.id)?.version) {
        open(first(baseline ? draft.id : store.last));
      } else {
        renderPicker();
        update();
      }
    } catch (error) {
      if (generation === request && !dirty) update('동기화 대기 중 · ' + error.message, 'error');
    }
  }

  async function reload() {
    generation++;
    store = new DeckStorage(api);
    replaceRows(store.cached());
    open(first(store.last));
    await refresh(true);
  }

  byId('save-deck').onclick = () => commit(draft);
  byId('save-copy').onclick = () => saveAs();
  byId('revert-deck').onclick = async () => {
    if (
      (await decide('변경사항을 취소할까요?', '편집 중인 내용을 버리고 저장 전 상태로 돌아갑니다.', [
        ['revert', '변경 취소'],
      ])) === 'revert'
    )
      open(baseline?.deck ?? fresh());
  };
  byId('delete-deck').onclick = async () => {
    const target = baseline;
    const scope = store.user ? '연결된 모든 기기에서' : '이 기기에서';
    if (
      (await decide(
        '덱을 삭제할까요?',
        scope + ' ‘' + label(draft) + '’ 덱과 저장하지 않은 편집 내용이 삭제됩니다.',
        [['delete', '덱 삭제']]
      )) === 'delete' &&
      target === baseline
    )
      await commit(draft, true);
  };
  picker.onchange = async () => {
    const selected = picker.value;
    picker.value = draft.id;
    if (await beforeChange()) open(first(selected));
  };
  byId('new-deck').onclick = async () => {
    if (await beforeChange()) {
      open(fresh());
      showNew();
      name.focus();
      name.select();
    }
  };
  name.oninput = () => {
    edit(next => {
      next.name = name.value;
    });
    render(draft, true);
  };
  window.addEventListener('beforeunload', event => {
    if (dirty || busy) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  document.addEventListener('click', async event => {
    const link = event.target.closest('a[href]');
    if (
      !link ||
      link.target ||
      link.download ||
      link.getAttribute('href').startsWith('#') ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (!dirty && !busy) return;
    event.preventDefault();
    if (await beforeChange()) location.assign(link.href);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !document.querySelector('dialog[open]')) refresh();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh();
  });
  window.addEventListener('online', () => refresh());

  function disconnect() {
    generation++;
    const unsaved = dirty ? { ...draft, id: crypto.randomUUID() } : null;
    store = new DeckStorage(api);
    replaceRows(store.cached());
    open(unsaved ?? first(store.last));
    update(
      unsaved
        ? '연결이 해제되었습니다. 현재 내용을 이 기기에 새 덱으로 저장할 수 있습니다.'
        : '연결이 해제되었습니다. 내 HOLOCA에서 다시 연결해 주세요.',
      'error'
    );
  }
  api.onExpired = disconnect;
  replaceRows(store.cached());
  const savedId = new URLSearchParams(location.search).get('saved');
  open(initialDeck ?? first(savedId || store.last));
  mountAccount({
    api,
    button: account,
    beforeChange,
    onChange: reload,
    onSessionChange() {
      for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
      if (!api.session) return disconnect();
      if (!dirty) return reload();
      generation++;
      store = new DeckStorage(api);
      replaceRows(store.cached());
      open({ ...draft, id: crypto.randomUUID() });
      update('로그인 상태가 변경되었습니다. 저장하면 현재 편집 내용을 계정에 새 덱으로 추가합니다.');
    },
    localCount: () => store.guestRows().length,
    async importLocal() {
      try {
        const { added, skipped } = await store.importGuest();
        return added + '개를 저장했습니다. 이미 등록된 덱 ' + skipped + '개는 건너뛰었습니다.';
      } finally {
        await reload();
      }
    },
  });
  refresh(true);
  return {
    edit,
    async importDeck(next) {
      if (!(await beforeChange())) return false;
      open(next);
      return true;
    },
  };
}
