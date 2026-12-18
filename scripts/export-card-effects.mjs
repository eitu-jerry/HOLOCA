import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { translatedField } from '../card-data.mjs';
import { analyzeCardEffects, effectGroups, effectLabels } from '../card-effects.mjs';
import { traitLabels } from '../card-traits.mjs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const dictionary = read('local-ko-translations');
const printings = read('official-cards');
const byNumber = new Map(printings.map(card => [card.cardNumber, card]));
const cards = Array.from(byNumber.values(), card => {
  const { cardNumber, cardTypeCode, id, translations } = card;
  const originalName = translations.ja.name;
  const translated = translatedField(dictionary, undefined, originalName);
  const { categories, effects, traits } = analyzeCardEffects(card);
  const status = cardTypeCode === 'supportCheer' ? 'basicCheer'
    : categories.length ? 'classified' : effects.length ? 'unclassified'
    : traits.length ? 'traitsOnly' : 'noEffectText';
  return {
    cardNumber, printingId: id, name: translated.text ?? translated, originalName, cardTypeCode,
    bloomLevelCode: card.bloomLevelCode, traits, traitNames: traits.map(key => traitLabels[key]),
    extraText: translations.ja.extra,
    status, categories, categoryNames: categories.map(key => effectLabels[key]), effects,
  };
});

const dir = new URL('../outputs/', import.meta.url);
mkdirSync(dir, { recursive: true });
const output = { printingCount: printings.length, cardCount: cards.length, effectGroups, traitLabels, cards };
writeFileSync(new URL('card-effects.json', dir), JSON.stringify(output, null, 2) + '\n');
console.log(cards.length + '종 중 개별 효과 ' + cards.filter(card => card.categories.length).length +
  '종, 기본 특성 ' + cards.filter(card => card.traits.length).length + '종 (중복 포함)');
