const indexes = new WeakMap();
const compact = text => text.replace(/\s+/gu, '');

export function lookup(dictionary, text) {
  if (!text) return { status: 'empty' };
  if (Object.hasOwn(dictionary, text)) return { status: 'exact', key: text };
  let index = indexes.get(dictionary);
  if (!index) {
    index = new Map();
    for (const key of Object.keys(dictionary)) {
      const normalized = compact(key);
      const prior = index.get(normalized);
      const lf = value => value.replaceAll('\r\n', '\n');
      if (prior && lf(prior) === lf(key) && lf(dictionary[prior]) === lf(dictionary[key])) {
        index.set(normalized, key.includes('\r') ? prior : key);
      } else index.set(normalized, index.has(normalized) ? null : key);
    }
    indexes.set(dictionary, index);
  }
  const key = index.get(compact(text));
  if (key === null) return { status: 'collision' };
  if (key) return { status: 'whitespace', key };
  return { status: /[ぁ-ゖァ-ヺ々㐀-鿿]/u.test(text) ? 'missing' : 'literal' };
}

export function usePrinted(item, dict) {
  return item?.printed && lookup(dict, item.printed).key &&
    ![item.name, item.effect].filter(Boolean).every(text => lookup(dict, text).status === 'exact');
}

export function review(card, dictionary) {
  const rows = [];
  const ja = card.translations.ja;
  function add(field, text) {
    if (text) rows.push({ field, text, ...lookup(dictionary, text) });
  }
  function skill(field, item) {
    if (usePrinted(item, dictionary)) add(field + '.printed', item.printed);
    else {
      add(field + '.name', item?.name);
      add(field + '.effect', item?.effect);
    }
  }
  for (const key of ['name', 'abilityText', 'extra']) add(key, ja[key]);
  for (const key of ['stageSkill', 'oshiSkill', 'spOshiSkill', 'keyword']) skill(key, ja[key]);
  ja.arts?.forEach((art, i) => skill('arts.' + i, art));
  ja.qa_items?.forEach((qa, i) => {
    add('qa_items.' + i + '.question', qa.question);
    add('qa_items.' + i + '.answer', qa.answer);
  });
  ja.originalSections?.forEach(([, text], i) => add('originalSections.' + i, text));
  return rows;
}
