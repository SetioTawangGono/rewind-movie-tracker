import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchWithTimeout, fetchJsonWithTimeout, createTtlCache, createRateLimiter,
  clientIpFromHeaders, httpsUrlOrNull,
} from '../../supabase/functions/_shared/resilience.js';
import { handleTmdbRequest, mapExtras } from '../../supabase/functions/_shared/tmdb.js';
import { handleScoresRequest } from '../../supabase/functions/_shared/scores.js';
import { handleAvailabilityRequest, mapAvailability } from '../../supabase/functions/_shared/availability.js';

test('fetchWithTimeout menghentikan fetch yang menggantung dan memberi signal', async () => {
  let signal;
  const hanging = (url, init) => { signal = init.signal; return new Promise(() => {}); };
  await assert.rejects(fetchWithTimeout(hanging, 'https://x', {}, 20), /upstream_timeout/);
  assert.equal(signal.aborted, true);
});

test('cache TTL kedaluwarsa dan clone tidak bocor mutasi', () => {
  let now = 1000;
  const cache = createTtlCache({ now: () => now });
  cache.set('a', { n: 1 }, 100);
  cache.get('a').n = 99;
  assert.equal(cache.get('a').n, 1);
  now += 101;
  assert.equal(cache.get('a'), undefined);
});

test('rate limiter per IP dan clientIp dari x-forwarded-for', () => {
  const limiter = createRateLimiter({ limit: 2, windowMs: 60_000, now: () => 0 });
  assert.equal(limiter.check('1.2.3.4').allowed, true);
  assert.equal(limiter.check('1.2.3.4').allowed, true);
  const blocked = limiter.check('1.2.3.4');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 60);
  assert.equal(limiter.check('5.6.7.8').allowed, true);
  assert.equal(clientIpFromHeaders(new Headers({ 'x-forwarded-for': '9.9.9.9, 10.0.0.1' })), '10.0.0.1');
  assert.equal(clientIpFromHeaders(new Headers({ 'cf-connecting-ip': '8.8.8.8', 'x-forwarded-for': '9.9.9.9' })), '8.8.8.8');
});

test('httpsUrlOrNull hanya menerima https', () => {
  assert.equal(httpsUrlOrNull(' https://example.com/x '), 'https://example.com/x');
  assert.equal(httpsUrlOrNull('http://example.com/x'), null);
  assert.equal(httpsUrlOrNull('javascript:alert(1)'), null);
  assert.equal(httpsUrlOrNull('/relatif'), null);
});

test('tmdb details di-cache: panggilan kedua nol upstream', async () => {
  let calls = 0;
  const fn = async () => { calls += 1; return { status: 200, json: async () => ({ id: 7, title: 'X', genres: [] }) }; };
  const body = { mode: 'details', tmdb_id: 7, type: 'film' };
  await handleTmdbRequest(body, fn, 'k', { clientIp: '1.1.1.1' });
  const second = await handleTmdbRequest(body, fn, 'k', { clientIp: '1.1.1.1' });
  assert.equal(calls, 2);
  assert.equal(second.json.metadata.title, 'X');
});

test('tmdb timeout jadi upstream, bukan menggantung', async () => {
  const hanging = () => new Promise(() => {});
  const res = await handleTmdbRequest(
    { mode: 'trending' }, hanging, 'k', { clientIp: '2.2.2.2', timeoutMs: 20 },
  );
  assert.equal(res.status, 502);
});

test('scores 429 upstream dibedakan dari kosong dan di-negative-cache', async () => {
  let calls = 0;
  const fn = async () => { calls += 1; return { status: 429, json: async () => ({}) }; };
  const body = { title: 'Parasite', year: 2019, type: 'film', tmdb_id: 496243 };
  const first = await handleScoresRequest(body, fn, { mdblistKey: 'm' }, { clientIp: '3.3.3.3' });
  assert.equal(first.status, 429);
  assert.equal(first.json.error, 'rate_limited');
  const second = await handleScoresRequest(body, fn, { mdblistKey: 'm' }, { clientIp: '3.3.3.3' });
  assert.equal(second.status, 429);
  assert.equal(calls, 1);
});

test('availability di-cache, updated_at jujur, link http dibuang', async () => {
  let calls = 0;
  const fn = async () => {
    calls += 1;
    return { status: 200, json: async () => ({ streamingOptions: { id: [
      { service: { name: 'Netflix' }, type: 'subscription', link: 'http://netflix.com/x' },
    ] } }) };
  };
  const body = { tmdb_id: 7, type: 'film', country: 'ID' };
  const first = await handleAvailabilityRequest(body, fn, 'k', { clientIp: '4.4.4.4' });
  assert.equal(first.json.availability.platforms[0].link, null);
  assert.ok(first.json.availability.updated_at);
  await handleAvailabilityRequest(body, fn, 'k', { clientIp: '4.4.4.4' });
  assert.equal(calls, 1);
  assert.equal(mapAvailability({ streamingOptions: { id: [
    { service: { name: 'X' }, type: 'free', link: 'https://x.example' },
  ] } }, 'ID').platforms[0].link, 'https://x.example');
});

test('trailer_official membedakan trailer resmi dan cadangan', () => {
  const official = mapExtras({ videos: { results: [
    { site: 'YouTube', key: 'official1', type: 'Trailer', official: true },
  ] } }, 'film');
  assert.equal(official.trailer_official, true);
  const fallback = mapExtras({ videos: { results: [
    { site: 'YouTube', key: 'fanmade1', type: 'Trailer', official: false },
  ] } }, 'film');
  assert.equal(fallback.trailer_key, 'fanmade1');
  assert.equal(fallback.trailer_official, false);
});

test('cache hit tidak memakan kuota rate limit (scores/tmdb/availability)', async () => {
  const limiter = () => createRateLimiter({ limit: 1, windowMs: 60_000, now: () => 0 });
  let scoreCalls = 0;
  const scoreFn = async () => { scoreCalls += 1; return { status: 200, json: async () => ({ title: 'X', year: 2020, ratings: [] }) }; };
  const scoreOpts = { clientIp: '5.5.5.5', cache: createTtlCache({ now: () => 0 }), rateLimiter: limiter() };
  const scoreBody = { title: 'X', year: 2020, type: 'film', tmdb_id: 7 };
  assert.equal((await handleScoresRequest(scoreBody, scoreFn, { mdblistKey: 'm' }, scoreOpts)).status, 200);
  assert.equal((await handleScoresRequest(scoreBody, scoreFn, { mdblistKey: 'm' }, scoreOpts)).status, 200);
  assert.equal(scoreCalls, 1);

  let tmdbCalls = 0;
  const tmdbFn = async () => { tmdbCalls += 1; return { status: 200, json: async () => ({ results: [{ id: 1, media_type: 'movie', title: 'X' }] }) }; };
  const tmdbOpts = { clientIp: '5.5.5.5', cache: createTtlCache({ now: () => 0 }), rateLimiter: limiter() };
  assert.equal((await handleTmdbRequest({ mode: 'trending' }, tmdbFn, 'k', tmdbOpts)).status, 200);
  assert.equal((await handleTmdbRequest({ mode: 'trending' }, tmdbFn, 'k', tmdbOpts)).status, 200);
  assert.equal(tmdbCalls, 1);

  let availCalls = 0;
  const availFn = async () => { availCalls += 1; return { status: 200, json: async () => ({ streamingOptions: { id: [] } }) }; };
  const availOpts = { clientIp: '5.5.5.5', cache: createTtlCache({ now: () => 0 }), rateLimiter: limiter() };
  const availBody = { tmdb_id: 7, type: 'film', country: 'ID' };
  assert.equal((await handleAvailabilityRequest(availBody, availFn, 'k', availOpts)).status, 200);
  assert.equal((await handleAvailabilityRequest(availBody, availFn, 'k', availOpts)).status, 200);
  assert.equal(availCalls, 1);
});

test('details extras gagal hanya di-cache menit, bukan 6 jam', async () => {
  let now = 0;
  let calls = 0;
  const fn = async (url) => {
    calls += 1;
    if (url.includes('append_to_response')) return { status: 500, json: async () => ({}) };
    return { status: 200, json: async () => ({ id: 7, title: 'X', genres: [] }) };
  };
  const opts = { clientIp: '6.6.6.6', cache: createTtlCache({ now: () => now }) };
  const body = { mode: 'details', tmdb_id: 7, type: 'film' };
  await handleTmdbRequest(body, fn, 'k', opts);
  await handleTmdbRequest(body, fn, 'k', opts);
  assert.equal(calls, 2);
  now += 3 * 60_000;
  await handleTmdbRequest(body, fn, 'k', opts);
  assert.equal(calls, 4);
});

test('skor parsial warning rate_limited hanya di-cache menit', async () => {
  let now = 0;
  let calls = 0;
  const fn = async () => {
    calls += 1;
    return { status: 200, json: async () => ({ title: 'X', year: 2020, ratings: [
      { source: 'imdb', value: 8, votes: 10 },
    ] }) };
  };
  const zapi429 = async (url) => {
    if (url.includes('mdblist')) return fn();
    calls += 1;
    return { status: 429, json: async () => ({}) };
  };
  const opts = { clientIp: '7.7.7.7', cache: createTtlCache({ now: () => now }) };
  const body = { title: 'X', year: 2020, type: 'film', tmdb_id: 7 };
  const first = await handleScoresRequest(body, zapi429, { mdblistKey: 'm', zapiKey: 'z' }, opts);
  assert.equal(first.json.warning, 'rate_limited');
  const callsAfterFirst = calls;
  await handleScoresRequest(body, zapi429, { mdblistKey: 'm', zapiKey: 'z' }, opts);
  assert.equal(calls, callsAfterFirst);
  now += 3 * 60_000;
  await handleScoresRequest(body, zapi429, { mdblistKey: 'm', zapiKey: 'z' }, opts);
  assert.ok(calls > callsAfterFirst);
});

test('fetchJsonWithTimeout: body menggantung ikut timeout', async () => {
  const fn = async () => ({ status: 200, json: () => new Promise(() => {}) });
  await assert.rejects(fetchJsonWithTimeout(fn, 'https://x/body', {}, 20), /upstream_timeout/);
});

test('fetchJsonWithTimeout: request konkuren identik di-coalesce', async () => {
  let calls = 0;
  const fn = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 20));
    return { status: 200, json: async () => ({ n: calls }) };
  };
  const [a, b] = await Promise.all([
    fetchJsonWithTimeout(fn, 'https://x/sama', {}, 1000),
    fetchJsonWithTimeout(fn, 'https://x/sama', {}, 1000),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(a.data, { n: 1 });
  assert.deepEqual(b.data, { n: 1 });
});
