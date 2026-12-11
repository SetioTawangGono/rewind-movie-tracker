import test from 'node:test';
import assert from 'node:assert/strict';
import { starClickValue, ratingToStars, starState, ratingStarLabel } from '../../js/logic/detail.js';
import { isDragExceeded, railEdges, wheelScrollAmount } from '../../js/logic/rail.js';

test('bintang setengah: klik kiri setengah, kanan penuh, skala database 10', () => {
  assert.equal(starClickValue(1, 0.2), 1);
  assert.equal(starClickValue(1, 0.8), 2);
  assert.equal(starClickValue(4, 0.49), 7);
  assert.equal(starClickValue(4, 0.5), 8);
  assert.equal(starClickValue(5, 0.1), 9);
  assert.equal(starClickValue(5, 1), 10);
  assert.equal(starClickValue(0, 0.5), null);
  assert.equal(starClickValue(6, 0.5), null);
  assert.equal(starClickValue(3, NaN), null);
});

test('ratingToStars dan starState memecah nilai ganjil jadi setengah', () => {
  assert.deepEqual(ratingToStars(7), { full: 3, half: true });
  assert.deepEqual(ratingToStars(8), { full: 4, half: false });
  assert.deepEqual(ratingToStars(10), { full: 5, half: false });
  assert.deepEqual(ratingToStars(null), { full: 0, half: false });
  assert.equal(starState(7, 3), 'full');
  assert.equal(starState(7, 4), 'half');
  assert.equal(starState(7, 5), 'empty');
  assert.equal(starState(null, 1), 'empty');
  assert.equal(ratingStarLabel(7), '7 dari 10');
  assert.equal(ratingStarLabel(9), '9 dari 10');
  assert.equal(ratingStarLabel(10), '10 dari 10');
  assert.equal(ratingStarLabel(null), null);
});

test('drag rel: di bawah ambang klik, di atas ambang geser', () => {
  assert.equal(isDragExceeded(0), false);
  assert.equal(isDragExceeded(6), false);
  assert.equal(isDragExceeded(7), true);
  assert.equal(isDragExceeded(-20), true);
  assert.equal(isDragExceeded(NaN), false);
});

const metrics = { scrollLeft: 0, scrollWidth: 1200, clientWidth: 600 };

test('roda vertikal diterjemahkan horizontal selama rel belum mentok', () => {
  assert.equal(wheelScrollAmount({ deltaX: 0, deltaY: 120, ...metrics }), 120);
  assert.equal(wheelScrollAmount({ deltaX: 0, deltaY: -120, ...metrics, scrollLeft: 300 }), -120);
  assert.equal(wheelScrollAmount({ deltaX: 0, deltaY: 3, deltaMode: 1, ...metrics }), 48);
});

test('roda di mentok tidak dicegat, halaman scroll normal', () => {
  assert.equal(wheelScrollAmount({ deltaX: 0, deltaY: 120, ...metrics, scrollLeft: 600 }), 0);
  assert.equal(wheelScrollAmount({ deltaX: 0, deltaY: -120, ...metrics, scrollLeft: 0 }), 0);
  assert.equal(wheelScrollAmount({ deltaX: 0, deltaY: 120, scrollLeft: 0, scrollWidth: 500, clientWidth: 600 }), 0);
});

test('trackpad horizontal dominan dibiarkan native', () => {
  assert.equal(wheelScrollAmount({ deltaX: 80, deltaY: 10, ...metrics }), 0);
  assert.equal(wheelScrollAmount({ deltaX: 0, deltaY: 0, ...metrics }), 0);
});

test('railEdges tahu arah mana yang masih bisa digeser', () => {
  assert.deepEqual(railEdges(metrics), { canPrev: false, canNext: true, max: 600 });
  assert.deepEqual(railEdges({ ...metrics, scrollLeft: 600 }), { canPrev: true, canNext: false, max: 600 });
  assert.deepEqual(railEdges({ scrollLeft: 0, scrollWidth: 400, clientWidth: 600 }),
    { canPrev: false, canNext: false, max: 0 });
});
