export function printingKey(imageUrl) {
  return imageUrl?.split(/[?#]/u, 1)[0].split('/').pop() || null;
}

export function findPrinting(cards, imageUrl) {
  const key = printingKey(imageUrl);
  if (!key) return;
  const matches = cards.filter(card => printingKey(card.image ?? card.imageUrl) === key);
  const exact = matches.filter(card => (card.image ?? card.imageUrl).split(/[?#]/u, 1)[0] === imageUrl.split(/[?#]/u, 1)[0]);
  if (exact.length === 1) return exact[0];
  if (matches.length === 1) return matches[0];
}
