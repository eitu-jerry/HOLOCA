import { readFile } from 'node:fs/promises';
import { review } from '../translation-lookup.mjs';

const read = async path => JSON.parse(await readFile(path, 'utf8'));
const db = new URL('../data/official-cards.json', import.meta.url);
const [cards, dictionary, previous] = await Promise.all([
  read(process.argv[2] ?? db), read(new URL('../data/local-ko-translations.json', import.meta.url)), read(db),
]);
const old = new Map(previous.map(card => [card.id, card]));
const counts = {};
const entries = [];
const unique = new Map();
for (const card of cards) {
  const { id, cardNumber, imageUrl } = card;
  const before = old.get(id);
  const prior = new Map(before && review(before, dictionary).map(r => [r.field, r]));
  for (const row of review(card, dictionary)) {
    const earlier = prior.get(row.field);
    if (row.status === 'missing' && earlier?.key && earlier.text !== row.text) {
      row.status = 'possibleCorrection';
      row.previous = earlier.text;
    }
    if (/訂正|誤りがございました/u.test(row.text)) {
      row.correctionNotice = true;
      if (row.status === 'missing') row.status = 'possibleCorrection';
    }
    counts[row.status] = (counts[row.status] ?? 0) + 1;
    if (!unique.has(row.status)) unique.set(row.status, new Set());
    unique.get(row.status).add(row.text);
    entries.push({ cardNumber, id, imageUrl, url: 'https://hololive-official-cardgame.com/cardlist/?id=' + id, ...row });
  }
}
const summary = { counts, unique: Object.fromEntries([...unique].map(([k, v]) => [k, v.size])) };
console.error(JSON.stringify(summary));
console.log(JSON.stringify({ summary, entries }, null, 2));
