import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTitle } from './helpers.js';
import { ensureScores } from '../js/scores.js';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const daysAgo = (d) => new Date(NOW.getTime() - d * 24 * 60 * 60 * 1000).toISOString();
const CACHE = { imdb: { rating: 9.5 }, rottenTomatoes: { tomatometer: 96 }, metacritic: { metascore: 87 }, letterboxd: { rating: 4.5 } };
const NEW = { imdb: null, rottenTomatoes: { tomatometer: 96 }, metacritic: null, letterboxd: null, _partial: true };
const EMPTY = { imdb: null, rottenTomatoes: null, metacritic: null, letterboxd: null };

function fakeInvoke(response = { data: { scores: NEW } }) {
  const calls = [];
  const invoke = async (name, body) => {
    calls.push({ name, body });
    return response;
  };
  return { invoke, calls };
}

test('cache segar: tidak memanggil invoke', async () => {
  const t = makeTitle({ scores: CACHE, scores_updated_at: daysAgo(2) });
  const { invoke, calls } = fakeInvoke();
  assert.deepEqual(await ensureScores(t, invoke, NOW), CACHE);
  assert.equal(calls.length, 0);
});

test('cache usang: memanggil get-scores, mengembalikan dan menyimpan', async () => {
  const t = makeTitle({ title: 'Breaking Bad', year: 2008, type: 'series', scores: CACHE, scores_updated_at: daysAgo(9) });
  const { invoke, calls } = fakeInvoke();
  const saves = [];
  const result = await ensureScores(t, invoke, NOW, async (id, patch) => saves.push({ id, patch }));
  assert.deepEqual(result, NEW);
  assert.deepEqual(calls, [
    { name: 'get-scores', body: { title: 'Breaking Bad', year: 2008, type: 'series', tmdb_id: t.tmdb_id ?? null } },
  ]);
  assert.deepEqual(saves, [
    { id: t.id, patch: { scores: NEW, scores_updated_at: NOW.toISOString() } },
  ]);
});

test('simpan gagal (kolom belum ada): hasil tetap tampil', async () => {
  const t = makeTitle({ scores: null });
  const { invoke } = fakeInvoke();
  const result = await ensureScores(t, invoke, NOW, async () => {
    throw new Error('column scores does not exist');
  });
  assert.deepEqual(result, NEW);
});

test('semua sumber kosong: tidak di-cache, panel sembunyi', async () => {
  const t = makeTitle({ scores: null });
  const { invoke } = fakeInvoke({ data: { scores: EMPTY } });
  let saved = false;
  const result = await ensureScores(t, invoke, NOW, async () => {
    saved = true;
  });
  assert.equal(result, null);
  assert.equal(saved, false);
});

test('invoke galat/melempar: memakai cache lama', async () => {
  const t = makeTitle({ scores: CACHE, scores_updated_at: daysAgo(9) });
  const { invoke } = fakeInvoke({ error: { message: 'upstream' } });
  assert.deepEqual(await ensureScores(t, invoke, NOW), CACHE);
  assert.deepEqual(
    await ensureScores(t, async () => { throw new Error('network'); }, NOW),
    CACHE,
  );
});
