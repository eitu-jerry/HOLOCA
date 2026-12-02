import { readFile } from 'node:fs/promises';

const wikiPath = process.argv[2];
if (!wikiPath) {
  console.error('Usage: node scripts/pending-translations.mjs <wiki-cards.json>');
  process.exit(1);
}

const [wiki, official, saved] = await Promise.all([
  readFile(wikiPath, 'utf8').then(JSON.parse),
  readFile(new URL('../data/official-cards.json', import.meta.url), 'utf8').then(JSON.parse),
  readFile(new URL('../data/local-ko-translations.json', import.meta.url), 'utf8').then(JSON.parse),
]);
const wikiNumbers = new Set(wiki.map(({ cardNumber }) => cardNumber));
const missing = new Map();

function add(text, cardNumber, field) {
  if (typeof text !== 'string' || !/[ぁ-ゖァ-ヺ々㐀-鿿]/u.test(text) || Object.hasOwn(saved, text)) return;
  if (!missing.has(text)) missing.set(text, { text, fields: new Set(), cardNumbers: new Set() });
  const entry = missing.get(text);
  entry.fields.add(field);
  entry.cardNumbers.add(cardNumber);
}

for (const { cardNumber, translations: { ja } } of [...wiki, ...official.filter((card) => !wikiNumbers.has(card.cardNumber))]) {
  if (!ja) continue;
  for (const field of ['name', 'abilityText', 'extra']) add(ja[field], cardNumber, field);
  for (const field of ['oshiSkill', 'spOshiSkill', 'keyword']) {
    add(ja[field]?.name, cardNumber, `${field}.name`);
    add(ja[field]?.effect, cardNumber, `${field}.effect`);
  }
  for (const art of ja.arts ?? []) {
    add(art.name, cardNumber, 'arts.name');
    add(art.effect, cardNumber, 'arts.effect');
  }
  for (const item of ja.qa_items ?? []) {
    add(item.question, cardNumber, 'qa.question');
    add(item.answer, cardNumber, 'qa.answer');
  }
  for (const [, text] of ja.originalSections ?? []) add(text, cardNumber, 'originalSection');
}

const entries = [...missing.values()].sort((a, b) => a.text.localeCompare(b.text, 'ja'));
console.log(JSON.stringify(entries.map(({ text, fields, cardNumbers }) => {
  const title = [...fields].some((field) => field.endsWith('.name')) ? text
    : fields.has('originalSection') ? text.split('\n', 1)[0] : '';
  const expressiveTitle = /[♡♥♪♫☆★～〜]|[ぁ-ゖァ-ヶ](?:[・･][ぁ-ゖァ-ヶ]){2,}|[ぁ-ゖ][ゾヨネワッ](?=[♡♥♪♫☆★～〜ー！？!?\s]|$)|^[ぁ-ゖ]*[ぁぃぅぇぉ][ぁ-ゖ]*[～〜ー]/u;
  return {
    text, fields: [...fields], cardNumbers: [...cardNumbers].sort(),
    ...(expressiveTitle.test(title) ? { needsTitleReview: true } : {}),
  };
}), null, 2));
