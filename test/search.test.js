import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSearch, fetchMetadata, fetchDetails, errorMessage } from '../js/search.js';

test('runSearch sukses mengembalikan hasil', async () => {
  const ok = await runSearch(async () => ({ data: { results: [{ tmdb_id: 1 }] } }), 'dark');
  assert.equal(ok.error, null);
  assert.equal(ok.results.length, 1);
});

test('runSearch 429 menjadi rate_limited', async () => {
  const limited = await runSearch(async () => ({ error: { context: { status: 429 } } }), 'dark');
  assert.deepEqual(limited, { results: [], error: 'rate_limited' });
});

test('runSearch galat lain menjadi upstream', async () => {
  const failed = await runSearch(async () => ({ error: { context: { status: 500 } } }), 'dark');
  assert.deepEqual(failed, { results: [], error: 'upstream' });
});

test('runSearch 401 menjadi unauthorized', async () => {
  const expired = await runSearch(async () => ({ error: { context: { status: 401 } } }), 'dark');
  assert.deepEqual(expired, { results: [], error: 'unauthorized' });
});

test('runSearch query kosong tidak memanggil invoke', async () => {
  let calls = 0;
  const empty = await runSearch(async () => {
    calls += 1;
    return { data: { results: [] } };
  }, '   ');
  assert.deepEqual(empty, { results: [], error: null });
  assert.equal(calls, 0);
});

test('fetchMetadata mengembalikan null saat galat', async () => {
  assert.equal(await fetchMetadata(async () => ({ error: { status: 500 } }), 1, 'film'), null);
});

test('fetchMetadata mengembalikan metadata saat sukses', async () => {
  let args = null;
  const md = await fetchMetadata(async (name, body) => {
    args = [name, body];
    return { data: { metadata: { tmdb_id: 1, title: 'Inception' } } };
  }, 1, 'film');
  assert.deepEqual(md, { tmdb_id: 1, title: 'Inception' });
  assert.deepEqual(args, ['search-titles', { mode: 'details', tmdb_id: 1, type: 'film' }]);
});

test('errorMessage untuk keempat kode', () => {
  assert.equal(errorMessage('duplicate'), 'Sudah ada di koleksimu');
  assert.equal(errorMessage('rate_limited'), 'Kuota pencarian habis untuk sekarang. Kamu tetap bisa mengisi manual.');
  assert.equal(errorMessage('upstream'), 'Pencarian sedang bermasalah. Kamu tetap bisa mengisi manual.');
  assert.equal(errorMessage('unknown'), 'Terjadi kesalahan. Coba lagi.');
});

import { runTrending, runRecommendations } from '../js/search.js';

test('runTrending sukses dan mengirim mode trending', async () => {
  let args = null;
  const ok = await runTrending(async (name, body) => {
    args = [name, body];
    return { data: { results: [{ tmdb_id: 1 }] } };
  });
  assert.equal(ok.error, null);
  assert.equal(ok.results.length, 1);
  assert.deepEqual(args, ['search-titles', { mode: 'trending' }]);
});

test('runTrending galat function lama jadi upstream, bukan lemparan', async () => {
  const failed = await runTrending(async () => ({ error: { context: { status: 400 } } }));
  assert.deepEqual(failed, { results: [], error: 'upstream' });
  const thrown = await runTrending(async () => { throw new Error('jaringan'); });
  assert.deepEqual(thrown, { results: [], error: 'upstream' });
});

test('runRecommendations sukses dan mengirim tmdb_id + type', async () => {
  let args = null;
  const ok = await runRecommendations(async (name, body) => {
    args = [name, body];
    return { data: { results: [{ tmdb_id: 2 }] } };
  }, 1396, 'series');
  assert.equal(ok.error, null);
  assert.deepEqual(args, ['search-titles', { mode: 'recommendations', tmdb_id: 1396, type: 'series' }]);
});

test('runRecommendations input tidak valid tidak memanggil invoke', async () => {
  let calls = 0;
  const invoke = async () => { calls += 1; return { data: { results: [] } }; };
  assert.deepEqual(await runRecommendations(invoke, 0, 'film'), { results: [], error: null });
  assert.deepEqual(await runRecommendations(invoke, 1396, 'person'), { results: [], error: null });
  assert.equal(calls, 0);
});

test('fetchDetails mengembalikan extras, function lama tanpa extras aman', async () => {
  const baru = await fetchDetails(async () => ({ data: { metadata: { tmdb_id: 1 }, extras: { cast: [] } } }), 1, 'film');
  assert.equal(baru.metadata.tmdb_id, 1);
  assert.deepEqual(baru.extras, { cast: [] });
  const lama = await fetchDetails(async () => ({ data: { metadata: { tmdb_id: 1 } } }), 1, 'film');
  assert.equal(lama.extras, null);
  const gagal = await fetchDetails(async () => { throw new Error('jaringan'); }, 1, 'film');
  assert.deepEqual(gagal, { metadata: null, extras: null });
});
