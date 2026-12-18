import { loadCardData } from './card-data.mjs?v=printing-audit';
import { bindTranslationToggle, translationEnabled } from './translation-view.mjs';
import { cardStats } from './deck-analysis.mjs';
import { overview, recentFirsts } from './deck-discovery.mjs';
import { element as el, deckCardListHref, oshiNames } from './deck-view.mjs';
import { count, globalCardInfo, link, loadInsights, monthSelect, note, percent, typeLabel } from './deck-insights-view.mjs';
import { adoption, table } from './deck-analysis-view.mjs?v=tournament-format';

const normalize = s => s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const mean = (group,key) => (group.totals[key]/group.size).toFixed(2);
const split = group => mean(group,'holomem') + ' / ' + mean(group,'support');

function typeBody(body, state, key, group, firsts) {
  const { strategy, snapshot } = state;
  const description = strategy?.types[key] ?? strategy?.types[key.split('/')[0]];
  if (group.size < 10) body.append(note('표본이 10개 미만이에요. 전체 기간과 함께 확인해 보세요.'));
  if (description) body.append(el('p',description,'analysis-strategy'));
  const representative = firsts[0] ?? group.records.slice().sort((a,b)=>b.date.localeCompare(a.date))[0];
  const actions = el('div','','analysis-actions');
  actions.append(link('이 유형으로 덱 만들기','./deck-builder.html?from='+encodeURIComponent(representative.code)),
    link('구성 보기 · '+representative.code,'./deck.html?code='+encodeURIComponent(representative.code)));
  body.append(actions,note((firsts.length?'최근 1위':'최근 입상') + ' 덱 ' + representative.code + '의 구성을 빌더로 가져와요.'));
  const columns = el('div','','type-columns');
  const trends = el('div');
  const months = Object.entries(snapshot.types[key]).sort(([a],[b])=>b.localeCompare(a));
  trends.append(el('h3','월별 구성 변화'),table(['월','입상','1위','홀로멤 / 서포트'], months.map(([month,g])=>
    [month,g.size,recentFirsts(g).length,split(g)])));
  const lineup = el('div');
  lineup.append(el('h3','선택 기간 평균 매수'),table(['Debut','1st','2nd','Spot','LIMITED'],
    [['debut','first','second','spot','limited'].map(k=>mean(group,k))]));
  columns.append(trends,lineup);
  body.append(columns,el('h3','최근 1위 덱'));
  const winners = el('div','','analysis-actions');
  for (const r of firsts.slice(0,3)) winners.append(link(r.date + ' · ' + r.code, './deck.html?code='+encodeURIComponent(r.code)));
  body.append(firsts.length ? winners : note('선택한 기간에 1위 기록이 없어요.'), el('h3','메인 덱 채용 카드'),
    note('채용률 90% 이상은 핵심, 30% 이상 90% 미만은 선택, 30% 미만은 특이 채용으로 분류해요.'));
  adoption(body,state,group,strategy);
}

function typeList(root,state,rows,keyParam,changeKey) {
  const head = el('div','','type-row type-header');
  for (const name of ['오시 · 주력','입상','1위','홀로멤 / 서포트']) head.append(el('span',name));
  root.append(head);
  for (const {key,group} of rows) {
    const firsts = recentFirsts(group);
    const item = el('details','','type-item');
    item.name = 'archetype';
    item.dataset.key = key;
    const summary = el('summary','','type-row');
    const label = el('span',typeLabel(key,state));
    label.append(el('small',key.split('/')[0]));
    summary.append(label,el('span',String(group.size)),el('span',String(firsts.length)),el('span',split(group)));
    const body = el('div','','type-body analysis-panel');
    item.append(summary,body);
    item.addEventListener('toggle', () => {
      if (!item.isConnected) return;
      if (item.open && !body.childElementCount) typeBody(body,state,key,group,firsts);
      changeKey(key,item.open);
    });
    root.append(item);
    item.open = key === keyParam;
  }
}

function cardList(root,state,group,rows,month) {
  const list = el('div','','analysis-cards discovery-cards');
  const head = el('div','','analysis-card-head');
  for (const name of ['카드','채용 덱','채용률','채용 평균']) head.append(el('span',name));
  list.append(head);
  const more = el('button','더 보기','secondary');
  more.type = 'button';
  let shown = 0;
  function batch() {
    const start = shown;
    for (const row of rows.slice(shown,shown+30)) {
      const item = el('details');
      item.dataset.number = row.number;
      const summary = el('summary');
      const name = el('span',state.nameOf(row.number));
      name.append(el('small',row.number));
      summary.append(name,el('span',count(row.used)),el('span',percent(row.rate)),el('span',row.mean.toFixed(2)+'장'));
      const body = el('div','','analysis-card-body insight-body');
      item.append(summary,body);
      item.addEventListener('toggle', () => {
        if (!item.open || body.childElementCount) return;
        globalCardInfo(body,state,group,row,month);
        const actions = el('div','','analysis-actions');
        actions.append(link('카드 라이브러리','./index.html?q='+encodeURIComponent(row.number)),
          link('전체 채용 덱',deckCardListHref(row.number)));
        body.append(actions);
      });
      list.append(item);
      shown++;
    }
    more.hidden = shown >= rows.length;
    if (start) list.children[start+1].querySelector('summary').focus();
  }
  more.addEventListener('click',batch);
  root.append(list,more);
  batch();
}

export function mountDiscovery(root,view,params) {
  const types = view === 'types';
  const search = el('input');
  search.type = 'search';
  search.name = 'find';
  search.id = 'discovery-search';
  search.autocomplete = 'off';
  search.placeholder = types ? '오시, 주력 홀로멤 또는 오시 번호…' : '카드 이름 또는 번호…';
  search.value = params.get('find') ?? '';
  const label = el('label',types?'덱 유형 검색':'채용 카드 검색');
  label.append(search);
  const status = el('p','','status');
  status.setAttribute('role','status');
  const results = el('div');
  let state, group, select, key = params.get('type');
  function save() {
    const url = new URL(location.href);
    url.searchParams.set('month',select.value);
    for (const [k,v] of [['find', search.value.trim()],['type',key]]) {
      if (v) url.searchParams.set(k,v);
      else url.searchParams.delete(k);
    }
    history.replaceState(history.state,'',url);
    for (const a of document.querySelectorAll('.deck-views :is([data-view="types"],[data-view="cards"])')) {
      a.href = './decks.html?' + new URLSearchParams({view:a.dataset.view,month:select.value});
    }
  }
  function render() {
    if (!state) return;
    const q = normalize(search.value);
    results.replaceChildren();
    const size = '입상 덱 ' + count(group.size) + ' 기준';
    if (types) {
      const rows = group.types.filter(({key}) => {
        const [oshi,main] = key.split('/');
        const original = state.getCard(oshi)?.translations.ja.name;
        return [key,typeLabel(key,state),original,...oshiNames(original),...oshiNames(main)]
          .some(text => text && normalize(text).includes(q));
      });
      status.textContent = size + ' · ' + rows.length + '개 유형 · 구성은 평균 매수';
      if (!rows.some(t=>t.key===key)) key = null;
      if (rows.length) typeList(results,state,rows,key,(k,open)=>{
        if (open) key = k;
        else if (key === k) key = null;
        save();
      });
    } else {
      const rows = Object.keys(group.cards).filter(n=>normalize(state.nameOf(n)+n).includes(q))
        .map(n=>cardStats(group,n)).sort((a,b)=>b.used-a.used || b.mean-a.mean);
      status.textContent = size + ' · 카드 ' + rows.length + '종 · 오시와 엘 포함';
      if (rows.length) cardList(results,state,group,rows,select.value);
    }
    if (!results.childElementCount) results.append(note('검색 결과가 없어요. 이름이나 번호, 기간을 바꿔 보세요.'));
    save();
  }
  function changeMonth(month) {
    group = overview(state.snapshot,month);
    render();
  }
  async function load() {
    root.textContent = '대회 통계를 불러오는 중…';
    try {
      const [[snapshot,strategy],{incoming,translations}] = await Promise.all([loadInsights(),loadCardData()]);
      const catalog = new Map(incoming.map(c=>[c.cardNumber,c]));
      const nameOf = n => (translationEnabled() && catalog.get(n)?.name) || catalog.get(n)?.translations.ja.name || n;
      state = { snapshot, strategy, catalog, nameOf, getCard: n => catalog.get(n), translations, get original() { return !translationEnabled(); } };
      select = monthSelect(snapshot,params.get('month'),changeMonth);
      const filter = el('div','','discovery-filters');
      const period = el('label','통계 기간');
      period.append(select);
      filter.append(label,period);
      document.getElementById('deck-snapshot').textContent = snapshot.snapshotDate + ' 수집본 · 개인전·트리오·예선 포함 · 1위 기록은 승률과 달라요.';
      root.replaceChildren(filter,status,results);
      changeMonth(select.value);
      results.querySelector('.type-item[open]')?.scrollIntoView({block:'start'});
    } catch {
      const retry = el('button','다시 시도','secondary');
      retry.addEventListener('click',load);
      root.replaceChildren(note('대회 통계를 불러오지 못했어요. 대회 기록은 따로 볼 수 있어요.'),retry);
    }
  }
  search.addEventListener('input',render);
  bindTranslationToggle(render);
  load();
}
