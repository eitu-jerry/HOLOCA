import { element as el, oshiNames } from './deck-view.mjs';
import { cardStats } from './deck-analysis.mjs';
import { companions, interactions, majorTypes, monthOptions, overview } from './deck-discovery.mjs';
import { translationEnabled } from './translation-view.mjs';

export function percent(n) {
  const display = (n * 100).toFixed(1);
  if (n > 0 && display === '0.0') return '<0.1%';
  if (n < 1 && display === '100.0') return '>99.9%';
  return display + '%';
}
export const note = text => el('p', text, 'analysis-note');
export const count = n => n.toLocaleString('ko') + '개';
export function link(text, href) {
  const a = el('a', text);
  a.href = href;
  if (document.body.classList.contains('builder-page')) {
    a.target = '_blank';
    a.rel = 'noopener';
  }
  return a;
}
export function typeLabel(key, {nameOf, getCard}) {
  const [oshi, main] = key.split('/');
  const leader = nameOf(oshi);
  if (getCard(oshi)?.translations?.ja?.name === main) return leader;
  const member = translationEnabled() ? oshiNames(main)[0] ?? main : main;
  return leader === member ? leader : leader + ' 오시 · ' + member + ' 주력';
}

let request;
async function readData(file) {
  const response = await fetch('./data/' + file + '.json', { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const data = await response.json();
  if (!data?.types || (file === 'deck-analysis' && (!Array.isArray(data.numbers) || !data.snapshotDate))) {
    throw new Error('분석 데이터 형식 오류');
  }
  return data;
}
export function loadInsights() {
  request ??= Promise.all([readData('deck-analysis'), readData('deck-strategies').catch(() => null)])
    .catch(error => { request = undefined; throw error; });
  return request;
}

export function monthSelect(snapshot, value, onChange) {
  const select = el('select');
  select.setAttribute('aria-label', '통계 기간');
  const { months, selected } = monthOptions(snapshot);
  for (const month of [...months,'all']) select.add(new Option(month === 'all' ? '전체 기간' : month, month));
  select.value = months.includes(value) || value === 'all' ? value : selected;
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

export function distribution(root, row) {
  const bars = el('div', '', 'adoption-bars');
  for (const [qty, n] of Object.entries(row.distribution)) {
    if (qty === '0') continue;
    const line = el('div', '', 'analysis-frequency');
    const progress = el('progress');
    progress.max = row.used;
    progress.value = n;
    progress.setAttribute('aria-hidden', 'true');
    line.append(el('span', qty + '장'), progress, el('span', count(n) + ' · ' + percent(n / row.used)));
    bars.append(line);
  }
  root.append(bars);
}

export function relatedCards(root, state, group, number, main) {
  const { snapshot, nameOf, strategy } = state;
  const others = companions(snapshot, group, number);
  const shared = Object.fromEntries(others.map(r => [r.number,r.count]));
  for (const { other, text } of interactions(strategy, number, { ...shared, ...main })) {
    const prefix = main?.[other] ? '내 덱과의 시너지' : '효과 조합';
    root.append(el('strong', prefix + ' · ' + nameOf(other) + ' ' + other), el('p', text));
  }
  if (!others.length) return;
  root.append(el('strong', '함께 채용한 카드'));
  for (const row of others.slice(0, 3)) {
    const line = el('div', '', 'insight-line');
    line.append(link(nameOf(row.number) + ' ' + row.number, './index.html?q=' + encodeURIComponent(row.number)),
      el('span', count(row.count) + ' · ' + percent(row.rate)));
    root.append(line);
  }
  root.append(note('이 카드를 넣은 덱 중 함께 쓴 비율이에요. 동시 채용만으로 효과 조합을 판단할 수는 없어요.'));
}

export function globalCardInfo(root, state, group, row, month) {
  const { strategy } = state;
  root.append(el('strong', '채용률 ' + percent(row.rate) + ' · ' + count(row.used) + ' / ' + count(group.size)));
  if (!row.used) {
    root.append(note('이 기간에는 채용 기록이 없어요. 다른 기간을 선택해 보세요.'));
    return;
  }
  root.append(note('채용 평균 ' + row.mean.toFixed(2) + '장 · 최빈 ' + row.modes.join('·') + '장'));
  distribution(root, row);
  if (row.used < 10) root.append(note('채용 덱이 10개 미만이라 매수와 조합을 해석할 때 주의해 주세요.'));
  const reason = strategy?.cards?.[row.number] ?? strategy?.types?.[row.number];
  if (reason) root.append(el('strong', '채용 이유'), el('p', reason));
  else if (!strategy) root.append(note('채용 해설을 불러오지 못해 통계만 표시해요.'));
  root.append(el('strong', '주요 채용 유형'));
  for (const {key, used, size} of majorTypes(group,row.number).slice(0,3)) {
    const line = el('div', '', 'insight-line');
    const href = './decks.html?' + new URLSearchParams({view:'types',month,type:key});
    line.append(link(typeLabel(key,state) + ' · ' + key.split('/')[0], href), el('span', count(used) + ' / ' + count(size)));
    root.append(line);
  }
  relatedCards(root,state,group,row.number);
}

export function cardStatistics(number, getCard) {
  const details = el('details', '', 'detail-adoption card-statistics');
  const body = el('div', '', 'insight-body');
  body.setAttribute('aria-live','polite');
  details.append(el('summary', '대회 채용 통계'), body);
  async function load() {
    body.replaceChildren(note('대회 통계를 불러오는 중…'));
    try {
      const [snapshot,strategy] = await loadInsights();
      if (!details.isConnected) return;
      const nameOf = n => {
        const card = getCard(n);
        return (translationEnabled() && card?.name) || card?.translations?.ja?.name || n;
      };
      const select = monthSelect(snapshot, null, render);
      const result = el('div');
      function render(month) {
        const group = overview(snapshot,month);
        result.replaceChildren();
        globalCardInfo(result,{snapshot,strategy,nameOf,getCard},group,cardStats(group,number),month);
        result.append(note(snapshot.snapshotDate + ' 수집본 · 입상 덱 기준 · 매수 분포는 채용 덱 기준'));
      }
      body.replaceChildren(select,result);
      render(select.value);
    } catch {
      const retry = el('button','다시 시도','secondary');
      retry.type = 'button';
      retry.addEventListener('click',load);
      body.replaceChildren(note('대회 통계를 불러오지 못했어요.'),retry);
    }
  }
  details.addEventListener('toggle', () => {
    if (details.open && !body.childElementCount) load();
  });
  return details;
}
