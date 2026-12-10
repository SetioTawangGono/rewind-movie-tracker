import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickRecommendationSource, recommendationHeading, formatAverageRating } from '../../js/logic/saran.js';

const t = (over) => ({ tmdb_id: 1, type: 'film', title: 'Judul', status: 'mau_ditonton', rating: null, created_at: '2026-12-01', ...over });

test('pickRecommendationSource utamakan selesai rating tertinggi', () => {
  const source = pickRecommendationSource([
    t({ tmdb_id: 1, title: 'Baru', status: 'sedang_ditonton', created_at: '2026-12-10' }),
    t({ tmdb_id: 2, title: 'Tamat Biasa', status: 'selesai', rating: 7 }),
    t({ tmdb_id: 3, title: 'Tamat Favorit', status: 'selesai', rating: 10 }),
  ]);
  assert.equal(source.title, 'Tamat Favorit');
});

test('pickRecommendationSource seri rating dimenangkan yang terbaru', () => {
  const source = pickRecommendationSource([
    t({ tmdb_id: 1, title: 'Lama', status: 'selesai', rating: 9, created_at: '2026-11-01' }),
    t({ tmdb_id: 2, title: 'Baru', status: 'selesai', rating: 9, created_at: '2026-12-09' }),
  ]);
  assert.equal(source.title, 'Baru');
});

test('pickRecommendationSource fallback sedang lalu mau ditonton terbaru', () => {
  assert.equal(pickRecommendationSource([
    t({ tmdb_id: 1, title: 'Mau', status: 'mau_ditonton', created_at: '2026-12-10' }),
    t({ tmdb_id: 2, title: 'Jalan', status: 'sedang_ditonton', created_at: '2026-12-01' }),
  ]).title, 'Jalan');
  assert.equal(pickRecommendationSource([
    t({ tmdb_id: 1, title: 'Mau Lama', created_at: '2026-12-01' }),
    t({ tmdb_id: 2, title: 'Mau Baru', created_at: '2026-12-10' }),
  ]).title, 'Mau Baru');
});

test('pickRecommendationSource abaikan judul tanpa tmdb_id dan koleksi kosong', () => {
  assert.equal(pickRecommendationSource([]), null);
  assert.equal(pickRecommendationSource([t({ tmdb_id: null, status: 'selesai', rating: 10 })]), null);
});

test('recommendationHeading mengikuti status sumber', () => {
  assert.equal(recommendationHeading(t({ title: 'Breaking Bad', status: 'selesai' })), 'Karena kamu menamatkan Breaking Bad');
  assert.equal(recommendationHeading(t({ title: 'Dark', status: 'sedang_ditonton' })), 'Karena kamu sedang menonton Dark');
  assert.equal(recommendationHeading(t({ title: 'Dune', status: 'mau_ditonton' })), 'Karena kamu mau menonton Dune');
});

test('formatAverageRating koma Indonesia satu desimal', () => {
  assert.equal(formatAverageRating(8.666), '8,7');
  assert.equal(formatAverageRating(9), '9,0');
  assert.equal(formatAverageRating(null), null);
  assert.equal(formatAverageRating(undefined), null);
});
