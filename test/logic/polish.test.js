import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTitle } from '../helpers.js';
import {
  formatNumberID,
  countUpValue,
  collectGenres,
  createDebouncedAutosave,
  glowColorFromPixels,
} from '../../js/logic/polish.js';

test('formatNumberID memakai titik ribuan dan koma desimal', () => {
  assert.equal(formatNumberID(1234567), '1.234.567');
  assert.equal(formatNumberID(8.5, 1), '8,5');
  assert.equal(formatNumberID(0), '0');
  assert.equal(formatNumberID(Number.NaN), '-');
});

test('countUpValue ease-out dan berakhir persis di target', () => {
  assert.equal(countUpValue(100, 0), 0);
  assert.equal(countUpValue(100, 1), 100);
  assert.equal(countUpValue(8.5, 2), 8.5);
  const mid = countUpValue(100, 0.5);
  assert.ok(mid > 50 && mid < 100, `ease-out harus di depan linear: ${mid}`);
});

test('collectGenres unik, urut jumlah terbanyak lalu abjad', () => {
  const titles = [
    makeTitle({ genres: ['Drama', 'Thriller'] }),
    makeTitle({ genres: ['Drama', 'Komedi'] }),
    makeTitle({ genres: ['Drama', ' '] }),
    makeTitle({ genres: null }),
  ];
  assert.deepEqual(collectGenres(titles), [
    { genre: 'Drama', count: 3 },
    { genre: 'Komedi', count: 1 },
    { genre: 'Thriller', count: 1 },
  ]);
  assert.deepEqual(collectGenres([]), []);
});

test('createDebouncedAutosave hanya menyimpan nilai terakhir setelah jeda', async () => {
  const saved = [];
  let timerFn = null;
  const autosave = createDebouncedAutosave({
    save: async (v) => { saved.push(v); },
    delay: 800,
    setTimer: (fn) => { timerFn = fn; return 1; },
    clearTimer: () => { timerFn = null; },
  });
  autosave.schedule('a');
  autosave.schedule('ab');
  autosave.schedule('abc');
  assert.deepEqual(saved, []);
  timerFn();
  await autosave.flush();
  assert.deepEqual(saved, ['abc']);
});

test('createDebouncedAutosave flush paksa dan cancel', async () => {
  const saved = [];
  const autosave = createDebouncedAutosave({
    save: async (v) => { saved.push(v); },
    setTimer: () => 1,
    clearTimer: () => {},
  });
  autosave.schedule('x');
  await autosave.flush();
  assert.deepEqual(saved, ['x']);
  autosave.schedule('y');
  autosave.cancel();
  await autosave.flush();
  assert.deepEqual(saved, ['x']);
  assert.equal(autosave.pending, false);
});

test('glowColorFromPixels mengambil warna dominan, gelap dilewati', () => {
  const data = new Uint8ClampedArray([
    200, 40, 30, 255,
    190, 50, 40, 255,
    0, 0, 0, 255,
    255, 255, 255, 255,
  ]);
  const glow = glowColorFromPixels(data);
  const [r, g, b] = glow.match(/\d+/g).map(Number);
  assert.ok(r > 150 && g < 90 && b < 90, glow);
  assert.equal(glowColorFromPixels(new Uint8ClampedArray([0, 0, 0, 255])), 'rgba(228, 192, 99, 0.45)');
});
