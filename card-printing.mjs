export function printingKey(imageUrl) {
  return imageUrl?.split(/[?#]/u, 1)[0].split('/').pop() || null;
}

export function findPrinting(cards, imageUrl) {
  const key = printingKey(imageUrl);
  return key ? cards.find((card) => printingKey(card.image) === key || printingKey(card.imageUrl) === key) : undefined;
}
