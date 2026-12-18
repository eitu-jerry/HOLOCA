import { extraDebutNumbers } from './data/extra-debut-cards.mjs';

export const traitLabels = {
  buzzDown: 'Buzz 다운 시 라이프 −2',
  noBloom: 'Spot 블룸 불가',
  unlimited: '매수 제한 없음',
  alternateName: '다른 이름으로도 취급',
};

// Only a card's own Extra lines define traits. Abilities may quote those lines as search targets.
export function extraTrait(card, sentence) {
  const line = sentence.normalize('NFKC').trim();
  if (card.cardTypeCode === 'buzzCharacter' && line === 'このホロメンがダウンした時、自分のライフ-2') return 'buzzDown';
  if (card.bloomLevelCode === 'spot' && line === 'このホロメンはBloomできない') return 'noBloom';
  if (card.cardTypeCode === 'character' && line === 'このホロメンはデッキに何枚でも入れられる') return 'unlimited';
  if (/^この(?:ホロメン|ツール|イベント)は(?:〈[^〉]+〉)+としても扱う$/.test(line)) return 'alternateName';
}

export function cardTraits(card) {
  if (!card) return [];
  // Some printings omit the reminder text, but the card type still applies.
  const traits = new Set();
  if (card.cardTypeCode === 'buzzCharacter') traits.add('buzzDown');
  if (card.bloomLevelCode === 'spot') traits.add('noBloom');
  if (extraDebutNumbers.has(card.cardNumber)) traits.add('unlimited');
  const ja = card.translations?.ja;
  const lines = [ja?.extra, ...(ja?.originalSections ?? [])
    .filter(([heading]) => heading === 'エクストラ').map(([, text]) => text)];
  for (const line of lines) {
    for (const sentence of line?.split('。') ?? []) {
      const trait = extraTrait(card, sentence);
      if (trait) traits.add(trait);
    }
  }
  return [...traits];
}

export function populateTraitFilter(select, selected = '') {
  for (const [key, label] of Object.entries(traitLabels)) select.append(new Option(label, key));
  select.value = Object.hasOwn(traitLabels, selected) ? selected : '';
}
