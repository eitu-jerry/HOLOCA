import { records, watchRecords } from './record-session.mjs';
import { stats, score, when, calendar, results, plan } from './records-model.mjs';
import { DeckStorage } from './deck-storage.mjs';
import { element as el } from './deck-view.mjs';
import { aliasesByJapaneseNameFragment } from './search-aliases.mjs';

const get = id => document.getElementById(id);
const editor = get('record-editor'), rounds = get('rounds'), state = get('match-state');
const status = get('record-status'), copy = get('copy-records');
const api = records.api;
let editing, owner, saving = false;
const canceled = new Set();

function action(text, fn) {
  const b = el('button',text,'secondary');
  b.type = 'button';
  b.onclick = fn;
  return b;
}

function exportCalendar(row) {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([calendar(row)],{type:'text/calendar;charset=utf-8'}));
  a.download = 'HOLOCA-' + row.startsAt.slice(0,10) + '.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1000);
}

function roundLabels() {
  [...rounds.children].forEach((line,i) => {
    line.firstChild.textContent = i+1 + 'R';
    line.querySelector('input').setAttribute('aria-label', i+1 + '라운드 상대 오시');
    line.querySelector('select').setAttribute('aria-label', i+1 + '라운드 결과');
    line.querySelector('button').setAttribute('aria-label', i+1 + '라운드 삭제');
  });
  get('add-round').disabled = rounds.childElementCount >= 32;
}

function appendRound(round = {}) {
  const line = el('div','','match-round');
  const input = el('input');
  input.placeholder = '상대 오시';
  input.maxLength = 80;
  input.setAttribute('list','opponents');
  input.value = round.opponent || '';
  const result = el('select');
  result.add(new Option('결과',''));
  for (const [value,label] of Object.entries(results)) result.add(new Option(label,value));
  result.required = true;
  result.value = round.result || '';
  line.append(el('span'),input,result,action('삭제',() => { line.remove(); roundLabels(); }));
  rounds.append(line);
  roundLabels();
  return input;
}

function edit(row) {
  editing = row;
  owner = api.session;
  get('record-error').textContent = '';
  get('match-shop').value = row.shop;
  get('match-time').value = row.startsAt.slice(0,16);
  get('match-kind').value = row.kind;
  for (const field of ['shop','time','kind']) get('match-' + field).disabled = Boolean(row.url);
  get('match-deck').value = row.deck;
  get('match-note').value = row.note;
  state.value = row.played ? 'played' : 'plan';
  get('round-controls').hidden = !row.played;
  rounds.replaceChildren();
  row.rounds.forEach(appendRound);
  roundLabels();
  editor.showModal();
  editor.scrollTop = 0;
}

state.onchange = () => {
  if (state.value === 'plan' && rounds.childElementCount) {
    if (!confirm('참가 예정으로 변경하면 저장 시 라운드 결과가 삭제됩니다. 변경할까요?')) {
      state.value = 'played';
      return;
    }
    rounds.replaceChildren();
    roundLabels();
  }
  get('round-controls').hidden = state.value !== 'played';
};
get('add-round').onclick = () => appendRound().focus();
get('dismiss').onclick = () => editor.close();
editor.oncancel = event => { if (saving) event.preventDefault(); };
get('manual').onclick = () => edit({id:'manual-' + crypto.randomUUID(),shop:'',kind:'other',
  startsAt:new Date(Date.now() + 9*3600000).toISOString().slice(0,16) + ':00+09:00',
  url:'',deck:'',played:true,rounds:[],note:''});
get('record-form').onsubmit = async event => {
  event.preventDefault();
  if (saving || owner !== api.session) return;
  const entry = {...editing, shop:get('match-shop').value.trim(),kind:get('match-kind').value,
    startsAt:editing.url ? editing.startsAt : get('match-time').value.slice(0,16) + ':00+09:00',
    played:state.value === 'played', deck:get('match-deck').value.trim(),note:get('match-note').value.trim(),
    rounds:[...rounds.children].map(line => ({opponent:line.querySelector('input').value.trim(),result:line.querySelector('select').value}))};
  if (!entry.shop) { get('record-error').textContent = '대회장을 입력하세요.'; return; }
  saving = true;
  get('save-record').disabled = get('dismiss').disabled = true;
  try {
    await records.save(entry);
    editor.close();
    status.textContent = '기록을 저장했습니다.';
  } catch (error) {
    get('record-error').textContent = error.message;
    await records.refresh().catch(() => {});
  } finally {
    saving = false;
    get('save-record').disabled = get('dismiss').disabled = false;
  }
};

function recordCard(row) {
  const article = el('article','','record-card');
  article.id = row.id;
  const info = el('div');
  info.append(el('small',when(row)),el('h3',row.shop));
  if (!row.played && canceled.has(row.id)) info.append(el('strong','공식 일정에서 취소된 대회입니다.'));
  else if (!row.played && Date.parse(row.startsAt) < Date.now()) info.append(el('span','시작 시각이 지났습니다. 참가 여부를 확인하세요.'));
  if (row.deck) info.append(el('p','사용 덱 · ' + row.deck));
  if (row.played) info.append(el('strong',score(stats([row]).total)));
  if (row.rounds.length) {
    const details = el('details');
    details.append(el('summary','라운드 결과 ' + row.rounds.length + '건'));
    row.rounds.forEach((r,i) => details.append(el('p',(i+1) + 'R · ' + (r.opponent || '미입력') + ' · ' + results[r.result])));
    info.append(details);
  }
  if (row.note) info.append(el('p',row.note,'record-note'));
  const controls = el('div','','record-actions');
  controls.append(action(row.played ? '수정' : '전적 입력', () => edit({...row,played:true})));
  if (!row.played) {
    controls.append(action('일정 수정',() => edit(row)),action('캘린더 저장',() => exportCalendar(row)));
  }
  if (row.url && row.url.startsWith('https://www.en.bushi-navi.com/event?')) {
    const link = el('a','부시나비 ↗');
    link.href = row.url;
    controls.append(link);
  }
  controls.append(action('삭제',async () => {
    if (!confirm(row.shop + ' 개인 기록을 삭제할까요? 부시나비 신청에는 영향이 없습니다.')) return;
    try { await records.save(row,true); status.textContent = '개인 기록을 삭제했습니다.'; }
    catch (error) { status.textContent = error.message; }
  }));
  article.append(info,controls);
  return article;
}

function render() {
  const summary = stats(records.rows);
  get('record-mode').textContent = api.session ? '계정에 저장' : '이 기기에 저장';
  get('score').textContent = '참가 ' + summary.played + '회 · ' + score(summary.total);
  for (const [id,map] of [['by-deck',summary.decks],['by-opponent',summary.opponents]]) {
    const section = get(id);
    section.replaceChildren();
    for (const [name,counts] of map) {
      const line = el('div','','profile-row');
      line.append(el('strong',name),el('span',score(counts)));
      section.append(line);
    }
    if (!map.size) section.append(el('p','저장한 라운드가 없습니다.'));
  }
  for (const [id,played] of [['plans',false],['history',true]]) {
    const rows = records.rows.filter(row => row.played === played)
      .sort((a,b) => (played ? -1 : 1) * a.startsAt.localeCompare(b.startsAt));
    get(id).replaceChildren(...(rows.length ? rows.map(recordCard) : [el('p',played ? '참가 기록이 없습니다.' : '저장한 일정이 없습니다.')]));
  }
  copy.hidden = !api.session;
}

copy.onclick = async () => {
  if (!confirm('이 기기에만 있는 대회 기록을 계정에 복사할까요? 기존 기록은 덮어쓰지 않습니다.')) return;
  copy.disabled = true;
  const session = api.session;
  try {
    let count = 0;
    for (const {version,...item} of records.guest()) {
      if (session !== api.session || !session) return;
      if (records.rows.some(row => row.id === item.id)) continue;
      await records.save(item);
      count++;
    }
    status.textContent = count + '개 기록을 복사했습니다.';
  } catch (e) { status.textContent = e.message; }
  finally { copy.disabled = false; }
};
function deckNames() {
  const session = api.session;
  get('saved-names').replaceChildren();
  new DeckStorage(api).refresh().then(rows => {
    if (api.session === session) get('saved-names').replaceChildren(...rows.map(({deck}) => new Option(deck.name,deck.name)));
  }).catch(() => {});
}
for (const [name] of Object.values(aliasesByJapaneseNameFragment)) get('opponents').append(new Option(name,name));
window.addEventListener('holoca-session', () => {
  editor.close();
  status.textContent = '';
  deckNames();
});
let initial = true;
records.addEventListener('change', () => {
  render();
  if (initial) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  initial = false;
});
watchRecords(error => { status.textContent = error.message; });
deckNames();
fetch('./data/events.json').then(r => r.json()).then(({events}) => {
  for (const e of events) if (e.canceled) {
    const item = plan({...e,canceled:false});
    if (item) canceled.add(item.id);
  }
  if (canceled.size) render();
}).catch(() => {});
