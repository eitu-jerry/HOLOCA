export const guestKey = 'holoca.venues.v1';
export const venueName = name => name.trim().normalize().replace(/\s+/gu, ' ');

export class VenueFavorites extends EventTarget {
  constructor(api, storage) {
    super();
    this.api = api;
    try { this.storage = storage ?? globalThis.localStorage; } catch { /* Storage may be disabled. */ }
    this.revision = 0;
    this.owner = api.session;
    this.names = api.session ? [] : this.guest();
  }

  guest() {
    try {
      const names = JSON.parse(this.storage.getItem(guestKey));
      return [...new Set(names.map(venueName))].sort();
    } catch {
      return [];
    }
  }

  publish(names) {
    this.names = names;
    this.dispatchEvent(new Event('change'));
  }

  async refresh(method = 'GET', body) {
    const session = this.api.session;
    const revision = ++this.revision;
    if (this.owner !== session) {
      this.owner = session;
      this.publish([]);
    }
    if (!session) return this.publish(this.guest());
    const { venues } = await this.api.call('/venues', method, body);
    if (!Array.isArray(venues)) throw new Error('즐겨찾기를 불러오지 못했습니다. 다시 시도해 주세요.');
    if (revision === this.revision && session === this.api.session) this.publish(venues);
  }

  async set(name, selected) {
    const venue = venueName(name);
    if (this.api.session) {
      return selected ? this.refresh('PUT', { venues: [venue] }) : this.refresh('DELETE', { venue });
    }
    const names = new Set(this.guest());
    if (selected) names.add(venue);
    else names.delete(venue);
    try {
      this.storage.setItem(guestKey, JSON.stringify([...names]));
    } catch {
      throw new Error('기기에 저장할 수 없습니다. 브라우저 저장 공간을 확인해 주세요.');
    }
    this.publish([...names].sort());
  }

  addGuest() {
    const venues = this.guest();
    if (this.api.session && venues.length) return this.refresh('PUT', { venues });
  }
}
