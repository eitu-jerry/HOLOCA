import { inventoryAnalysis } from './collection-ui.mjs';
import { collection } from './collection-store.mjs';
import { cardCategories, deckEffectCounts, deckTraitCounts, effectLabels } from './card-effects.mjs';
import { cardTraits, traitLabels } from './card-traits.mjs';
import { classify, suggestions, interactions } from './deck-discovery.mjs';
import { loadInsights, percent, note, relatedCards } from './deck-insights-view.mjs';
import { cardSections, types } from './card-dialog.mjs?v=tournament-format';
import { element as el, deckCardListHref } from './deck-view.mjs';
import { analyzeDeck, cardStats, differences, openingOdds, periodsFor, stages, supports } from './deck-analysis.mjs';

function signed(n) {
  const value = Math.abs(n).toFixed(2);
  return value === '0.00' ? value : (n > 0 ? '+' : '−') + value;
}
const heading = text => el('h3', text);
const cheerLabels = { white: '흰색', green: '초록색', red: '빨간색', blue: '파란색', purple: '보라색', yellow: '노란색', unknown: '미확인' };
const labels = { holomem: '홀로멤', ...stages, buzz: 'Buzz', support: '서포트', ...supports, limited: 'LIMITED' };

function action(text, fn) {
  const button = el('button', text, 'secondary');
  button.type = 'button';
  button.addEventListener('click', fn);
  return button;
}

export function table(headers, rows) {
  const node = el('table', '', 'analysis-table');
  const header = node.createTHead().insertRow();
  for (const label of headers) {
    const th = el('th', label);
    th.scope = 'col';
    header.append(th);
  }
  const body = node.createTBody();
  for (const [label, ...values] of rows) {
    const row = body.insertRow();
    const th = el('th', label);
    th.scope = 'row';
    row.append(th);
    for (const value of values) row.insertCell().textContent = value;
  }
  return node;
}

function composition(root, { analysis, nameOf, deck, catalog }) {
  const { counts, total, members, cheer, unresolved } = analysis;
  if (!total) root.append(note('메인 덱에 카드를 추가하면 구성 비율을 볼 수 있어요.'));
  if (unresolved) root.append(note('분류를 확인하지 못한 카드 ' + unresolved + '장이 있어요. 일부 항목은 합계와 다를 수 있어요.'));
  if (total === 50 && !unresolved) {
    const odds = el('div', '', 'analysis-odds');
    for (const [label, n, minimum] of [['Debut 1장 이상', counts.debut, 1], ['LIMITED 1장 이상', counts.limited, 1], ['LIMITED 2장 이상', counts.limited, 2]]) {
      const item = el('div', label);
      item.append(el('strong', percent(openingOdds(n, minimum))));
      odds.append(item);
    }
    root.append(heading('첫 7장에 잡힐 확률'), odds, note('멀리건과 카드 효과를 적용하기 전 기준이에요.'));
  } else if (total) root.append(note('메인 덱 50장의 종류가 확인되면 첫 손패 확률이 표시돼요.'));
  if (members.length) {
    const lines = members.map(line => [nameOf(line.number), ...Object.keys(stages).map(k => line[k]), line.total]);
    lines.push(['합계', ...Object.keys(stages).map(k => counts[k]), counts.holomem]);
    lines.push(['비율', ...Object.keys(stages).map(k => percent(counts[k] / counts.holomem)), '']);
    root.append(heading('홀로멤별 블룸 단계'), table(['이름', ...Object.values(stages), '합계'], lines),
      note('Buzz ' + counts.buzz + '장은 해당 블룸 단계에 포함돼요. 이름은 카드에 인쇄된 이름으로 집계해요.'));
  }
  if (counts.support) {
    const rows = [...Object.keys(supports), 'limited'].map(k => [labels[k], counts[k] + '장',
      percent(counts[k] / counts.support), percent(counts[k] / total)]);
    root.append(heading('서포트 구성'), table(['종류', '매수', '서포트 내', '메인 내'], rows),
      note('LIMITED는 각 종류에 포함돼요. 일반 서포트는 ' + (counts.support - counts.limited) + '장이에요.'));
  }
  function appendCounts(label, totals, names, description) {
    const rows = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    if (!rows.length) return;
    const details = el('details', '', 'analysis-common');
    details.append(el('summary', '메인 덱 ' + label + '별 매수 · ' + rows.length + '개 분류'),
      note(description), table([label, '매수', '메인 내'],
        rows.map(([kind, copies]) => [names[kind], copies + '장', percent(copies / total)])));
    root.append(details);
  }
  appendCounts('효과', deckEffectCounts(deck.main_deck, catalog), effectLabels,
    '한 카드가 여러 효과에 포함될 수 있어요. 같은 효과는 카드 한 장당 한 번만 세고 기본 특성은 제외해요.');
  appendCounts('기본 특성', deckTraitCounts(deck.main_deck, catalog), traitLabels,
    '카드 종류와 엑스트라에 따른 특성이에요. Buzz와 Spot은 위의 홀로멤 구성에도 포함돼요.');
  if (Object.keys(cheer).length) root.append(heading('엘 색상'),
    el('p', Object.entries(cheer).map(([k, n]) => (cheerLabels[k] ?? k) + ' ' + n + '장').join('  ·  ')));
}

function cardReason(state, strategy, number) {
  if (strategy?.cards?.[number]) return strategy.cards[number];
  const card = state.catalog.get(number);
  if (!card) return '';
  const sections = cardSections(card, state.translations, { original: state.original, includeQa: false });
  for (const [title, entries, format] of sections) {
    if ((title === '기타' || title === 'エクストラ') && cardTraits(card).length) continue;
    const effect = entries[format?.skill ? 1 : format ? 2 : 0];
    if (effect) return title + ' · ' + (effect.text ?? effect);
  }
  const art = card.arts?.[0];
  return art ? '기본 아츠 · 엘 ' + art.costCount + '장 · 데미지 ' + (art.damage ?? 0) : '';
}

function comparison(root, state, group, strategy) {
  const { analysis, deck, nameOf } = state;
  const { counts, key, oshi, total } = analysis;
  const text = strategy?.types?.[key] ?? strategy?.types?.[oshi];
  if (text) root.append(el('p', text, 'analysis-strategy'), note('카드 효과에 따른 유형 해석이에요. 개별 덱의 채용 카드는 다를 수 있어요.'));
  if (total !== 50) root.append(note('편집 중인 덱이에요. 50장을 맞추면 평균과의 차이를 볼 수 있어요.'));
  const rows = Object.keys(labels).filter(k => counts[k] || group.totals[k] || ['debut','first','second','limited'].includes(k))
    .map(k => {
      const mean = group.totals[k] / group.size;
      return [labels[k], counts[k], mean.toFixed(2), total === 50 ? signed(counts[k] - mean) : '—'];
    });
  if (group.size >= 10 && total === 50) {
    const changes = differences(deck, group);
    if (changes.length) {
      root.append(heading('이 덱의 특징'));
      const list = el('ul', '', 'analysis-changes');
      for (const row of changes) {
        const item = el('li');
        item.append(el('strong', nameOf(row.number) + ' ' + row.copies + '장'), el('small', row.number));
        item.append(el('div', '같은 매수 ' + row.sameCount + '개 · 채용률 ' + percent(row.rate) +
          ' · 평균 ' + row.average.toFixed(2) + '장'));
        const reason = cardReason(state, strategy, row.number);
        if (reason) item.append(note(reason));
        list.append(item);
      }
      root.append(list);
    }
    const average = k => group.totals[k] / group.size;
    if (counts.debut + 1 <= average('debut')) {
      const target = Math.round(average('debut'));
      root.append(note('다른 카드를 Debut로 바꿔 ' + counts.debut + '장에서 ' + target +
        '장으로 늘리면 첫 7장에 잡힐 확률은 ' + percent(openingOdds(counts.debut)) + '에서 ' + percent(openingOdds(target)) + '가 돼요.'));
    }
    if (counts.second >= average('second') + 1.5) root.append(note('2nd가 평균보다 많아요. 초반에 1st를 확보할 수단과 추가 블룸 효과를 확인해 보세요.'));
    if (counts.limited >= average('limited') + 1.5) root.append(note('LIMITED가 첫 손패에 2장 이상 잡힐 확률은 ' +
      percent(openingOdds(counts.limited, 2)) + '예요. 기본적으로 한 턴에 한 장만 쓸 수 있어요.'));
  }
  if (group.size >= 10) {
    const common = Object.keys(deck.main_deck).map(n => cardStats(group, n)).filter(row => row.rate >= .9)
      .sort((a, b) => b.rate - a.rate || b.average - a.average);
    if (common.length) {
      const details = el('details', '', 'analysis-common');
      details.append(el('summary', '공통 채용 카드 ' + common.length + '종 · 채용률 90% 이상'),
        table(['이 덱에 있는 카드', '매수', '채용률', '최빈'], common.map(row => [
          nameOf(row.number) + ' ' + row.number, deck.main_deck[row.number], percent(row.rate), row.modes.join('·'),
        ])));
      root.append(details);
    }
  }
  root.append(heading('구성 비교 · 매수'), table(['항목', '이 덱', '유형 평균', '차이'], rows),
    note('Buzz와 LIMITED는 중복 집계 항목이에요. 평균은 미채용 덱을 포함하며, 차이는 반올림 전 값으로 계산해요.'));
}

export function adoption(root, state, group, strategy, onAdd, candidates) {
  const { deck, catalog, nameOf, analysis } = state;
  const main = deck?.main_deck ?? {};
  const numbers = new Set([...Object.keys(main), ...Object.keys(group.cards)]);
  const rows = candidates ?? [...numbers].map(n => cardStats(group, n)).sort((a, b) => b.used - a.used || b.average - a.average);
  root.append(note('카드를 펼치면 매수 분포와 채용 해설 또는 카드 효과를 볼 수 있어요. 최빈 매수는 채용한 덱만 집계해요.'));
  const list = el('div', '', 'analysis-cards');
  const header = el('div', '', 'analysis-card-head');
  for (const label of ['카드', deck && !candidates ? '이 덱' : '분류', '채용률', '최빈']) header.append(el('span', label));
  list.append(header);
  for (const row of rows) {
    const { number, used, rate, distribution, modes, mean } = row;
    const card = catalog.get(number);
    const current = main[number] ?? 0;
    const detail = el('details');
    detail.dataset.number = number;
    const summary = el('summary');
    const label = el('span', nameOf(number));
    const kind = card?.cardTypeCode === 'buzzCharacter' ? 'Buzz ' + stages[card.bloomLevelCode]
      : stages[card?.bloomLevelCode] ?? types[card?.cardTypeCode] ?? '';
    label.append(el('small', [number, kind, strategy?.roles?.[number]].filter(Boolean).join(' · ')));
    summary.append(label, el('span', deck && !candidates ? current + '장' : classify(rate)), el('span', percent(rate)), el('span', modes.length ? modes.join('·') + '장' : '—'));
    detail.append(summary);
    const body = el('div', '', 'analysis-card-body');
    const categories = cardCategories(card).map(id => effectLabels[id]);
    if (categories.length) body.append(note('카드 효과 · ' + categories.join(' · ')));
    const traits = cardTraits(card).map(id => traitLabels[id]);
    if (traits.length) body.append(note('기본 특성 · ' + traits.join(' · ')));
    const reason = cardReason(state, strategy, number);
    if (reason) body.append(el('p', reason));
    const info = [used + '개 채용'];
    if (used) info.push('채용 평균 ' + mean.toFixed(2) + '장');
    if (used && used < 10) info.push('채용 사례 10개 미만');
    if (current && analysis.total === 50) info.push('첫 7장에 포함될 확률 ' + percent(openingOdds(current)));
    body.append(note(info.join(' · ')));
    for (const [quantity, decks] of Object.entries(distribution)) {
      const line = el('div', '', 'analysis-frequency');
      const bar = el('progress');
      bar.max = group.size;
      bar.value = decks;
      bar.setAttribute('aria-hidden', 'true');
      line.append(el('span', quantity + '장'), bar, el('span', decks + '개'));
      body.append(line);
    }
    const actions = el('div', '', 'analysis-actions');
    if (used) {
      const example = el('a', '채용 예시 ' + group.examples[number]);
      example.href = './deck.html?code=' + encodeURIComponent(group.examples[number]);
      const all = el('a', '전체 채용 덱');
      all.href = deckCardListHref(number);
      for (const a of [example, all]) { a.target = '_blank'; a.rel = 'noopener'; }
      actions.append(example, all);
    }
    if (onAdd && card && used) {
      const add = action('1장 추가', () => onAdd(card));
      add.disabled = current >= 4 && !card.unlimitedCopies;
      actions.append(add);
    }
    if (used) detail.addEventListener('toggle', () => {
      if (!detail.open) return;
      const related = el('div', '', 'insight-body');
      relatedCards(related, state, group, number, onAdd ? main : null);
      const role = strategy?.roles?.[number];
      if (role && onAdd) {
        const alternatives = Object.keys(group.cards).filter(n => n !== number && strategy.roles[n] === role)
          .map(n => cardStats(group,n)).sort((a,b) => b.used-a.used);
        if (alternatives.length) related.append(el('strong', '같은 역할 비교 · ' + role));
        for (const alt of alternatives.slice(0,2)) {
          const n = alt.number;
          related.append(note(nameOf(n) + ' ' + n + ' · 내 덱 ' + (main[n] ?? 0) + '장 · 채용률 ' + percent(alt.rate)),
            el('p', cardReason(state, strategy, n)));
        }
      }
      actions.before(related);
    }, { once: true });
    body.append(actions);
    detail.append(body);
    list.append(detail);
  }
  root.append(list);
}

function recommendations(root, state, group, strategy, onAdd, filters) {
  const main = state.deck.main_deck;
  const rows = suggestions(group, main, strategy);
  const combinations = (strategy?.pairs ?? []).filter(([a,b]) => main[a] && main[b]);
  if (combinations.length) {
    const pairs = el('details', '', 'analysis-common');
    pairs.append(el('summary','내 덱의 효과 조합 ' + combinations.length + '개'));
    for (const [a,b,text] of combinations) {
      pairs.append(el('strong', state.nameOf(a) + ' ' + a + ' + ' + state.nameOf(b) + ' ' + b), el('p', text));
    }
    root.append(pairs);
  }
  root.append(heading('미채용 카드 ' + rows.length + '종'),
    note('같은 유형에서 채용률 90% 이상은 핵심, 30% 이상 90% 미만은 선택, 30% 미만은 특이 채용이에요.'));
  if (!rows.length) return;
  if (state.analysis.total >= 50) root.append(note('지금 추가하면 메인 덱이 50장을 넘어요. 추가 후 교체할 카드를 빼 주세요.'));
  const controls = el('div','','recommend-filters');
  const list = el('div');
  const roles = new Map(rows.map(row => {
    const labels = cardCategories(state.catalog.get(row.number)).map(id => effectLabels[id]);
    if (row.role) labels.unshift(row.role);
    return [row.number,labels.length ? labels : ['역할 미분류']];
  }));
  const hasPair = row => interactions(strategy,row.number,main).length > 0;
  function render() {
    const matching = rows.filter(row => (!filters.tier || filters.tier === row.tier) &&
      (!filters.role || roles.get(row.number).includes(filters.role)) && (!filters.pair || hasPair(row)));
    list.replaceChildren();
    if (matching.length) adoption(list,state,group,strategy,onAdd,matching);
    else list.append(note('조건에 맞는 미채용 카드가 없어요. 분류나 역할을 바꿔 보세요.'));
  }
  for (const [key,title,values] of [
    ['tier','분류',['핵심','선택','특이 채용']],
    ['role','역할',[...new Set([...roles.values()].flat())].sort((a,b)=>a.localeCompare(b,'ko'))],
  ]) {
    const select = el('select');
    select.setAttribute('aria-label','추천 ' + title);
    select.add(new Option('모든 ' + title,''));
    for (const value of values) select.add(new Option(value,value));
    select.value = values.includes(filters[key]) ? filters[key] : '';
    filters[key] = select.value;
    select.addEventListener('change', () => { filters[key] = select.value; render(); });
    controls.append(select);
  }
  const paired = el('label','내 덱과 시너지');
  const check = el('input');
  check.type = 'checkbox';
  check.checked = Boolean(filters.pair);
  check.addEventListener('change', () => { filters.pair = check.checked; render(); });
  paired.prepend(check);
  if (strategy?.pairs) controls.append(paired);
  root.append(controls,list);
  render();
}

export function createAnalysisView(dialog, { addCard, originalOnly = () => false, translations = () => ({}) } = {}) {
  const root = dialog.querySelector('#analysis-content');
  const tabs = el('div', '', 'analysis-tabs');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', '분석 항목');
  const summary = el('div', '', 'analysis-overview');
  const panel = el('div', '', 'analysis-panel');
  const message = el('div', '', 'analysis-notice');
  message.setAttribute('role', 'status');
  root.append(tabs, summary, message, panel);
  let state, snapshot, strategy, loading;
  let selected = 0, period, failed = false;
  let filters = {};
  const tabNames = ['구성 분석', '대회 덱 비교', '채용 카드'];
  if (addCard) {
    tabNames.push('추천 카드');
    tabs.classList.add('builder-analysis-tabs');
  }
  const inventoryTab = tabNames.length;
  tabNames.push('보유 카드');
  collection.addEventListener('change', () => {
    if (dialog.open && selected === inventoryTab) render();
  });
  const controls = tabNames.map((label, i) => action(label, () => {
    if (i === inventoryTab) collection.start();
    selected = i;
    message.textContent = '';
    dialog.scrollTop = 0;
    render();
  }));
  tabs.append(...controls);

  function load() {
    if (loading) return;
    failed = false;
    loading = loadInsights()
      .then(([data, notes]) => { snapshot = data; strategy = notes; })
      .catch(() => { failed = true; })
      .finally(() => {
        loading = null;
        if (dialog.open && selected) render();
      });
  }

  function render() {
    controls.forEach((button, i) => button.setAttribute('aria-pressed', String(i === selected)));
    panel.replaceChildren();
    const { analysis, deck, nameOf, catalog } = state;
    const { key, counts, total, oshi, members, unresolved } = analysis;
    const split = el('div', '', 'analysis-split');
    const parts = [['홀로멤', counts.holomem], ['서포트', counts.support]];
    if (total > counts.holomem + counts.support) parts.push(['미확인', total - counts.holomem - counts.support]);
    for (const [label, n] of parts) {
      const value = el('div', label + ' ' + n + '장');
      value.append(el('small', total ? percent(n / total) : '—'));
      split.append(value);
    }
    const meter = el('div', '', 'analysis-meter');
    for (const [, n] of parts) {
      const segment = el('div');
      segment.style.width = (total ? n * 100 / total : 0) + '%';
      meter.append(segment);
    }
    summary.replaceChildren(el('strong', '메인 덱 ' + total + '장'), split, meter);
    if (selected === inventoryTab) return inventoryAnalysis(panel, state);
    if (selected === 0) return composition(panel, state);
    if (deck.code && (total !== 50 || Object.values(deck.cheer_deck).reduce((a,b) => a+b,0) !== 20)) {
      panel.append(note('일부 카드가 누락된 대회 덱은 비교에서 제외해요. Deck Log 원본을 확인해 주세요.'));
      return;
    }
    if (!key) {
      panel.append(note(unresolved ? '미확인 카드가 있어 유형을 판별할 수 없어요.' : '오시 1장과 메인 덱의 홀로멤을 선택해 주세요.'));
      return;
    }
    if (failed) {
      panel.append(note('대회 통계를 불러오지 못했어요. 구성 분석은 계속 이용할 수 있어요.'),
        action('다시 시도', () => { load(); render(); }));
      return;
    }
    if (!snapshot) {
      panel.append(note('대회 통계를 불러오는 중…'));
      load();
      return;
    }
    Object.assign(state, { snapshot, strategy });
    const periods = periodsFor(snapshot, key);
    const leader = nameOf(oshi);
    const main = nameOf(members[0].number);
    const title = el('strong', leader === main ? leader : leader + ' 오시 · ' + main + ' 주력');
    if (!periods.all) {
      panel.append(title, note('같은 오시 카드와 주력 홀로멤 조합의 대회 기록이 없어요.'));
      return;
    }
    const months = Object.keys(periods).filter(m => m !== 'all').sort().reverse();
    const recent = months.find(m => m < snapshot.snapshotDate.slice(0, 7) && periods[m].size >= 10);
    const eventMonth = deck.event_date?.slice(0, 7);
    if (!periods[period]) period = periods[eventMonth] ? eventMonth : recent ?? 'all';
    const group = periods[period];
    const scope = el('div', '', 'analysis-scope');
    const info = el('div');
    info.append(title, el('small', oshi + ' · 입상 덱 ' + group.size.toLocaleString('ko') + '개'));
    const select = el('select');
    select.setAttribute('aria-label', '비교 기간');
    for (const month of [...months, 'all']) select.add(new Option(month === 'all' ? '전체 기간' : month, month));
    select.value = period;
    select.addEventListener('change', () => {
      period = select.value;
      render();
      panel.querySelector('select').focus({preventScroll: true});
    });
    scope.append(info, select);
    panel.append(scope);
    if (!strategy) panel.append(note('전략 해설을 불러오지 못해 카드 효과와 통계만 표시해요.'));
    if (group.size < 10) panel.append(note('표본이 10개 미만이에요. 전체 기간도 함께 확인해 보세요.'));
    if (members.length > 1 && members[0].total === members[1].total) panel.append(note('최다 매수 멤버가 여럿이라 ' + main + ' 기준으로 분류했어요.'));
    const add = addCard && (card => {
      const scroll = dialog.scrollTop;
      addCard(card);
      const row = panel.querySelector('[data-number="' + CSS.escape(card.cardNumber) + '"]');
      if (row) {
        row.open = true;
        (row.querySelector('button:enabled') ?? row.querySelector('summary')).focus({preventScroll: true});
      } else controls[selected].focus();
      dialog.scrollTop = scroll;
      message.textContent = nameOf(card.cardNumber) + ' 1장 추가 · 메인 덱 ' + state.analysis.total + '장';
    });
    if (selected === 1) comparison(panel, state, group, strategy);
    else if (selected === 3) recommendations(panel, state, group, strategy, add, filters);
    else adoption(panel, state, group, strategy, add);
    panel.append(note(snapshot.snapshotDate + ' 수집본 · 오시 번호와 메인 덱에서 가장 많은 인쇄명 기준 · 개인전·트리오·예선 포함'));
  }

  function update(deck, catalog) {
    const nameOf = number => {
      const card = catalog.get(number);
      const ja = card?.translations?.ja?.name;
      return (originalOnly() ? ja : card?.name) ?? ja ?? number;
    };
    state = { deck, catalog, nameOf, translations: translations(), original: originalOnly(), analysis: analyzeDeck(deck, catalog) };
    message.textContent = '';
    render();
  }

  return {
    open(deck, catalog) {
      period = undefined;
      filters = {};
      selected = deck.code ? 1 : 0;
      update(deck, catalog);
      dialog.showModal();
      dialog.scrollTop = 0;
    },
    update,
  };
}
