import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  yearFrom,
  mapSearchResults,
  mapDetails,
  mapExtras,
  handleTmdbRequest,
} from '../../supabase/functions/_shared/tmdb.js';

function load(name) {
  return JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
}

const search = load('tmdb-search.json');
const tv = load('tmdb-tv.json');

function fakeFetch(status, data) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return { status, json: async () => data };
  };
  fn.calls = calls;
  return fn;
}

test('yearFrom mengambil 4 digit awal atau null', () => {
  assert.equal(yearFrom('2010-07-16'), 2010);
  assert.equal(yearFrom(''), null);
  assert.equal(yearFrom(undefined), null);
  assert.equal(yearFrom(null), null);
  assert.equal(yearFrom('abcd'), null);
  assert.equal(yearFrom('202-01-15'), null);
});

test('mapSearchResults membuang person dan memetakan movie/tv', () => {
  const r = mapSearchResults(search);
  assert.equal(r.length, 2);
  assert.ok(r.every((x) => x.type === 'film' || x.type === 'series'));
  assert.deepEqual(r.map((x) => x.tmdb_id), [27205, 1396]);
  assert.equal(r[0].type, 'film');
  assert.equal(r[0].title, 'Inception');
  assert.equal(r[0].year, 2010);
  assert.equal(r[1].type, 'series');
  assert.equal(r[1].title, 'Breaking Bad');
  assert.equal(r[1].year, 2008);
  assert.ok(!r.some((x) => x.title === 'Some Actor'));
});

test('mapSearchResults memakai poster w342 dan null bila tidak ada', () => {
  const r = mapSearchResults(search);
  assert.equal(r[0].poster_url, 'https://image.tmdb.org/t/p/w342/x.jpg');
  assert.ok(r[0].poster_url.startsWith('https://image.tmdb.org/t/p/w342/'));
  const [noPoster] = mapSearchResults({
    results: [{ id: 1, media_type: 'movie', title: 'Tanpa Poster', release_date: '', poster_path: null }],
  });
  assert.equal(noPoster.poster_url, null);
  assert.equal(noPoster.year, null);
  assert.equal(noPoster.overview, null);
});

test('mapDetails series mengisi genres dan jumlah season/episode', () => {
  const m = mapDetails(tv, 'series');
  assert.equal(m.tmdb_id, 1396);
  assert.equal(m.type, 'series');
  assert.equal(m.title, 'Breaking Bad');
  assert.equal(m.year, 2008);
  assert.equal(m.poster_url, 'https://image.tmdb.org/t/p/w342/y.jpg');
  assert.deepEqual(m.genres, ['Drama']);
  assert.equal(typeof m.total_seasons, 'number');
  assert.equal(m.total_seasons, 5);
  assert.equal(m.total_episodes, 62);
});

test('mapDetails film mengosongkan jumlah season/episode', () => {
  const m = mapDetails(
    { id: 27205, title: 'Inception', release_date: '2010-07-16', poster_path: '/x.jpg', genres: [{ id: 28, name: 'Action' }] },
    'film',
  );
  assert.equal(m.type, 'film');
  assert.equal(m.total_seasons, null);
  assert.equal(m.total_episodes, null);
  assert.deepEqual(m.genres, ['Action']);
});

test('handleTmdbRequest search memanggil API dan memetakan hasil', async () => {
  const fn = fakeFetch(200, search);
  const res = await handleTmdbRequest({ mode: 'search', query: 'inception & co' }, fn, 'SECRET');
  assert.equal(res.status, 200);
  assert.equal(res.json.results.length, 2);
  assert.equal(fn.calls[0].url, 'https://api.themoviedb.org/3/search/multi?query=inception%20%26%20co&language=id-ID');
  assert.equal(fn.calls[0].init.headers.Authorization, 'Bearer SECRET');
});

test('handleTmdbRequest details memanggil endpoint tv dan mengembalikan metadata', async () => {
  const fn = fakeFetch(200, tv);
  const res = await handleTmdbRequest({ mode: 'details', tmdb_id: 1396, type: 'series' }, fn, 'SECRET');
  assert.equal(res.status, 200);
  assert.equal(res.json.metadata.total_seasons, 5);
  assert.equal(fn.calls[0].url, 'https://api.themoviedb.org/3/tv/1396?language=id-ID');
  assert.equal(fn.calls[1].url, 'https://api.themoviedb.org/3/tv/1396?language=en-US&append_to_response=credits,videos');
});

test('handleTmdbRequest details film memakai endpoint movie', async () => {
  const fn = fakeFetch(200, { id: 27205, title: 'Inception', release_date: '2010-07-16' });
  const res = await handleTmdbRequest({ mode: 'details', tmdb_id: 27205, type: 'film' }, fn, 'SECRET');
  assert.equal(res.status, 200);
  assert.equal(fn.calls[0].url, 'https://api.themoviedb.org/3/movie/27205?language=id-ID');
  assert.equal(fn.calls[1].url, 'https://api.themoviedb.org/3/movie/27205?language=en-US&append_to_response=credits,videos');
  assert.equal(res.json.metadata.total_seasons, null);
});

test('handleTmdbRequest menolak input tidak valid dengan 400', async () => {
  const bad = [
    { mode: 'search', query: '' },
    { mode: 'search', query: '   ' },
    { mode: 'details', tmdb_id: 'abc', type: 'film' },
    { mode: 'details', tmdb_id: 0, type: 'film' },
    { mode: 'details', tmdb_id: 1396, type: 'person' },
    { mode: 'nope' },
  ];
  for (const body of bad) {
    const res = await handleTmdbRequest(body, fakeFetch(200, {}), 'SECRET');
    assert.equal(res.status, 400);
    assert.deepEqual(res.json, { error: 'bad_request' });
  }
});

test('handleTmdbRequest memetakan 429 dan galat upstream', async () => {
  const rate = await handleTmdbRequest({ mode: 'search', query: 'x' }, fakeFetch(429, {}), 'SECRET');
  assert.equal(rate.status, 429);
  assert.deepEqual(rate.json, { error: 'rate_limited' });

  const up = await handleTmdbRequest({ mode: 'search', query: 'x' }, fakeFetch(500, {}), 'SECRET');
  assert.equal(up.status, 502);
  assert.deepEqual(up.json, { error: 'upstream' });
});

test('handleTmdbRequest tidak membocorkan token', async () => {
  const res = await handleTmdbRequest({ mode: 'search', query: 'x' }, fakeFetch(200, search), 'SECRET');
  assert.ok(!JSON.stringify(res).includes('SECRET'));
});

test('handleTmdbRequest fetch melempar jadi upstream', async () => {
  const res = await handleTmdbRequest(
    { mode: 'search', query: 'x' },
    async () => { throw new Error('jaringan'); },
    'SECRET',
  );
  assert.equal(res.status, 502);
  assert.deepEqual(res.json, { error: 'upstream' });
});

test('handleTmdbRequest body rusak jadi upstream', async () => {
  const res = await handleTmdbRequest(
    { mode: 'search', query: 'x' },
    async () => ({ status: 200, json: async () => { throw new Error('bukan json'); } }),
    'SECRET',
  );
  assert.equal(res.status, 502);
});

test('handleTmdbRequest trending memanggil trending minggu ini dan membatasi 12', async () => {
  const many = {
    results: Array.from({ length: 20 }, (_, i) => ({
      id: i + 1, media_type: i % 2 ? 'tv' : 'movie',
      title: `Judul ${i}`, name: `Judul ${i}`, release_date: '2026-01-01', poster_path: null,
    })),
  };
  const fn = fakeFetch(200, many);
  const res = await handleTmdbRequest({ mode: 'trending' }, fn, 'SECRET');
  assert.equal(res.status, 200);
  assert.equal(res.json.results.length, 12);
  assert.equal(fn.calls[0].url, 'https://api.themoviedb.org/3/trending/all/week?language=id-ID');
});

test('handleTmdbRequest recommendations film tanpa media_type memakai type body', async () => {
  const data = { results: [{ id: 550, title: 'Fight Club', release_date: '1999-10-15', poster_path: '/p.jpg' }] };
  const fn = fakeFetch(200, data);
  const res = await handleTmdbRequest({ mode: 'recommendations', tmdb_id: 27205, type: 'film' }, fn, 'SECRET');
  assert.equal(res.status, 200);
  assert.equal(fn.calls[0].url, 'https://api.themoviedb.org/3/movie/27205/recommendations?language=id-ID');
  assert.equal(res.json.results[0].type, 'film');
  assert.equal(res.json.results[0].title, 'Fight Club');
});

test('handleTmdbRequest recommendations series memakai endpoint tv dan membatasi 12', async () => {
  const many = {
    results: Array.from({ length: 15 }, (_, i) => ({
      id: i + 1, name: `Series ${i}`, first_air_date: '2020-01-01', poster_path: null,
    })),
  };
  const fn = fakeFetch(200, many);
  const res = await handleTmdbRequest({ mode: 'recommendations', tmdb_id: 1396, type: 'series' }, fn, 'SECRET');
  assert.equal(res.status, 200);
  assert.equal(res.json.results.length, 12);
  assert.ok(res.json.results.every((r) => r.type === 'series'));
  assert.equal(fn.calls[0].url, 'https://api.themoviedb.org/3/tv/1396/recommendations?language=id-ID');
});

test('handleTmdbRequest recommendations menolak input tidak valid', async () => {
  const bad = [
    { mode: 'recommendations', tmdb_id: 'abc', type: 'film' },
    { mode: 'recommendations', tmdb_id: 0, type: 'film' },
    { mode: 'recommendations', tmdb_id: -3, type: 'film' },
    { mode: 'recommendations', tmdb_id: 1396, type: 'person' },
    { mode: 'recommendations', type: 'film' },
  ];
  for (const body of bad) {
    const res = await handleTmdbRequest(body, fakeFetch(200, {}), 'SECRET');
    assert.equal(res.status, 400);
  }
});

test('mapSearchResults fallbackType tidak meloloskan person', () => {
  const r = mapSearchResults(
    { results: [{ id: 1, media_type: 'person', name: 'Aktor' }, { id: 2, title: 'Film' }] },
    'film',
  );
  assert.deepEqual(r.map((x) => x.tmdb_id), [2]);
});

test('mapDetails menyertakan backdrop_url w1280 atau null', () => {
  const withBackdrop = mapDetails(
    { id: 1, title: 'X', release_date: '2020-01-01', poster_path: '/p.jpg', backdrop_path: '/b.jpg', genres: [] },
    'film',
  );
  assert.equal(withBackdrop.backdrop_url, 'https://image.tmdb.org/t/p/w1280/b.jpg');
  const without = mapDetails({ id: 1, title: 'X', genres: [] }, 'film');
  assert.equal(without.backdrop_url, null);
});

test('handleTmdbRequest now_playing region ID, fallback film, maks 10, rating ikut', async () => {
  const results = Array.from({ length: 14 }, (_, i) => ({
    id: i + 1, title: `Film ${i + 1}`, release_date: '2026-12-01',
    poster_path: `/p${i}.jpg`, overview: '', vote_average: 7.5,
  }));
  const fn = fakeFetch(200, { results });
  const res = await handleTmdbRequest({ mode: 'now_playing' }, fn, 'SECRET');
  assert.equal(fn.calls[0].url, 'https://api.themoviedb.org/3/movie/now_playing?language=id-ID&region=ID');
  assert.equal(res.status, 200);
  assert.equal(res.json.results.length, 10);
  assert.equal(res.json.results[0].type, 'film');
  assert.equal(res.json.results[0].rating, 7.5);
});

test('mapSearchResults rating null bila vote_average kosong atau 0', () => {
  const [a, b] = mapSearchResults({ results: [
    { id: 1, media_type: 'movie', title: 'A', vote_average: 0 },
    { id: 2, media_type: 'movie', title: 'B' },
  ] });
  assert.equal(a.rating, null);
  assert.equal(b.rating, null);
});

test('details meminta credits+videos dan extras cast/sutradara/trailer resmi', async () => {
  const { mapExtras } = await import('../../supabase/functions/_shared/tmdb.js');
  const raw = {
    runtime: 132,
    credits: {
      cast: Array.from({ length: 12 }, (_, i) => ({
        name: `Pemeran ${i + 1}`, character: `Tokoh ${i + 1}`, profile_path: `/w${i}.jpg`,
      })),
      crew: [{ name: 'Produser', job: 'Producer' }, { name: 'Sutradara Asli', job: 'Director' }],
    },
    videos: { results: [
      { site: 'Vimeo', type: 'Trailer', official: true, key: 'vimeo123' },
      { site: 'YouTube', type: 'Trailer', official: false, key: 'fanmade1' },
      { site: 'YouTube', type: 'Trailer', official: true, key: 'official1' },
    ] },
  };
  const extras = mapExtras(raw, 'film');
  assert.equal(extras.cast.length, 10);
  assert.equal(extras.cast[0].profile_url, 'https://image.tmdb.org/t/p/w185/w0.jpg');
  assert.equal(extras.director, 'Sutradara Asli');
  assert.equal(extras.trailer_key, 'official1');
  assert.equal(extras.runtime_minutes, 132);

  const fn = fakeFetch(200, { id: 1, title: 'X', ...raw });
  const res = await handleTmdbRequest({ mode: 'details', tmdb_id: 1, type: 'film' }, fn, 'SECRET');
  assert.equal(fn.calls.length, 2);
  assert.match(fn.calls[1].url, /language=en-US&append_to_response=credits,videos/);
  assert.equal(res.json.extras.trailer_key, 'official1');
  assert.equal(res.json.metadata.cast, undefined);
});

test('mapExtras series: kreator, durasi episode, kosong aman', async () => {
  const { mapExtras } = await import('../../supabase/functions/_shared/tmdb.js');
  const extras = mapExtras({ created_by: [{ name: 'Kreator' }], episode_run_time: [47] }, 'series');
  assert.equal(extras.director, 'Kreator');
  assert.equal(extras.runtime_minutes, 47);
  assert.deepEqual(mapExtras({}, 'film'), { cast: [], director: null, trailer_key: null, trailer_official: false, runtime_minutes: null });
});

test('details: metadata id-ID, extras en-US nama Latin dan trailer resmi', async () => {
  const idData = {
    id: 496243, title: 'Parasite', release_date: '2019-05-30', runtime: 132,
    overview: 'Sinopsis Indonesia', genres: [{ id: 18, name: 'Drama' }],
    credits: { cast: [{ name: '송강호' }], crew: [{ name: '봉준호', job: 'Director' }] },
    videos: { results: [] },
  };
  const enData = {
    id: 496243, title: 'Parasite', runtime: 132,
    credits: {
      cast: [{ name: 'Song Kang-ho', character: 'Ki-taek', profile_path: '/s.jpg' }],
      crew: [{ name: 'Bong Joon Ho', job: 'Director' }],
    },
    videos: { results: [{ site: 'YouTube', type: 'Trailer', official: true, key: 'official1' }] },
  };
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    return { status: 200, json: async () => (url.includes('language=en-US') ? enData : idData) };
  };
  const res = await handleTmdbRequest({ mode: 'details', tmdb_id: 496243, type: 'film' }, fn, 'SECRET');
  assert.equal(res.status, 200);
  assert.equal(calls.length, 2);
  assert.equal(res.json.metadata.overview, 'Sinopsis Indonesia');
  assert.equal(res.json.extras.director, 'Bong Joon Ho');
  assert.equal(res.json.extras.cast[0].name, 'Song Kang-ho');
  assert.equal(res.json.extras.trailer_key, 'official1');
  assert.equal(res.json.extras.runtime_minutes, 132);
});

test('details: extras en-US gagal tidak menggagalkan metadata', async () => {
  const idData = { id: 496243, title: 'Parasite', release_date: '2019-05-30', runtime: 132, genres: [] };
  for (const failExtras of [
    async () => ({ status: 500, json: async () => ({}) }),
    async () => ({ status: 429, json: async () => ({}) }),
    async () => { throw new Error('jaringan'); },
    async () => ({ status: 200, json: async () => { throw new Error('bukan json'); } }),
  ]) {
    const fn = async (url) => (url.includes('language=en-US')
      ? failExtras()
      : { status: 200, json: async () => idData });
    const res = await handleTmdbRequest({ mode: 'details', tmdb_id: 496243, type: 'film' }, fn, 'SECRET');
    assert.equal(res.status, 200);
    assert.equal(res.json.metadata.title, 'Parasite');
    assert.deepEqual(res.json.extras, { cast: [], director: null, trailer_key: null, trailer_official: false, runtime_minutes: 132 });
  }
});

test('details: metadata id-ID gagal tetap galat walau extras berhasil', async () => {
  const fn = async (url) => (url.includes('language=en-US')
    ? { status: 200, json: async () => ({ id: 1 }) }
    : { status: 500, json: async () => ({}) });
  const res = await handleTmdbRequest({ mode: 'details', tmdb_id: 1, type: 'film' }, fn, 'SECRET');
  assert.equal(res.status, 502);
  assert.deepEqual(res.json, { error: 'upstream' });
});

test('sinopsis: overview id-ID kosong fallback ke en-US berlabel en', async () => {
  const idData = { id: 1, title: 'Film', release_date: '2026-01-01', overview: '', genres: [] };
  const enData = { id: 1, title: 'Film', overview: 'English synopsis', credits: { cast: [], crew: [] }, videos: { results: [] } };
  const fn = async (url) => ({ status: 200, json: async () => (url.includes('language=en-US') ? enData : idData) });
  const res = await handleTmdbRequest({ mode: 'details', tmdb_id: 1, type: 'film' }, fn, 'SECRET');
  assert.equal(res.json.metadata.overview, 'English synopsis');
  assert.equal(res.json.metadata.overview_lang, 'en');
});

test('sinopsis: overview id-ID ada tetap dipakai, tanpa label en', async () => {
  const idData = { id: 1, title: 'Film', overview: 'Sinopsis Indonesia', genres: [] };
  const enData = { id: 1, title: 'Film', overview: 'English synopsis' };
  const fn = async (url) => ({ status: 200, json: async () => (url.includes('language=en-US') ? enData : idData) });
  const res = await handleTmdbRequest({ mode: 'details', tmdb_id: 1, type: 'film' }, fn, 'SECRET');
  assert.equal(res.json.metadata.overview, 'Sinopsis Indonesia');
  assert.equal(res.json.metadata.overview_lang, 'id');
});

test('sinopsis: dua-duanya kosong/whitespace jadi null', async () => {
  const idData = { id: 1, title: 'Film', overview: '   ', genres: [] };
  const enData = { id: 1, title: 'Film', overview: '' };
  const fn = async (url) => ({ status: 200, json: async () => (url.includes('language=en-US') ? enData : idData) });
  const res = await handleTmdbRequest({ mode: 'details', tmdb_id: 1, type: 'film' }, fn, 'SECRET');
  assert.equal(res.json.metadata.overview, null);
  assert.equal(res.json.metadata.overview_lang, null);
});

test('sinopsis: extras en-US gagal dan id kosong tetap null, bukan string kosong', async () => {
  const idData = { id: 1, title: 'Film', overview: '', genres: [] };
  const fn = async (url) => (url.includes('language=en-US')
    ? { status: 500, json: async () => ({}) }
    : { status: 200, json: async () => idData });
  const res = await handleTmdbRequest({ mode: 'details', tmdb_id: 1, type: 'film' }, fn, 'SECRET');
  assert.equal(res.status, 200);
  assert.equal(res.json.metadata.overview, null);
  assert.equal(res.json.metadata.overview_lang, null);
});

test('sinopsis: hasil daftar overview kosong/whitespace jadi null', () => {
  const r = mapSearchResults({ results: [
    { id: 1, media_type: 'movie', title: 'A', overview: '' },
    { id: 2, media_type: 'movie', title: 'B', overview: '  \n ' },
    { id: 3, media_type: 'movie', title: 'C', overview: '  Ada sinopsis  ' },
  ] });
  assert.deepEqual(r.map((x) => x.overview), [null, null, 'Ada sinopsis']);
});

test('audit: judul kosong jatuh ke nama/asli, item rusak dibuang', () => {
  const r = mapSearchResults({ results: [
    null,
    { id: 1, media_type: 'tv', title: '', name: 'Nama Series' },
    { id: 2, media_type: 'movie', title: '  ', original_title: 'Judul Asli' },
    { media_type: 'movie', title: 'Tanpa ID' },
  ] });
  assert.deepEqual(r.map((x) => x.title), ['Nama Series', 'Judul Asli']);
  assert.deepEqual(mapSearchResults({ results: 'rusak' }), []);
  assert.equal(yearFrom('0000-00-00'), null);
});

test('audit: details genre kosong dibuang, season/episode 0 jadi null, judul fallback en', () => {
  const m = mapDetails(
    { id: 1, title: '', genres: [{ name: '' }, { name: 'Drama' }, {}, { name: 'Drama' }],
      number_of_seasons: 0, number_of_episodes: 0 },
    'series',
    { name: 'English Title' },
  );
  assert.equal(m.title, 'English Title');
  assert.deepEqual(m.genres, ['Drama']);
  assert.equal(m.total_seasons, null);
  assert.equal(m.total_episodes, null);
  assert.deepEqual(mapDetails({ id: 1, genres: 'Drama' }, 'film').genres, []);
});

test('audit: extras runtime episode 0 dilewati, cast whitespace dibuang, kreator fallback', () => {
  const e = mapExtras({
    episode_run_time: [0, 45],
    credits: { cast: [{ name: '  ', character: 'X' }, { name: 'Aktor', character: '  ' }],
               crew: [{ job: 'Director', name: '' }] },
    created_by: [{ name: 'Kreator' }],
  }, 'series');
  assert.equal(e.runtime_minutes, 45);
  assert.deepEqual(e.cast, [{ name: 'Aktor', character: null, profile_url: null }]);
  assert.equal(e.director, 'Kreator');
});
