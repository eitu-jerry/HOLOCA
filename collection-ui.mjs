import { collection } from './collection-store.mjs';
import { coverage, targets, ownedKey, wishKey } from './collection-model.mjs';
import { element as el } from './deck-view.mjs';

function button(text, label, click) {
  const b = el('button', text, 'secondary');
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.onclick = click;
  return b;
}

export function quantity(key, label, name) {
  const group = el('div', '', 'quantity');
  group.dataset.quantity = key;
  const input = el('input');
  input.type = 'number';
  input.min = 0;
  input.max = 1000;
  input.inputMode = 'numeric';
  input.setAttribute('aria-label', name + ' ' + label);
  async function change(n) {
    try { await collection.save({ [key]: n }); }
    catch (error) { window.alert(error.message); }
    paint(group);
  }
  input.onchange = () => change(input.valueAsNumber);
  input.onkeydown = event => {
    if (event.key === 'Enter') { event.preventDefault(); input.blur(); }
  };
  group.append(el('span', label),
    button('−', name + ' ' + label + ' 감소', () => change((collection.counts[key] || 0) - 1)),
    input, button('+', name + ' ' + label + ' 증가', () => change((collection.counts[key] || 0) + 1)));
  paint(group);
  return group;
}

function paint(group) {
  const n = collection.counts[group.dataset.quantity] || 0;
  const input = group.querySelector('input');
  input.value = collection.ready ? n : '';
  input.disabled = !collection.ready || collection.busy;
  const [minus, plus] = group.querySelectorAll('button');
  minus.disabled = input.disabled || !n;
  plus.disabled = input.disabled || n >= 1000;
}

function updateControls() {
  for (const group of document.querySelectorAll('[data-quantity]')) paint(group);
  for (const node of document.querySelectorAll('[data-stock]')) {
    const number = node.dataset.stock;
    const have = collection.owned[number] || 0;
    const need = Math.max(0, (collection.counts[wishKey(number)] || 0) - have);
    node.textContent = collection.error || (!collection.ready ? '컬렉션을 불러오는 중…'
      : '같은 번호 총 ' + have + '장' + (need ? ' · ' + need + '장 부족' : ''));
  }
}
collection.addEventListener('change', updateControls);
collection.addEventListener('busy', updateControls);

export function cardInventory(card) {
  collection.start();
  const block = el('details', '', 'card-inventory');
  block.append(el('summary', '보유 카드 · 위시리스트'));
  const stock = el('p', '', 'source-note');
  stock.dataset.stock = card.cardNumber;
  const link = el('a', '컬렉션 보기 →');
  link.href = './collection.html?q=' + encodeURIComponent(card.cardNumber);
  if (card.unknownPrinting) block.append(el('p', '판본을 확인할 수 없어 보유량은 컬렉션에서 수정해 주세요.'));
  else block.append(quantity(ownedKey(card), '이 판본 보유', card.cardNumber));
  block.append(quantity(wishKey(card.cardNumber), '목표 보유', card.cardNumber), stock, link);
  block.ontoggle = updateControls;
  return block;
}

export function inventoryAnalysis(panel, { deck, nameOf }) {
  collection.start();
  if (!collection.ready) {
    panel.append(el('p', collection.error || '컬렉션을 불러오는 중…'));
    if (collection.error) panel.append(button('다시 시도', '컬렉션 다시 시도', () => collection.refresh()));
    return;
  }
  const result = coverage(deck, collection.owned);
  const entries = Object.entries(result.missing);
  const link = el('a', '위시리스트 보기 →');
  link.href = './collection.html?view=wish';
  panel.append(el('h3', '보유 ' + result.held + ' / ' + result.required + '장'));
  for (const { label, held, required } of result.groups) {
    const line = el('div', '', 'coverage-line');
    const bar = el('progress');
    bar.max = required || 1;
    bar.value = held;
    bar.setAttribute('aria-label', label + ' 보유량');
    line.append(el('span', label), bar, el('span', held + ' / ' + required + '장'));
    panel.append(line);
  }
  if (!result.full) panel.append(el('p', '오시 1장, 메인 50장, 엘 20장이 모두 갖춰지지 않아 현재 목록만 계산했습니다.'));
  panel.append(el('p', '같은 카드 번호의 모든 판본을 합산합니다. 다른 덱에 사용한 카드도 포함합니다.'));
  if (entries.length) {
    panel.append(el('h3', '부족한 카드 ' + entries.length + '종 · ' + (result.required - result.held) + '장'));
    for (const [number, count] of entries) {
      const row = el('div', '', 'shortage-row');
      const a = el('a', nameOf(number) + ' · ' + number);
      a.href = './collection.html?q=' + encodeURIComponent(number);
      row.append(a, el('strong', count + '장 부족'));
      panel.append(row);
    }
    const patch = targets(result, collection.counts);
    if (Object.keys(patch).length) {
      const add = button('부족한 카드 위시리스트에 추가', '부족한 카드 위시리스트에 추가', async () => {
        add.disabled = true;
        try { await collection.save(patch); }
        catch (error) { window.alert(error.message); add.disabled = false; }
      });
      panel.append(add);
    } else panel.append(el('p', '부족한 카드가 모두 위시리스트에 반영되었습니다.'));
  } else if (result.complete) panel.append(el('p', '모든 카드를 보유하고 있어요.'));
  const footer = el('p');
  footer.append(link);
  panel.append(footer);
}
