import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGenres, manualPreviewModel } from '../../js/logic/manual-preview.js';

test('parseGenres memecah koma, memangkas, membuang kosong', () => {
  assert.deepEqual(parseGenres('Drama, Thriller,, '), ['Drama', 'Thriller']);
  assert.deepEqual(parseGenres(''), []);
});

test('manualPreviewModel caption film dengan tahun', () => {
  const m = manualPreviewModel({ type: 'film', title: 'Parasite', year: '2019', genres: 'Drama, Thriller' });
  assert.equal(m.caption, 'Film · 2019');
  assert.equal(m.title, 'Parasite');
  assert.deepEqual(m.genres, ['Drama', 'Thriller']);
});

test('manualPreviewModel series tanpa tahun dan judul kosong', () => {
  const m = manualPreviewModel({ type: 'series', title: '  ', year: '', genres: '' });
  assert.equal(m.caption, 'Series');
  assert.equal(m.title, 'Judul arsipmu');
  assert.deepEqual(m.genres, []);
});

test('manualPreviewModel tahun tidak valid diabaikan', () => {
  const m = manualPreviewModel({ type: 'film', title: 'X', year: 'abc', genres: '' });
  assert.equal(m.caption, 'Film');
});
