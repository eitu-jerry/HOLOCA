export const ownedKey = card => 'own:' + card.cardNumber + ':' + (card.id || card.preview?.id || 'other');
export const wishKey = number => 'wish:' + number;

export function totals(counts) {
  const owned = {};
  for (const [key, count] of Object.entries(counts)) {
    const [kind, number] = key.split(':');
    if (kind === 'own') owned[number] = (owned[number] || 0) + count;
  }
  return owned;
}

export function shopping(counts) {
  const owned = totals(counts);
  const list = {};
  for (const [key, target] of Object.entries(counts)) {
    if (!key.startsWith('wish:')) continue;
    const number = key.slice(5);
    const need = target - (owned[number] || 0);
    if (need > 0) list[number] = need;
  }
  return list;
}

export function coverage(deck, owned) {
  const needs = {}, missing = {}, groups = [];
  let required = 0, held = 0;
  for (const [key, label, size] of [['oshi_cards','오시',1],['main_deck','메인 덱',50],['cheer_deck','엘 덱',20]]) {
    const group = { label, size, required: 0, held: 0 };
    for (const [number, count] of Object.entries(deck[key] || {})) {
      const used = needs[number] || 0;
      const available = Math.max(0, (owned[number] || 0) - used);
      group.held += Math.min(count, available);
      group.required += count;
      needs[number] = used + count;
      if (available < count) missing[number] = (missing[number] || 0) + count - available;
    }
    groups.push(group);
    held += group.held;
    required += group.required;
  }
  const full = groups.every(group => group.required === group.size);
  return { groups, required, held, needs, missing, full, complete: full && required === held };
}

export function targets(result, counts) {
  const patch = {};
  for (const number of Object.keys(result.missing)) {
    const key = wishKey(number);
    if ((counts[key] || 0) < result.needs[number]) patch[key] = result.needs[number];
  }
  return patch;
}
