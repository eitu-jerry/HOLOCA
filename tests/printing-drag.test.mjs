import assert from 'node:assert/strict';
import test from 'node:test';
import { printingDragDirection, springPositions } from '../printing-drag.mjs';

test('a deliberate drag or flick can change the printing', () => {
  assert.equal(printingDragDirection(-85, 12, -.1, 320), 1);
  assert.equal(printingDragDirection(34, 5, .72, 320), -1);
  assert.equal(printingDragDirection(34, 5, -.72, 320), 0);
  assert.equal(printingDragDirection(35, 64, .9, 320), 0);
  assert.equal(printingDragDirection(8, 0, .9, 320), 0);
});

test('spring release carries momentum and returns to its exact resting position', () => {
  const fastReturn = springPositions(32, -.7);
  const stationaryReturn = springPositions(32, 0);
  assert.equal(fastReturn[0], 32);
  assert.ok(fastReturn[1] < stationaryReturn[1]);
  assert.ok(fastReturn.some((position) => position < 0));
  assert.equal(fastReturn.at(-1), 0);
});
