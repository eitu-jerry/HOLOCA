const coarsePointer = globalThis.matchMedia?.('(pointer: coarse)') ?? { matches: false };

export const easeOut = 'cubic-bezier(.23, 1, .32, 1)';

export const motionTiming = {
  get selection() { return coarsePointer.matches ? 135 : 170; },
  get printing() { return coarsePointer.matches ? 150 : 135; },
  get artworkExpand() { return coarsePointer.matches ? 245 : 280; },
  get artworkCollapse() { return coarsePointer.matches ? 205 : 235; },
  get toastIn() { return coarsePointer.matches ? 170 : 190; },
  get toastOut() { return coarsePointer.matches ? 145 : 150; },
};
