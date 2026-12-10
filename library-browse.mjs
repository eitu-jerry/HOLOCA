import { previewLabel } from './card-previews.mjs';

export function featuredBoosters(cards, date) {
  const featured = new Map();
  for (const card of cards) {
    const set = /^hBP(\d+)-/i.exec(card.cardNumber);
    if (!set || !card.cardSets?.[0]?.startsWith('ブースターパック')) continue;
    const number = Number(set[1]);
    const kind = previewLabel(card, date).startsWith('선공개') ? 'upcoming' : 'released';
    const previous = featured.get(kind);
    if (!previous || number > previous.number || (number === previous.number && !previous.card.image && card.image)) {
      featured.set(kind, { number, card });
    }
  }
  return ['released', 'upcoming'].flatMap((kind) => featured.has(kind) ? [featured.get(kind).card] : []);
}

export function libraryEmptyMessage(hasFilters) {
  return hasFilters
    ? '검색 결과가 없어요. 적용된 필터를 해제하거나 검색어를 바꿔 보세요.'
    : '검색 결과가 없어요. 카드 번호나 다른 이름·별칭으로 검색해 보세요.';
}

export function artworkSwipeDirection(dx, dy) {
  if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}
