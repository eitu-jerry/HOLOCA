import { loadCardData } from './card-data.mjs?v=printing-audit';
import { recentFirsts } from './deck-discovery.mjs';
import { count, link, note, percent, typeLabel } from './deck-insights-view.mjs';
import { element as el, tournamentLabels } from './deck-view.mjs?v=tournament-format';
import { bindTranslationToggle, translationEnabled } from './translation-view.mjs';
import { dailyWins, winningPeriod, winningCards, windows } from './winning-decks.mjs';

const shortDate = date => date.replaceAll('-', '.');

function button(text, action, className) {
  const node = el('button', text, className);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function choices(label, options, selected, change) {
  const group = el('div', '', 'winner-options');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [value, text] of options) {
    const option = button(text, () => {
      for (const item of group.children) item.setAttribute('aria-pressed', String(item === option));
      change(value);
    });
    option.setAttribute('aria-pressed', String(value === selected));
    group.append(option);
  }
  return group;
}

function rateBar(rate) {
  const track = el('span', '', 'winner-track');
  track.setAttribute('aria-hidden','true');
  const fill = el('span');
  fill.style.width = rate * 100 + '%';
  track.append(fill);
  return track;
}

function cardRow(row, state, position) {
  const entry = link('', './index.html?q=' + encodeURIComponent(row.number));
  entry.className = 'winner-card';
  const label = el('span','','winner-card-name');
  const art = el('span',String(position),'winner-thumbnail');
  art.setAttribute('aria-hidden','true');
  const image = el('img');
  image.alt = '';
  image.loading = 'lazy';
  image.addEventListener('error', () => image.remove(),{once:true});
  image.src = state.getCard(row.number).image;
  art.append(image);
  const name = el('span', state.nameOf(row.number));
  name.append(el('small',row.number));
  label.append(art,name);
  entry.append(label, el('span',count(row.used)), el('strong',percent(row.rate)), el('span',row.mean.toFixed(2)+'장'), rateBar(row.rate));
  return entry;
}

function typeRow({key, group}, total, state, choose, index) {
  const row = button('', () => choose(key), 'winner-type');
  row.dataset.key = key;
  row.dataset.series = Math.min(index,3);
  const oshi = key.split('/')[0];
  const label = el('span', typeLabel(key, state));
  label.append(el('small', oshi));
  const share = group.size / total;
  row.append(label, el('span',count(group.size)), el('strong',percent(share)), rateBar(share));
  return row;
}

function dailyChart(period, state) {
  const days = dailyWins(period);
  const labels = period.types.slice(0,3).map(t => typeLabel(t.key,state));
  if (period.types.length > 3) labels.push('기타 유형');
  const peak = Math.max(...days.map(day => day.total));
  const chart = el('section','','winner-chart');
  const title = el('h2','일별 우승 덱');
  const detail = el('div','','winner-breakdown');
  const selected = el('strong');
  selected.setAttribute('role','status');
  const legend = el('div','','winner-legend');
  const counts = labels.map((text,index) => {
    const item = el('span');
    item.dataset.series = index;
    const count = el('b');
    item.append(el('span',text),count);
    legend.append(item);
    return count;
  });
  detail.append(title,selected,legend);
  const plot = el('div','','winner-plot');
  plot.dataset.days = days.length;
  plot.setAttribute('role','group');
  plot.setAttribute('aria-label','날짜별 우승 덱 수. 좌우 방향키로 날짜 이동');
  function select(i) {
    const day = days[i];
    selected.textContent = shortDate(day.date).slice(5)+' · '+count(day.total);
    counts.forEach((node,k) => { node.textContent = count(day.counts[k]); });
    Array.from(plot.children).forEach((node,k) => {
      node.tabIndex = i === k ? 0 : -1;
      node.setAttribute('aria-pressed',String(i === k));
    });
  }
  days.forEach((day,i) => {
    const tick = shortDate(day.date).slice(5);
    const bar = button('',() => select(i),'winner-day');
    bar.setAttribute('aria-label', [tick, count(day.total), ...labels.map((label,k) =>
      label+' '+count(day.counts[k]))].join(', '));
    const column = el('span','','winner-stack');
    column.style.height = day.total / peak * 100 + '%';
    day.counts.forEach((n,k) => {
      if (!n) return;
      const segment = el('span');
      segment.dataset.series = k;
      segment.style.flex = String(n);
      column.append(segment);
    });
    const area = el('span','','winner-column');
    area.append(el('span',String(day.total),'winner-total'),column);
    bar.append(area,el('span',tick,'winner-tick'));
    bar.addEventListener('keydown',event => {
      const next = {ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:days.length-1}[event.key];
      if (!Number.isInteger(next)) return;
      event.preventDefault();
      if (days[next]) {
        select(next);
        plot.children[next].focus();
      }
    });
    plot.append(bar);
  });
  select(days.findIndex(day => day.total === peak));
  chart.append(detail,plot);
  return chart;
}

function leaderLine(label, name, used, tied, size, target) {
  const line = button('', () => {
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
  });
  line.append(el('span',label), el('strong',name + (tied > 1 ? ' 외 '+(tied-1) : '')), el('span',percent(used/size)));
  return line;
}

async function loadTournaments() {
  const response = await fetch('./data/tournament-decks.json', {cache:'no-cache', signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error('대회 기록 로드 실패');
  const data = await response.json();
  if (!Array.isArray(data.decks) || !data.snapshotDate) throw new Error('대회 기록 형식 오류');
  return data;
}

export function mountDiscovery(root, view, params) {
  let days = Number(params.get('days'));
  if (!windows.includes(days)) days = 7;
  let selected = params.get('type');
  let period, state, source;
  const header = el('div','','winner-toolbar');
  const summary = el('div','','winner-summary');
  summary.setAttribute('role','status');
  const board = el('div','','winner-board');
  const highlights = el('div','','winner-highlights');
  const trend = el('div');
  const left = el('section');
  const right = el('section');
  const typeRows = el('div');
  const cardRows = el('div');
  const scope = el('div','','winner-scope');
  scope.setAttribute('role','status');
  const records = el('details','','winning-records analysis-common');
  const notice = note('');
  const reset = button('전체 유형', () => {
    selected = null;
    renderCards();
    typeRows.querySelector('button')?.focus();
  }, 'winner-action');
  const periodControl = choices('우승 동향 기간', windows.map(n => [n,n+'일']), days, value => {
    days = value;
    changePeriod();
  });
  header.append(summary, periodControl);
  const typeHeader = el('div','','winner-heading');
  const typeTitle = el('h2','우승 덱 분포');
  const cardTitle = el('h2','많이 쓰인 서포트');
  typeTitle.tabIndex = cardTitle.tabIndex = -1;
  typeHeader.append(typeTitle,reset);
  left.append(typeHeader,note('유형을 선택하면 해당 덱의 서포트 순위를 볼 수 있어요.'),typeRows);
  const cardHeader = el('div','','winner-heading');
  cardHeader.append(cardTitle);
  const labels = el('div','','winner-card winner-labels');
  for (const text of ['서포트','채용 덱','채용률','평균']) labels.append(el('span',text));
  right.append(cardHeader,scope,labels,cardRows);
  board.append(left,right);

  function save() {
    const query = new URLSearchParams({view,days:String(days)});
    if (selected) query.set('type',selected);
    history.replaceState(history.state,'','?' + query);
  }

  function renderCards() {
    const active = period.types.find(t => t.key === selected);
    const group = active?.group ?? period;
    reset.hidden = !active;
    for (const row of typeRows.querySelectorAll('.winner-type')) {
      row.setAttribute('aria-pressed',String(row.dataset.key === selected));
    }
    scope.textContent = (active ? typeLabel(active.key,state) : '전체 유형') + ' · ' + count(group.size) + ' 덱 기준';
    const rows = winningCards(group,state.catalog);
    cardRows.replaceChildren();
    let shown = 0;
    const more = button('', () => batch(20), 'winner-action');
    function batch(limit) {
      const start = shown;
      more.remove();
      for (const row of rows.slice(start,start+limit)) {
        cardRows.append(cardRow(row,state,shown+1));
        shown++;
      }
      if (shown < rows.length) {
        more.textContent = '서포트 더 보기 · ' + shown + ' / ' + rows.length;
        cardRows.append(more);
      }
      if (start) cardRows.children[start]?.focus();
    }
    batch(7);
    if (!rows.length) cardRows.append(note('해당 우승 덱에 채용된 서포트가 없어요.'));
    records.open = false;
    const list = el('div','','winner-links');
    for (const r of recentFirsts(group)) {
      const entry = link(shortDate(r.date)+' · '+r.code,'./deck.html?code='+encodeURIComponent(r.code));
      entry.append(tournamentLabels(state.decks.get(r.code)));
      list.append(entry);
    }
    records.replaceChildren(el('summary',(active ? typeLabel(active.key,state)+' ' : '')+'우승 덱 목록 · '+count(group.size)), list);
    save();
  }

  function render() {
    if (!period) return;
    const range = period.end ? shortDate(period.start) + ' – ' + shortDate(period.end) : '대회 기록 없음';
    summary.replaceChildren(el('strong','우승 덱 '+count(period.size)+' · '+period.types.length+'개 유형'),el('span',range));
    board.hidden = records.hidden = highlights.hidden = !period.size;
    trend.replaceChildren();
    if (period.size) {
      trend.append(dailyChart(period,state));
      const first = period.types[0];
      const cards = winningCards(period,state.catalog);
      const top = cards[0];
      highlights.replaceChildren(leaderLine('최다 우승',typeLabel(first.key,state),first.group.size,
          period.types.filter(t=>t.group.size === first.group.size).length,period.size,typeTitle));
      if (top) highlights.append(leaderLine('최다 채용',state.nameOf(top.number),top.used,
          cards.filter(c=>c.used === top.used).length,period.size,cardTitle));
    }
    notice.textContent = period.size
      ? '오시와 주력 홀로멤이 같은 덱을 한 유형으로 묶었어요. 채용률은 우승 덱 중 해당 카드를 넣은 비율이고, 평균은 채용한 덱의 매수예요.'
      : '이 기간에는 분석 가능한 1위 덱이 없어요. 다른 기간을 선택해 보세요.';
    if (period.excluded) notice.textContent += ' 중복 또는 구성이 불완전한 기록 ' + count(period.excluded) + '를 제외했어요.';
    typeRows.replaceChildren();
    const choose = key => {
      selected = key === selected ? null : key;
      renderCards();
      if (selected && matchMedia('(max-width: 55rem)').matches) {
        cardTitle.focus({preventScroll:true});
        cardTitle.scrollIntoView({block:'start'});
      }
    };
    const limit = 7;
    function showTypes(expand) {
      const length = expand ? period.types.length : limit;
      typeRows.replaceChildren(...period.types.slice(0,length).map((t,i) => typeRow(t,period.size,state,choose,i)));
      if (period.types.length > limit) {
        const remaining = period.types.slice(limit).reduce((sum,t) => sum + t.group.size,0);
        const text = expand ? '상위 7개만 보기' : '유형 모두 보기 · 나머지 '+(period.types.length-limit)+'개 유형 '+percent(remaining/period.size);
        const toggle = button(text, () => {
          if (expand && period.types.slice(limit).some(t => t.key === selected)) selected = null;
          showTypes(!expand);
          typeRows.children[limit]?.focus();
        }, 'winner-action');
        toggle.setAttribute('aria-expanded', String(expand));
        typeRows.append(toggle);
      }
      renderCards();
    }
    showTypes(period.types.findIndex(t => t.key === selected) >= limit);
  }

  function changePeriod() {
    period = winningPeriod(source,state.catalog,days);
    if (!period.types.some(t => t.key === selected)) selected = null;
    render();
  }

  async function load() {
    root.textContent = '우승 기록을 불러오는 중…';
    try {
      const [data,{incoming}] = await Promise.all([loadTournaments(),loadCardData()]);
      source = data;
      const catalog = new Map(incoming.map(c => [c.cardNumber,c]));
      const getCard = number => catalog.get(number);
      const nameOf = n => (translationEnabled() && getCard(n)?.name) || getCard(n)?.translations.ja.name || n;
      state = {catalog,getCard,nameOf,decks:new Map(source.decks.map(deck=>[deck.code,deck]))};
      document.getElementById('deck-snapshot').textContent = shortDate(data.snapshotDate) +
        ' 수집본 · 최신 대회일 기준 · 개인전·트리오·예선 1위 포함';
      root.replaceChildren(header,highlights,trend,board,records,notice);
      changePeriod();
    } catch (error) {
      console.error('우승 동향 로드 실패',error);
      root.replaceChildren(note('우승 동향을 불러오지 못했어요.'),button('다시 시도',load,'secondary'));
    }
  }
  bindTranslationToggle(render);
  load();
}
