export const storageKey = 'holoca.records.v1';
export const kinds = { monthly: '먼슬리', casual: '캐주얼', other: '기타' };
export const results = { win: '승', loss: '패', draw: '무' };

export function plan(event) {
  if (event.canceled) return null;
  const url = new URL(event.url);
  const organizer = url.searchParams.get('organizerId');
  const series = url.searchParams.get('seriesId');
  if (url.origin !== 'https://www.en.bushi-navi.com' || url.pathname !== '/event' ||
      !/^\d+$/.test(organizer) || !/^\d+$/.test(series)) return null;
  return { id: [organizer,series,Date.parse(event.startsAt)].join('-'), shop:event.shop,
    kind:event.kind, startsAt:event.startsAt, url:url.origin + '/event?organizerId=' + organizer + '&seriesId=' + series + '#detail',
    deck:'', played:false, rounds:[], note:'' };
}

export function stats(rows) {
  const empty = () => ({win:0,loss:0,draw:0});
  const total = empty(), decks = new Map(), opponents = new Map();
  let played = 0;
  for (const row of rows) {
    if (!row.played) continue;
    played++;
    for (const round of row.rounds) {
      total[round.result]++;
      for (const [group, name] of [[decks,row.deck],[opponents,round.opponent]]) {
        const label = name.trim() || '미입력';
        if (!group.has(label)) group.set(label,empty());
        group.get(label)[round.result]++;
      }
    }
  }
  return { played, total, decks, opponents };
}

export function calendar(entry) {
  const utc = date => new Date(date).toISOString().replace(/[-:]/g,'').slice(0,15) + 'Z';
  const escape = text => text.replace(/[\\,;]/g, c => '\\' + c).replace(/\r?\n/g,'\\n');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//HOLOCA//Tournament//KO','BEGIN:VEVENT',
    'UID:' + entry.id + '@holoca', 'DTSTAMP:' + utc(Date.now()), 'DTSTART:' + utc(entry.startsAt),
    'SUMMARY:홀로카 ' + kinds[entry.kind] + ' · ' + escape(entry.shop), 'LOCATION:' + escape(entry.shop)];
  if (entry.url) lines.push('URL:' + entry.url);
  // Fold iCalendar lines on UTF-8 character boundaries.
  const encoder = new TextEncoder();
  const fold = line => {
    let length = 0, output = '';
    for (const char of line) {
      const size = encoder.encode(char).length;
      if (length + size > 75) { output += '\r\n '; length = 1; }
      output += char;
      length += size;
    }
    return output;
  };
  return [...lines,'END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n');
}

export class Records extends EventTarget {
  rows = [];
  revision = 0;
  constructor(api) {
    super();
    this.api = api;
    this.owner = api.session;
  }
  guest() {
    return JSON.parse(this.api.storage.getItem(storageKey) || '[]');
  }
  publish(rows) {
    this.rows = rows;
    this.dispatchEvent(new Event('change'));
  }
  async refresh() {
    const id = ++this.revision;
    const owner = this.api.session;
    if (this.owner !== owner) {
      this.owner = owner;
      this.publish([]);
    }
    const rows = owner ? (await this.api.call('/records')).rows : this.guest();
    if (this.api.session === owner && id === this.revision) this.publish(rows);
  }
  async save(row, deleting = false) {
    const {version = '', ...entry} = row;
    const owner = this.owner;
    if (owner !== this.api.session) throw new Error('계정이 변경되었습니다.');
    const rows = owner ? null : this.guest();
    let saved;
    if (owner) {
      saved = await this.api.call('/records', deleting ? 'DELETE' : 'PUT',
        deleting ? {id:entry.id,version} : {entry,version});
      if (owner !== this.api.session) throw new Error('계정이 변경되었습니다.');
    } else {
      if ((rows.find(item => item.id === entry.id)?.version || '') !== version)
        throw new Error('다른 탭에서 기록이 변경되었습니다. 최신 목록을 확인해 주세요.');
      saved = {...entry,version:crypto.randomUUID()};
    }
    // Merge into the latest view so another completed request is preserved.
    const others = (rows ?? this.rows).filter(item => item.id !== entry.id);
    if (!deleting) others.push(saved);
    if (!owner) this.api.storage.setItem(storageKey,JSON.stringify(others));
    this.revision++;
    this.publish(others);
  }
}

export function score({win,loss,draw}) {
  const count = win + loss + draw;
  return win + '승 ' + loss + '패 ' + draw + '무' +
    (count ? ' · 승률 ' + (100 * win / count).toFixed(1) + '%' : '');
}

export function when(entry) {
  return entry.startsAt.slice(0,16).replace('T',' ') + ' · ' + kinds[entry.kind];
}
