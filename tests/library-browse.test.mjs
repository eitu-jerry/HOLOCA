import assert from 'node:assert/strict';
import test from 'node:test';
import { artworkSwipeDirection, featuredBoosters, libraryEmptyMessage } from '../library-browse.mjs';

test('artwork swipes distinguish horizontal gestures from taps and scrolling', () => {
  assert.equal(artworkSwipeDirection(-58, 12), 1);
  assert.equal(artworkSwipeDirection(58, 12), -1);
  assert.equal(artworkSwipeDirection(35, 0), 0);
  assert.equal(artworkSwipeDirection(60, 45), 0);
});

test('features the highest released booster and the highest upcoming booster separately', () => {
  const card = (cardNumber, preview, image = 'cover.png') => ({
    cardNumber, preview, image, cardSets: ['ブースターパック ' + cardNumber.split('-')[0]],
  });
  const released = card('hBP09-001');
  const upcoming = card('hBP10-001', { releaseDate: '2026-12-18' });
  const promo = card('hPR-999', { releaseDate: '2026-12-28' });
  const alternate = card('hBP10-001', upcoming.preview);
  assert.deepEqual(featuredBoosters([card('hBP08-001'), released, upcoming, alternate, promo], '2026-12-09'), [released, upcoming]);
  assert.deepEqual(featuredBoosters([released, upcoming, promo], '2026-12-18'), [upcoming]);
});

test('uses an illustrated card when a booster has multiple candidates', () => {
  const withoutImage = { cardNumber: 'hBP09-001', cardSets: ['ブースターパック X'] };
  const illustrated = { ...withoutImage, cardNumber: 'hBP09-002', image: 'cover.png' };
  assert.deepEqual(featuredBoosters([withoutImage, illustrated], '2026-12-09'), [illustrated]);
});

test('empty states suggest different recoveries for filters and text queries', () => {
  assert.match(libraryEmptyMessage(true), /필터를 해제/);
  assert.match(libraryEmptyMessage(false), /카드 번호|별칭/);
});
