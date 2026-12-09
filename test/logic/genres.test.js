import { test } from 'node:test';
import assert from 'node:assert/strict';
import { genreLabel } from '../../js/logic/genres.js';

test('genreLabel memetakan Cerita Fiksi menjadi Fiksi Ilmiah', () => {
  assert.equal(genreLabel('Cerita Fiksi'), 'Fiksi Ilmiah');
});

test('genreLabel membiarkan genre lain apa adanya', () => {
  assert.equal(genreLabel('Drama'), 'Drama');
  assert.equal(genreLabel('Aksi'), 'Aksi');
});
