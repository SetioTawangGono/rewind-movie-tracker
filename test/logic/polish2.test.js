import test from 'node:test';
import assert from 'node:assert/strict';
import {
  swipeAction,
  swipeProgress,
  posterTransitionName,
  shareCardModel,
  serializeKoleksiState,
  parseKoleksiState,
} from '../../js/logic/polish2.js';

test('swipeAction: kanan +1, kiri tamat, di bawah ambang batal', () => {
  assert.equal(swipeAction(72), 'plus');
  assert.equal(swipeAction(200), 'plus');
  assert.equal(swipeAction(-72), 'done');
  assert.equal(swipeAction(-200), 'done');
  assert.equal(swipeAction(71), null);
  assert.equal(swipeAction(-71), null);
  assert.equal(swipeAction(0), null);
  assert.equal(swipeAction(NaN), null);
  assert.equal(swipeAction(50, 40), 'plus');
});

test('swipeProgress: 0..1 menuju ambang', () => {
  assert.equal(swipeProgress(0), 0);
  assert.equal(swipeProgress(36), 0.5);
  assert.equal(swipeProgress(-72), 1);
  assert.equal(swipeProgress(500), 1);
  assert.equal(swipeProgress(NaN), 0);
});

test('posterTransitionName: unik dan aman', () => {
  assert.equal(posterTransitionName('abc-123'), 'poster-abc-123');
  assert.equal(posterTransitionName('a/b c'), 'poster-a-b-c');
  assert.equal(posterTransitionName(''), '');
  assert.equal(posterTransitionName(null), '');
});

test('shareCardModel: baris skor lengkap format Indonesia', () => {
  const model = shareCardModel(
    { title: 'Parasite', type: 'film', year: 2019, rating: 9, notes: 'Tajam.' },
    {
      imdb: { rating: 8.5 },
      rottenTomatoes: { tomatometer: 99, audienceScore: 90 },
      metacritic: { metascore: 96 },
      letterboxd: { rating: 4.55 },
    },
  );
  assert.equal(model.title, 'Parasite');
  assert.equal(model.meta, 'Film · 2019');
  assert.deepEqual(model.rows, [
    { label: 'Rating kamu', value: '9/10' },
    { label: 'IMDb', value: '8,5/10' },
    { label: 'Rotten Tomatoes', value: '99%' },
    { label: 'Metacritic', value: '96/100' },
    { label: 'Letterboxd', value: '4,5/5' },
  ]);
  assert.equal(model.notes, 'Tajam.');
});

test('shareCardModel: skor kosong dibuang, catatan panjang dipotong', () => {
  const model = shareCardModel(
    { title: 'X', type: 'series', year: null, rating: null, notes: 'a'.repeat(300) },
    null,
  );
  assert.deepEqual(model.rows, []);
  assert.equal(model.meta, 'Series');
  assert.ok(model.notes.length <= 180);
  assert.ok(model.notes.endsWith('…'));
});

test('state koleksi: serialize/parse bolak-balik, rusak jadi null', () => {
  const state = { q: 'dune', status: 'selesai', type: 'film', genre: 'Drama', year: '2019', ratingMin: '8', scrollY: 640 };
  assert.deepEqual(parseKoleksiState(serializeKoleksiState(state)), state);
  assert.equal(parseKoleksiState(''), null);
  assert.equal(parseKoleksiState('bukan json'), null);
  assert.equal(parseKoleksiState('42'), null);
  assert.equal(parseKoleksiState(serializeKoleksiState({ scrollY: -5 })).scrollY, 0);
});

test('state koleksi basi divalidasi, tidak crash', () => {
  const s = parseKoleksiState(JSON.stringify({
    q: 42, status: 'ngawur', type: 'buku', genre: 'Drama', year: 'abc', ratingMin: '99', scrollY: -5,
  }));
  assert.deepEqual(s, { q: '', status: '', type: '', genre: 'Drama', year: '', ratingMin: '', scrollY: 0 });
});
