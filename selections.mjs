export const selectionKey = 'holoca.selections.v1';

export class Selections extends EventTarget {
  constructor(api, storage) {
    super();
    this.api = api;
    try { this.storage = storage ?? globalThis.localStorage; } catch { /* Storage disabled */ }
    this.items = [];
    this.revision = 0;
  }

  guest() {
    try {
      const data = JSON.parse(this.storage.getItem(selectionKey));
      return Array.isArray(data) ? data.filter(item => typeof item === 'string') : [];
    } catch { return []; }
  }

  publish(items) {
    this.items = items;
    this.dispatchEvent(new Event('change'));
  }

  async refresh(method = 'GET', items) {
    const revision = ++this.revision;
    const session = this.api.session;
    if (session !== this.owner) {
      this.owner = session;
      this.publish([]);
    }
    if (!session) return this.publish(this.guest());
    const result = await this.api.call('/selections', method, items && { items });
    if (revision !== this.revision || session !== this.api.session) return;
    if (!Array.isArray(result.items)) throw new Error('저장 목록을 불러오지 못했습니다.');
    this.publish(result.items);
    if (method === 'PUT' && items.some(item => !result.items.includes(item)))
      throw new Error('저장 한도에 도달했습니다. 최대 5,000개까지 저장할 수 있습니다.');
  }

  async toggle(item) {
    if (this.api.session) return this.refresh(this.items.includes(item) ? 'DELETE' : 'PUT', [item]);
    const items = new Set(this.guest());
    if (!items.delete(item)) items.add(item);
    try { this.storage.setItem(selectionKey, JSON.stringify([...items])); }
    catch { throw new Error('기기에 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.'); }
    this.publish([...items]);
  }

  async copy() {
    const session = this.api.session;
    const items = this.guest().filter(item => !this.items.includes(item));
    while (session && session === this.api.session && items.length)
      await this.refresh('PUT', items.splice(0, 100));
  }
}

export function memberPicks(entries, members, memberOf, limit) {
  const groups = new Map(members.map(name => [name, []]));
  for (const entry of entries) groups.get(memberOf(entry))?.push(entry);
  const picks = [];
  for (let round = 0; picks.length < limit; round++) {
    const before = picks.length;
    for (const group of groups.values()) {
      if (round < group.length) picks.push(group[round]);
      if (picks.length === limit) break;
    }
    if (before === picks.length) break;
  }
  return picks;
}
