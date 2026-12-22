import { totals } from './collection-model.mjs';

export const guestKey = 'holoca.collection.v1';

export class Collection extends EventTarget {
  counts = {};
  owned = {};
  ready = false;
  active = false;
  error = '';
  busy = false;
  revision = 0;

  connect(api) {
    this.api = api;
    this.owner = api.session;
    if (this.active) this.refresh();
  }

  start() {
    if (this.active) return;
    this.active = true;
    if (this.api) this.refresh();
  }

  guest() {
    const value = JSON.parse(this.api.storage.getItem(guestKey) || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('기기 저장 정보를 읽지 못했습니다.');
    return value;
  }

  publish(counts) {
    this.counts = counts;
    this.owned = totals(counts);
    this.dispatchEvent(new Event('change'));
  }

  sessionChanged() {
    if (this.owner === this.api.session) return;
    this.owner = this.api.session;
    this.revision++;
    this.busy = this.ready = false;
    this.error = '';
    this.publish({});
    if (this.active) this.refresh();
  }

  async refresh() {
    if (!this.active || !this.api || this.busy) return;
    const id = ++this.revision;
    try {
      const counts = this.owner ? (await this.api.call('/collection')).counts : this.guest();
      if (id !== this.revision) return;
      if (!counts || typeof counts !== 'object') throw new Error('컬렉션을 불러오지 못했습니다.');
      this.ready = true;
      this.error = '';
      this.publish(counts);
    } catch (e) {
      if (id !== this.revision) return;
      this.error = this.owner ? e.message : '이 브라우저에서 저장 공간을 사용할 수 없습니다.';
      this.ready = false;
      this.publish({});
    }
  }

  async save(patch) {
    if (!this.ready || this.busy) throw new Error('저장이 끝난 후 다시 시도하세요.');
    const changes = Object.entries(patch).map(([key, value]) => [key, this.counts[key] || 0, value])
      .filter(([, before, after]) => before !== after);
    if (!changes.length) return;
    if (changes.some(([, , n]) => !Number.isInteger(n) || n < 0 || n > 1000))
      throw new Error('수량은 0부터 1,000까지 입력하세요.');
    const id = ++this.revision;
    this.busy = true;
    this.dispatchEvent(new Event('busy'));
    try {
      let counts;
      if (this.owner) {
        counts = (await this.api.call('/collection', 'PUT', { changes })).counts;
      } else {
        counts = this.guest();
        for (const [key, before, after] of changes) {
          if ((counts[key] || 0) !== before) throw new Error('다른 탭에서 수량이 변경되었습니다. 다시 확인하세요.');
          if (after) counts[key] = after;
          else delete counts[key];
        }
        this.api.storage.setItem(guestKey, JSON.stringify(counts));
      }
      if (id !== this.revision) throw new Error('계정이 변경되었습니다.');
      this.busy = false;
      this.publish(counts);
    } catch (e) {
      if (id === this.revision) {
        this.busy = false;
        this.dispatchEvent(new Event('busy'));
        await this.refresh();
      }
      throw e;
    }
  }

  async copyGuest() {
    const session = this.owner;
    if (!session) return;
    const rows = Object.entries(this.guest()).filter(([key, n]) => n > (this.counts[key] || 0));
    while (rows.length && this.owner === session) await this.save(Object.fromEntries(rows.splice(0, 300)));
  }
}

export const collection = new Collection();

export function connectCollection(api) {
  collection.connect(api);
  window.addEventListener('storage', event => {
    if (!api.session && (event.key === guestKey || event.key === null)) collection.refresh();
  });
  window.addEventListener('pageshow', e => { if (e.persisted) collection.refresh(); });
  window.addEventListener('online', () => collection.refresh());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) collection.refresh(); });
}
