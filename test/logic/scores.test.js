import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTitle } from '../helpers.js';
import {
  isScoresStale,
  hasAnyScore,
  formatDecimalID,
  formatVotesID,
  formatRuntimeID,
} from '../../js/logic/scores.js';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const daysAgo = (d) => new Date(NOW.getTime() - d * 24 * 60 * 60 * 1000).toISOString();
const SCORES = { imdb: { rating: 9.5 }, rottenTomatoes: { tomatometer: 90 }, metacritic: { metascore: 80 }, letterboxd: { rating: 4 } };

test('isScoresStale: kosong, segar 6 hari, usang 8 hari', () => {
  assert.equal(isScoresStale(makeTitle({ scores: null }), NOW), true);
  assert.equal(
    isScoresStale(makeTitle({ scores: SCORES, scores_updated_at: daysAgo(6) }), NOW),
    false,
  );
  assert.equal(
    isScoresStale(makeTitle({ scores: SCORES, scores_updated_at: daysAgo(8) }), NOW),
    true,
  );
  assert.equal(
    isScoresStale(makeTitle({ scores: SCORES, scores_updated_at: 'rusak' }), NOW),
    true,
  );
});

test('hasAnyScore', () => {
  assert.equal(hasAnyScore(null), false);
  assert.equal(hasAnyScore({ imdb: null, rottenTomatoes: null }), false);
  assert.equal(hasAnyScore(SCORES), true);
});

test('format angka Indonesia', () => {
  assert.equal(formatDecimalID(9.5), '9,5');
  assert.equal(formatDecimalID(87, 0), '87');
  assert.equal(formatDecimalID(4.0), '4');
  assert.equal(formatVotesID(2100000), '2,1 jt');
  assert.equal(formatVotesID(484000), '484 rb');
  assert.equal(formatVotesID(1500), '1,5 rb');
  assert.equal(formatVotesID(484), '484');
  assert.equal(formatRuntimeID(49), '49 mnt');
  assert.equal(formatRuntimeID(132), '2 j 12 mnt');
  assert.equal(formatRuntimeID(120), '2 j');
  assert.equal(formatRuntimeID(2995), '');
});

test('skor parsial hanya segar 2 menit, bukan 7 hari', () => {
  const partial = { imdb: { rating: 8 }, rottenTomatoes: null, metacritic: null, letterboxd: null };
  const minsAgo = (m) => new Date(NOW.getTime() - m * 60 * 1000).toISOString();
  assert.equal(isScoresStale(makeTitle({ scores: partial, scores_updated_at: minsAgo(1) }), NOW), false);
  assert.equal(isScoresStale(makeTitle({ scores: partial, scores_updated_at: minsAgo(3) }), NOW), true);
  assert.equal(isScoresStale(makeTitle({ scores: { ...SCORES, _partial: true }, scores_updated_at: minsAgo(3) }), NOW), true);
});
