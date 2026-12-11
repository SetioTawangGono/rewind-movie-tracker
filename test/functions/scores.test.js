import test from 'node:test';
import assert from 'node:assert/strict';
import {
  slugify,
  normalizeTitle,
  isTitleMatch,
  handleScoresRequest,
} from '../../supabase/functions/_shared/scores.js';

const FILM = { title: 'Parasite', year: 2019, type: 'film' };
const SERIES = { title: 'Breaking Bad', year: 2008, type: 'series' };

const envelope = (data) => ({ project: 'movie', data, timestamp: '2026-12-10T00:00:00Z' });
const ok = (data) => ({ status: 200, json: async () => envelope(data) });

/** Fetch mock per potongan URL; catat semua panggilan. */
function mockFetch(routes) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    for (const [needle, response] of routes) {
      if (url.includes(needle)) {
        if (response instanceof Error) throw response;
        return response;
      }
    }
    return { status: 404, json: async () => ({}) };
  };
  return { fetchFn, calls };
}

const imdbHit = {
  results: [
    { id: 'tt9999999', title: 'Parasite', year: 1982, type: 'movie', rating: 5.0 },
    {
      id: 'tt6751668',
      title: 'Parasite',
      year: 2019,
      type: 'movie',
      rating: 8.5,
      voteCount: 1100000,
      runtimeMinutes: 132,
    },
  ],
};

test('slugify normalisasi aksen, tanda baca, dan pemisah', () => {
  assert.equal(slugify('Amélie', '-'), 'amelie');
  assert.equal(slugify("Frieren: Beyond Journey's End", '-'), 'frieren-beyond-journeys-end');
  assert.equal(slugify('Breaking Bad', '_'), 'breaking_bad');
  assert.equal(slugify('Law & Order', '-'), 'law-and-order');
  assert.equal(slugify('  Dune: Part Two  ', '_'), 'dune_part_two');
  assert.equal(slugify(null), '');
  assert.equal(normalizeTitle('PARASITE (2019)'), 'parasite 2019');
});

test('isTitleMatch wajib judul dan tahun cocok', () => {
  assert.equal(isTitleMatch('Parasite', 2019, 'Parasite', 2019), true);
  assert.equal(isTitleMatch('parasite', '2019', 'Parasite', 2019), true);
  assert.equal(isTitleMatch('Parasite', 1982, 'Parasite', 2019), false);
  assert.equal(isTitleMatch('Parasite', null, 'Parasite', 2019), false);
  assert.equal(isTitleMatch('The Parasite', 2019, 'Parasite', 2019), false);
  assert.equal(isTitleMatch('Parasite', null, 'Parasite', null), true);
});

test('tanpa apiKey: 200, skor null semua, fetch tidak dipanggil', async () => {
  const { fetchFn, calls } = mockFetch([]);
  const res = await handleScoresRequest(FILM, fetchFn, '');
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, {
    scores: { imdb: null, rottenTomatoes: null, metacritic: null, letterboxd: null },
  });
  assert.equal(calls.length, 0);
});

test('validasi body', async () => {
  const never = async () => {
    throw new Error('fetch tidak boleh dipanggil');
  };
  const bad = [
    null,
    {},
    { ...FILM, title: '  ' },
    { ...FILM, type: 'novel' },
    { ...FILM, year: '2019' },
    { ...FILM, year: 1200 },
  ];
  for (const body of bad) {
    const res = await handleScoresRequest(body, never, 'k');
    assert.equal(res.status, 400);
    assert.deepEqual(res.json, { error: 'bad_request' });
  }
});

test('film: empat sumber ternormalisasi dari envelope Zapi', async () => {
  const { fetchFn, calls } = mockFetch([
    ['movie:imdb/advanced-search', ok(imdbHit)],
    [
      'movie:rotten-tomatoes/movie/parasite_2019',
      ok({
        title: 'Parasite',
        year: 2019,
        tomatometer: 99,
        audienceScore: 90,
        criticsConsensus: 'An urgent, brilliantly layered look at timely social themes.',
        criticReviewCount: 484,
        audienceReviewCount: 5000,
        url: 'https://www.rottentomatoes.com/m/parasite_2019',
      }),
    ],
    [
      'movie:metacritic/movie/parasite',
      ok({
        title: 'Parasite',
        year: 2019,
        metascore: 96,
        userScore: 8.8,
        metascoreSentiment: 'Universal Acclaim',
        criticReviewCount: 52,
        url: 'https://www.metacritic.com/movie/parasite/',
      }),
    ],
    [
      'movie:letterboxd/film/parasite-2019',
      ok({
        title: 'Parasite',
        year: 2019,
        rating: 4.6,
        ratingCount: 2100000,
        url: 'https://letterboxd.com/film/parasite-2019/',
      }),
    ],
  ]);

  const res = await handleScoresRequest(FILM, fetchFn, 'SECRET-KEY');
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.scores, {
    imdb: {
      rating: 8.5,
      votes: 1100000,
      runtimeMinutes: 132,
      url: 'https://www.imdb.com/title/tt6751668/',
    },
    rottenTomatoes: {
      tomatometer: 99,
      audienceScore: 90,
      consensus: 'An urgent, brilliantly layered look at timely social themes.',
      criticReviewCount: 484,
      audienceReviewCount: 5000,
      url: 'https://www.rottentomatoes.com/m/parasite_2019',
    },
    metacritic: {
      metascore: 96,
      userScore: 8.8,
      sentiment: 'Universal Acclaim',
      criticReviewCount: 52,
      url: 'https://www.metacritic.com/movie/parasite/',
    },
    letterboxd: {
      rating: 4.6,
      ratingCount: 2100000,
      url: 'https://letterboxd.com/film/parasite-2019/',
    },
  });
  assert.ok(calls.every((c) => c.init.headers['x-api-key'] === 'SECRET-KEY'));
  assert.ok(!JSON.stringify(res).includes('SECRET-KEY'));
  const imdbUrl = calls.find((c) => c.url.includes('imdb')).url;
  assert.ok(imdbUrl.includes('type=movie'));
  assert.ok(imdbUrl.includes('yearFrom=2019'));
  assert.ok(imdbUrl.includes('yearTo=2019'));
});

test('series: slug tv, Letterboxd dilewati, tahun mulai cocok', async () => {
  const { fetchFn, calls } = mockFetch([
    [
      'movie:imdb/advanced-search',
      ok({
        results: [
          { id: 'tt0903747', title: 'Breaking Bad', year: 2008, rating: 9.5, voteCount: 2100000, runtimeMinutes: 49 },
        ],
      }),
    ],
    [
      'movie:rotten-tomatoes/tv/breaking_bad',
      ok({ title: 'Breaking Bad', year: 2008, tomatometer: 96, audienceScore: 97 }),
    ],
    [
      'movie:metacritic/tv/breaking-bad',
      ok({ title: 'Breaking Bad', year: 2008, metascore: 87, userScore: 9.2 }),
    ],
  ]);

  const res = await handleScoresRequest(SERIES, fetchFn, 'k');
  assert.equal(res.status, 200);
  assert.equal(res.json.scores.imdb.rating, 9.5);
  assert.equal(res.json.scores.rottenTomatoes.tomatometer, 96);
  assert.equal(res.json.scores.metacritic.metascore, 87);
  assert.equal(res.json.scores.letterboxd, null);
  assert.ok(!calls.some((c) => c.url.includes('letterboxd')));
  assert.ok(calls.find((c) => c.url.includes('imdb')).url.includes('type=tv-series'));
});

test('judul/tahun tidak cocok: sumber dibuang, skor judul lain tidak tampil', async () => {
  const { fetchFn } = mockFetch([
    ['movie:imdb/advanced-search', ok({ results: [{ title: 'Parasite', year: 1982, rating: 5 }] })],
    ['movie:rotten-tomatoes/movie/parasite_2019', ok({ title: 'Parasites', year: 2019, tomatometer: 10 })],
    ['movie:metacritic/movie/parasite', ok({ title: 'Parasite', year: 2020, metascore: 10 })],
    ['movie:letterboxd/film/parasite-2019', ok({ title: 'Parasite', year: 1982, rating: 2 })],
    ['movie:letterboxd/film/parasite', ok({ title: 'Parasite', year: 1982, rating: 2 })],
  ]);
  const res = await handleScoresRequest(FILM, fetchFn, 'k');
  assert.deepEqual(res.json.scores, {
    imdb: null,
    rottenTomatoes: null,
    metacritic: null,
    letterboxd: null,
  });
});

test('sumber gagal sebagian: yang lain tetap tampil', async () => {
  const { fetchFn } = mockFetch([
    ['movie:imdb/advanced-search', new Error('network')],
    ['movie:rotten-tomatoes/movie/parasite_2019', { status: 500, json: async () => ({}) }],
    ['movie:metacritic/movie/parasite', ok({ title: 'Parasite', year: 2019, metascore: '96' })],
    ['movie:letterboxd/film/parasite-2019', { status: 429, json: async () => ({}) }],
    ['movie:letterboxd/film/parasite', ok({ title: 'Parasite', year: 2019, rating: '4.6' })],
  ]);
  const res = await handleScoresRequest(FILM, fetchFn, 'k');
  assert.equal(res.status, 200);
  assert.equal(res.json.scores.imdb, null);
  assert.equal(res.json.scores.rottenTomatoes, null);
  assert.equal(res.json.scores.metacritic.metascore, 96);
  assert.equal(res.json.scores.letterboxd, null); // 429: slug kedua tidak dicoba
});

const FILM_TMDB = { ...FILM, tmdb_id: 496243 };
const mdblistOk = (data) => ({ status: 200, json: async () => data });
const mdblistParasite = {
  title: 'Parasite',
  year: 2019,
  ratings: [
    { source: 'imdb', value: 8.5, score: 85, votes: 1100000, url: 'https://www.imdb.com/title/tt6751668/' },
    { source: 'tomatoes', value: 99, score: 99, votes: 484, url: 'https://www.rottentomatoes.com/m/parasite_2019' },
    { source: 'tomatoesaudience', value: 90, score: 90, votes: 5000 },
    { source: 'metacritic', value: 96, score: 96, votes: 52, url: 'https://www.metacritic.com/movie/parasite/' },
    { source: 'metacriticuser', value: 8.8, score: 88, votes: 2349 },
    { source: 'letterboxd', value: 4.6, score: 92, votes: 2100000, url: 'https://letterboxd.com/film/parasite-2019/' },
  ],
};

test('MDBList lengkap: satu panggilan TMDB ID, empat sumber ternormalisasi', async () => {
  const { fetchFn, calls } = mockFetch([
    ['api.mdblist.com/tmdb/movie/496243', mdblistOk(mdblistParasite)],
  ]);
  const res = await handleScoresRequest(FILM_TMDB, fetchFn, { mdblistKey: 'MDB-KEY' });
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.includes('apikey=MDB-KEY'));
  assert.ok(!JSON.stringify(res).includes('MDB-KEY'));
  assert.deepEqual(res.json.scores, {
    imdb: { rating: 8.5, votes: 1100000, runtimeMinutes: null, url: 'https://www.imdb.com/title/tt6751668/' },
    rottenTomatoes: {
      tomatometer: 99, audienceScore: 90, consensus: null,
      criticReviewCount: 484, audienceReviewCount: 5000,
      url: 'https://www.rottentomatoes.com/m/parasite_2019',
    },
    metacritic: { metascore: 96, userScore: 8.8, sentiment: null, criticReviewCount: 52, url: 'https://www.metacritic.com/movie/parasite/' },
    letterboxd: { rating: 4.6, ratingCount: 2100000, url: 'https://letterboxd.com/film/parasite-2019/' },
  });
});

test('MDBList sebagian kosong + nilai 0: dilengkapi Zapi, konsensus dari Zapi', async () => {
  const partial = {
    title: 'Parasite', year: 2019,
    ratings: [
      { source: 'imdb', value: 8.5, votes: 1100000 },
      { source: 'tomatoes', value: 99, votes: 484 },
      { source: 'metacritic', value: 0, score: 0, votes: 0 },
      { source: 'letterboxd', value: null, score: null },
    ],
  };
  const { fetchFn, calls } = mockFetch([
    ['api.mdblist.com', mdblistOk(partial)],
    ['movie:rotten-tomatoes/movie/parasite_2019', ok({
      title: 'Parasite', year: 2019, tomatometer: 99, audienceScore: 90,
      criticsConsensus: 'Konsensus dari Zapi.', criticReviewCount: 484, audienceReviewCount: 5000,
    })],
    ['movie:metacritic/movie/parasite', ok({ title: 'Parasite', year: 2019, metascore: 96, userScore: 8.8 })],
    ['movie:letterboxd/film/parasite-2019', ok({ title: 'Parasite', year: 2019, rating: 4.6, ratingCount: 2100000 })],
  ]);
  const res = await handleScoresRequest(FILM_TMDB, fetchFn, { mdblistKey: 'm', zapiKey: 'z' });
  assert.equal(res.json.scores.imdb.rating, 8.5);
  assert.equal(res.json.scores.rottenTomatoes.consensus, 'Konsensus dari Zapi.');
  assert.equal(res.json.scores.rottenTomatoes.audienceScore, 90);
  assert.equal(res.json.scores.metacritic.metascore, 96);
  assert.equal(res.json.scores.letterboxd.rating, 4.6);
  assert.ok(!calls.some((c) => c.url.includes('movie:imdb')));
});

test('MDBList gagal total: jatuh ke Zapi', async () => {
  const { fetchFn } = mockFetch([
    ['api.mdblist.com', { status: 503, json: async () => ({}) }],
    ['movie:imdb/advanced-search', ok(imdbHit)],
    ['movie:rotten-tomatoes/movie/parasite_2019', ok({ title: 'Parasite', year: 2019, tomatometer: 99 })],
    ['movie:metacritic/movie/parasite', ok({ title: 'Parasite', year: 2019, metascore: 96 })],
    ['movie:letterboxd/film/parasite-2019', ok({ title: 'Parasite', year: 2019, rating: 4.6 })],
  ]);
  const res = await handleScoresRequest(FILM_TMDB, fetchFn, { mdblistKey: 'm', zapiKey: 'z' });
  assert.equal(res.json.scores.imdb.rating, 8.5);
  assert.equal(res.json.scores.rottenTomatoes.tomatometer, 99);
  assert.equal(res.json.scores.metacritic.metascore, 96);
  assert.equal(res.json.scores.letterboxd.rating, 4.6);
});

test('tanpa tmdb_id: MDBList dilewati, langsung Zapi', async () => {
  const { fetchFn, calls } = mockFetch([
    ['movie:imdb/advanced-search', ok(imdbHit)],
  ]);
  const res = await handleScoresRequest(FILM, fetchFn, { mdblistKey: 'm', zapiKey: 'z' });
  assert.equal(res.json.scores.imdb.rating, 8.5);
  assert.ok(!calls.some((c) => c.url.includes('mdblist')));
});

test('MDBList judul tidak cocok: hasil dibuang', async () => {
  const wrong = { ...mdblistParasite, title: 'Parasites' };
  const { fetchFn } = mockFetch([['api.mdblist.com', mdblistOk(wrong)]]);
  const res = await handleScoresRequest(FILM_TMDB, fetchFn, { mdblistKey: 'm' });
  assert.deepEqual(res.json.scores, {
    imdb: null, rottenTomatoes: null, metacritic: null, letterboxd: null,
  });
});

test('tanpa kedua key: 200 null semua, fetch tidak dipanggil', async () => {
  const { fetchFn, calls } = mockFetch([]);
  const res = await handleScoresRequest(FILM_TMDB, fetchFn, {});
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.scores, {
    imdb: null, rottenTomatoes: null, metacritic: null, letterboxd: null,
  });
  assert.equal(calls.length, 0);
});

test('audit: rating string kosong Zapi tidak mengarang skor 0', async () => {
  const fetchFn = async () => ({
    status: 200,
    json: async () => ({ data: { results: [{ title: 'Parasite', year: 2019, rating: '', voteCount: '' }] } }),
  });
  const res = await handleScoresRequest({ title: 'Parasite', year: 2019, type: 'film' }, fetchFn, 'k');
  assert.equal(res.json.scores.imdb, null);
});

test('audit: MDBList 0 persen dengan votes dipertahankan, judul/tahun kosong tidak membuang hasil', async () => {
  const fetchFn = async () => ({
    status: 200,
    json: async () => ({ title: '', year: '', ratings: [
      { source: 'tomatoes', value: 0, votes: 40 },
      { source: 'metacritic', value: 0, votes: 0 },
    ] }),
  });
  const res = await handleScoresRequest(
    { title: 'Film Buruk', year: 2020, type: 'film', tmdb_id: 1 }, fetchFn, { mdblistKey: 'm' });
  assert.equal(res.json.scores.rottenTomatoes.tomatometer, 0);
  assert.equal(res.json.scores.metacritic, null);
});
