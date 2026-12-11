const prefix = 'holoca.builder.deck.v1.';
const groups = ['oshi_cards', 'main_deck', 'cheer_deck'];

function validDeck(deck, id) {
  return (
    deck?.id === id &&
    typeof deck.name === 'string' &&
    groups.every(
      key =>
        deck[key] &&
        typeof deck[key] === 'object' &&
        !Array.isArray(deck[key]) &&
        Object.values(deck[key]).every(count => Number.isSafeInteger(count) && count > 0)
    )
  );
}

// Removing the last copy can leave empty printing maps, and card order is immaterial.
function canonical(value) {
  if (!value || typeof value !== 'object') return value;
  const pairs = Object.keys(value)
    .sort()
    .map(key => [key, canonical(value[key])])
    .filter(([, child]) => child !== undefined);
  return pairs.length ? Object.fromEntries(pairs) : undefined;
}

export function sameDeck(a, b) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

export class DeckStorage {
  constructor(api, storage) {
    this.api = api;
    this.revision = 0;
    this.user = api.session?.userId;
    this.cacheKey = 'holoca.sync.decks.' + this.user;
    this.lastKey = this.user ? 'holoca.sync.last.' + this.user : 'holoca.builder.last';
    try {
      this.storage = storage ?? globalThis.localStorage;
    } catch {
      /* private browsing */
    }
  }

  get last() {
    try {
      return this.storage.getItem(this.lastKey);
    } catch {
      return null;
    }
  }

  guestRows() {
    const rows = [];
    const storage = this.storage;
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith(prefix)) continue;
        try {
          const deck = JSON.parse(storage.getItem(key));
          if (validDeck(deck, key.slice(prefix.length))) rows.push({ deck });
        } catch {
          /* Ignore a damaged entry without dropping other decks. */
        }
      }
    } catch {
      /* Saving will show a storage error. */
    }
    return rows;
  }

  cached() {
    if (!this.user) return this.guestRows();
    try {
      return JSON.parse(this.storage.getItem(this.cacheKey)).filter(
        row => row?.deck?.id && validDeck(row.deck, row.deck.id) && Number.isSafeInteger(row.version)
      );
    } catch {
      return [];
    }
  }

  checkAccount() {
    if (this.user !== this.api.session?.userId) throw new Error('연결된 계정이 바뀌었습니다. 다시 열어 주세요.');
  }

  cache(rows) {
    this.checkAccount();
    this.revision++;
    try {
      this.storage.setItem(this.cacheKey, JSON.stringify(rows));
      this.cacheFailed = false;
    } catch {
      this.cacheFailed = true;
    }
  }

  async refresh() {
    this.checkAccount();
    if (!this.user) return this.guestRows();
    const request = ++this.revision;
    const { decks } = await this.api.list();
    if (request === this.revision) this.cache(decks);
    return decks;
  }

  writeGuest(id, previous, deck) {
    try {
      const current = JSON.parse(this.storage.getItem(prefix + id));
      if (!sameDeck(current, previous?.deck ?? null)) {
        throw Object.assign(new Error('다른 탭에서 변경된 덱입니다.'), {
          status: 409,
          current: current ? { deck: current } : null,
        });
      }
      if (deck) this.storage.setItem(prefix + id, JSON.stringify(deck));
      else this.storage.removeItem(prefix + id);
    } catch (error) {
      if (error.status === 409) throw error;
      throw new Error('이 기기에 저장할 수 없습니다. 브라우저 저장 공간을 확인해 주세요.');
    }
  }

  async save(deck, previous) {
    this.checkAccount();
    let row = { deck };
    if (this.user) {
      row = await this.api.put(deck, previous?.version ?? 0);
      this.cache([...this.cached().filter(item => item.deck.id !== deck.id), row]);
    } else this.writeGuest(deck.id, previous, deck);
    try {
      this.storage.setItem(this.lastKey, deck.id);
    } catch {
      /* optional preference */
    }
    return row;
  }

  async remove(row) {
    this.checkAccount();
    if (this.user) {
      await this.api.remove(row.deck.id, row.version);
      this.cache(this.cached().filter(item => item.deck.id !== row.deck.id));
    } else this.writeGuest(row.deck.id, row);
  }

  async importGuest() {
    if (!this.user) throw new Error('먼저 동기화를 연결해 주세요.');
    const known = new Set((await this.refresh()).map(row => row.deck.id));
    let added = 0,
      skipped = 0;
    for (const { deck } of this.guestRows()) {
      if (known.has(deck.id)) {
        skipped++;
        continue;
      }
      try {
        await this.save(deck);
        added++;
      } catch (error) {
        if (error.status !== 409) throw error;
        skipped++;
      }
    }
    return { added, skipped };
  }
}
