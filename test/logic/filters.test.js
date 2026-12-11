import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTitle } from '../helpers.js';
import { filterTitles, resultCountLabel, hasActiveFilters } from '../../js/logic/filters.js';

function sample() {
  return [
    makeTitle({ id: 'a', title: 'Inception', type: 'film', status: 'selesai', genres: ['Sci-Fi', 'Action'], year: 2010, rating: 9, created_at: '2026-01-01T00:00:00.000Z' }),
    makeTitle({ id: 'b', title: 'Dark', type: 'series', status: 'sedang_ditonton', genres: ['Mystery'], year: 2017, rating: 8, created_at: '2026-03-01T00:00:00.000Z' }),
    makeTitle({ id: 'c', title: 'Interstellar', type: 'film', status: 'mau_ditonton', genres: ['Sci-Fi'], year: 2014, rating: null, created_at: '2026-02-01T00:00:00.000Z' }),
  ];
}

test('filterTitles tanpa filter mengurutkan created_at terbaru dulu', () => {
  assert.deepEqual(filterTitles(sample(), {}).map((t) => t.id), ['b', 'c', 'a']);
});

test('filterTitles menerapkan semua filter sekaligus (AND)', () => {
  const result = filterTitles(sample(), {
    type: 'film',
    status: 'selesai',
    genre: 'Sci-Fi',
    year: 2010,
    minRating: 9,
    query: 'incep',
  });
  assert.deepEqual(result.map((t) => t.id), ['a']);
});

test('filterTitles query tidak peka huruf besar', () => {
  assert.deepEqual(filterTitles(sample(), { query: 'DARK' }).map((t) => t.id), ['b']);
});

test('filterTitles minRating mengecualikan rating kosong', () => {
  assert.deepEqual(filterTitles(sample(), { minRating: 1 }).map((t) => t.id), ['b', 'a']);
});

test('filterTitles tidak mengubah array masukan', () => {
  const ts = sample();
  filterTitles(ts, { type: 'film' });
  assert.deepEqual(ts.map((t) => t.id), ['a', 'b', 'c']);
});

test('filterTitles tahan created_at rusak', () => {
  const ts = [
    makeTitle({ id: 'x', created_at: 'bukan-tanggal' }),
    makeTitle({ id: 'y', created_at: '2026-05-01T00:00:00.000Z' }),
  ];
  const out = filterTitles(ts, {});
  assert.equal(out[0].id, 'y');
});

test('resultCountLabel total, tersaring, dan kosong', () => {
  assert.equal(resultCountLabel(14, 14), '14 judul');
  assert.equal(resultCountLabel(3, 14), '3 dari 14 judul');
  assert.equal(resultCountLabel(0, 14), '0 dari 14 judul');
  assert.equal(resultCountLabel(0, 0), '0 judul');
});

test('hasActiveFilters hanya true bila ada filter non-bawaan', () => {
  assert.equal(hasActiveFilters({}), false);
  assert.equal(hasActiveFilters({ query: '' }), false);
  assert.equal(hasActiveFilters({ status: 'selesai' }), true);
  assert.equal(hasActiveFilters({ year: 2019 }), true);
  assert.equal(hasActiveFilters({ minRating: 8 }), true);
});
