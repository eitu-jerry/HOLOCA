import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { review } from '../translation-lookup.mjs';
import { builderPrintingKey, mergeCardPreviews } from '../card-previews.mjs';
import { prepareCards } from '../deck-builder-catalog.mjs';
import { cardGroup } from '../deck-builder-model.mjs';
import { oshiPowerCosts } from '../data/oshi-power-costs.mjs';
import { extraDebutNumbers } from '../data/extra-debut-cards.mjs';

export function lostTranslations(before, after, dict) {
  const current = new Set(review(after, dict).map(row => row.key));
  return review(before, dict).filter(row => row.key && !current.has(row.key)).map(row => row.key);
}

const read = path => JSON.parse(readFileSync(path, 'utf8'));
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cards = read('.official/candidate.json');
  const previews = read('data/card-previews.json');
  const old = read('data/official-cards.json');
  const dict = read('data/local-ko-translations.json');
  const byId = new Map(cards.map(card => [card.id, card]));
  const lost = old.flatMap(card => lostTranslations(card, byId.get(card.id), dict).map(key => ({ id: card.id, key })));
  const costChanges = [];
  const keys = new Set();
  const conflicts = [];
  if (prepareCards([], cards).length !== cards.length) conflicts.push('builder');
  const extra = new Set();
  for (const card of cards) {
    const { cardNumber, translations: { ja } } = card;
    if (!cardGroup(card.cardTypeCode)) conflicts.push(card.id);
    if (ja.extra?.includes('このホロメンはデッキに何枚でも入れられる')) extra.add(cardNumber);
    for (const [field, cost] of Object.entries(oshiPowerCosts[cardNumber] ?? {})) {
      if (String(ja[field]?.cost) !== String(cost)) costChanges.push({ id: card.id, cardNumber, field, cost, official: ja[field]?.cost });
    }
  }
  const merged = mergeCardPreviews(cards, previews);
  for (const card of merged) {
    const key = card.cardNumber + ':' + builderPrintingKey(card);
    if (keys.has(key)) conflicts.push(key);
    keys.add(key);
  }
  const missingPreviews = previews.filter(c => !keys.has(c.cardNumber + ':' + c.preview.id));
  const missingKeys = old.filter(c => builderPrintingKey(c) !== builderPrintingKey(byId.get(c.id))).map(c => c.id);
  const missingExtras = [...extraDebutNumbers].filter(n => !extra.has(n));
  console.log(JSON.stringify({ lost, costChanges, conflicts, missingKeys, missingExtras, missingPreviews,
    restored: old.length - missingKeys.length, previews: previews.length, matched: merged.filter(c => c.officialPrinting).length,
    addedExtras: [...extra].filter(n => !extraDebutNumbers.has(n)) }, null, 2));
}
