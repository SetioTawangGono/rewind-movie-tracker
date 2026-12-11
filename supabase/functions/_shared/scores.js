/**
 * Panel Skor Lengkap: ambil skor IMDb, Rotten Tomatoes, Metacritic, dan
 * Letterboxd, lalu normalkan jadi satu bentuk. Sumber utama MDBList
 * (satu panggilan per judul, keyed TMDB ID); Zapi jadi fallback untuk
 * sumber yang masih kosong dan konsensus kritikus prosa.
 * Logika murni: fetch dan API key disuntikkan, jadi bisa dites tanpa jaringan.
 * Kunci hanya hidup di secret Edge Function, tidak pernah ke frontend.
 */

import {
  fetchWithTimeout,
  createTtlCache,
  createRateLimiter,
  scopedState,
  rateLimitGate,
  httpsUrlOrNull,
} from './resilience.js';

const ZAPI_BASE = 'https://api.zapi.ink';
const MDBLIST_BASE = 'https://api.mdblist.com';

const EMPTY_SCORES = {
  imdb: null,
  rottenTomatoes: null,
  metacritic: null,
  letterboxd: null,
};

/**
 * Normalisasi judul untuk pencocokan: huruf kecil, aksen dibuang,
 * tanda baca jadi spasi, "&" jadi "and".
 * @param {unknown} title
 * @returns {string}
 */
export function normalizeTitle(title) {
  if (typeof title !== 'string') return '';
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Slug dari judul: normalisasi lalu spasi diganti pemisah sumbernya
 * ("_" untuk Rotten Tomatoes, "-" untuk Metacritic/Letterboxd).
 * @param {unknown} title
 * @param {string} [separator]
 * @returns {string}
 */
export function slugify(title, separator = '-') {
  return normalizeTitle(title).replace(/ /g, separator);
}

/**
 * Judul hasil harus cocok ternormalisasi DAN tahunnya cocok.
 * Tahun yang diharapkan tidak diketahui: cukup judul.
 * Tahun hasil hilang padahal diharapkan diketahui: ragu, buang.
 * @param {unknown} resultTitle
 * @param {unknown} resultYear
 * @param {string} title
 * @param {number|null} year
 * @returns {boolean}
 */
export function isTitleMatch(resultTitle, resultYear, title, year) {
  const expected = normalizeTitle(title);
  if (!expected || normalizeTitle(resultTitle) !== expected) return false;
  if (year == null) return true;
  const actual = typeof resultYear === 'string' ? Number(resultYear) : resultYear;
  return Number.isInteger(actual) && actual === year;
}

/** Angka dari nilai API yang bisa berupa number atau string ("96%", "9.5"). */
function num(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    // '' dan '%' harus null: Number('') === 0 akan mengarang skor 0.
    let cleaned = value.replace(/[%\s]/g, '');
    if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) cleaned = cleaned.replace(/,/g, '');
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Skor 0 hanya nyata bila ada penilai; tanpa itu 0 berarti sumber kosong. */
function scoreOrNull(value, count) {
  const n = num(value);
  if (n == null || n < 0) return null;
  if (n === 0 && !(num(count) > 0)) return null;
  return n;
}

function text(value, max = 500) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function url(value) {
  return httpsUrlOrNull(text(value, 500));
}

/**
 * GET satu endpoint Zapi. Kegagalan apa pun (jaringan, status >= 400,
 * JSON rusak) jadi null, tidak menggagalkan sumber lain.
 * Envelope Zapi: { project, data, timestamp }.
 */
async function fetchZapi(fetchFn, apiKey, path, ctx = {}) {
  let res;
  try {
    res = await fetchWithTimeout(fetchFn, `${ZAPI_BASE}${path}`, { headers: { 'x-api-key': apiKey } }, ctx.timeoutMs);
  } catch {
    ctx.upstreamErrors = (ctx.upstreamErrors ?? 0) + 1;
    return null;
  }
  if (!res) { ctx.upstreamErrors = (ctx.upstreamErrors ?? 0) + 1; return null; }
  if (res.status === 429) { ctx.rateLimited = true; return null; }
  if (res.status >= 400) { ctx.upstreamErrors = (ctx.upstreamErrors ?? 0) + 1; return null; }
  try {
    const json = await res.json();
    return json?.data ?? json ?? null;
  } catch {
    ctx.upstreamErrors = (ctx.upstreamErrors ?? 0) + 1;
    return null;
  }
}

async function fetchImdb(fetchFn, apiKey, title, year, type, ctx = {}) {
  const params = new URLSearchParams({
    q: title,
    type: type === 'film' ? 'movie' : 'tv-series',
  });
  if (year != null) {
    params.set('yearFrom', String(year));
    params.set('yearTo', String(year));
  }
  const data = await fetchZapi(
    fetchFn,
    apiKey,
    `/v1/movie:imdb/advanced-search?${params.toString()}`,
    ctx,
  );
  const results = Array.isArray(data?.results) ? data.results : [];
  const hit = results.find((r) => isTitleMatch(r?.title, r?.year, title, year));
  if (!hit) return null;

  const rating = num(hit.rating);
  if (rating == null || rating <= 0) return null;
  const id = text(hit.id, 32);
  return {
    rating,
    votes: num(hit.voteCount),
    runtimeMinutes: num(hit.runtimeMinutes),
    url: url(hit.url) ?? (id && /^tt\d+$/.test(id) ? `https://www.imdb.com/title/${id}/` : null),
  };
}

async function fetchRottenTomatoes(fetchFn, apiKey, title, year, type, ctx = {}) {
  const base = slugify(title, '_');
  if (!base) return null;
  // Pola slug RT: film memakai tahun (parasite_2019), series polos (breaking_bad).
  const slug = type === 'film' && year != null ? `${base}_${year}` : base;
  const kind = type === 'film' ? 'movie' : 'tv';
  const data = await fetchZapi(
    fetchFn,
    apiKey,
    `/v1/movie:rotten-tomatoes/${kind}/${encodeURIComponent(slug)}`,
    ctx,
  );
  if (!data || !isTitleMatch(data.title, data.year, title, year)) return null;

  const tomatometer = scoreOrNull(data.tomatometer, data.criticReviewCount);
  const audienceScore = scoreOrNull(data.audienceScore, data.audienceReviewCount);
  if (tomatometer == null && audienceScore == null) return null;
  return {
    tomatometer,
    audienceScore,
    consensus: text(data.criticsConsensus),
    criticReviewCount: num(data.criticReviewCount),
    audienceReviewCount: num(data.audienceReviewCount),
    url: url(data.url),
  };
}

async function fetchMetacritic(fetchFn, apiKey, title, year, type, ctx = {}) {
  const slug = slugify(title, '-');
  if (!slug) return null;
  const kind = type === 'film' ? 'movie' : 'tv';
  const data = await fetchZapi(
    fetchFn,
    apiKey,
    `/v1/movie:metacritic/${kind}/${encodeURIComponent(slug)}`,
    ctx,
  );
  if (!data || !isTitleMatch(data.title, data.year, title, year)) return null;

  const metascore = scoreOrNull(data.metascore, data.criticReviewCount);
  const userScore = scoreOrNull(data.userScore, data.userReviewCount ?? data.criticReviewCount);
  if (metascore == null && userScore == null) return null;
  return {
    metascore,
    userScore,
    sentiment: text(data.metascoreSentiment, 80),
    criticReviewCount: num(data.criticReviewCount),
    url: url(data.url),
  };
}

async function fetchLetterboxd(fetchFn, apiKey, title, year, type, ctx = {}) {
  if (type !== 'film') return null; // Letterboxd hanya film.
  const base = slugify(title, '-');
  if (!base) return null;
  // Coba slug-tahun dulu (parasite-2019), lalu slug polos.
  const slugs = year != null ? [`${base}-${year}`, base] : [base];
  for (const slug of slugs) {
    const data = await fetchZapi(
      fetchFn,
      apiKey,
      `/v1/movie:letterboxd/film/${encodeURIComponent(slug)}`,
      ctx,
    );
    if (ctx.rateLimited) return null; // 429: jangan bakar slug kedua
    if (!data || !isTitleMatch(data.title, data.year, title, year)) continue;
    const rating = num(data.rating);
    if (rating == null || rating <= 0) continue;
    return { rating, ratingCount: num(data.ratingCount), url: url(data.url) };
  }
  return null;
}


/** Nilai positif; 0/null/negatif berarti sumber kosong di MDBList. */
function positive(value) {
  const n = num(value);
  return n != null && n > 0 ? n : null;
}

/**
 * Nilai satu rating MDBList pada skala aslinya. `value` adalah skala asli
 * (IMDb 0-10, Tomatoes 0-100, Letterboxd 0-5); `score` ternormalisasi 0-100
 * dipakai hanya bila value hilang, dikonversi balik dengan `scoreDivisor`.
 */
function ratingValue(entry, scoreDivisor, allowZero = false) {
  const value = allowZero ? scoreOrNull(entry?.value, entry?.votes) : positive(entry?.value);
  if (value != null) return value;
  const score = allowZero ? scoreOrNull(entry?.score, entry?.votes) : positive(entry?.score);
  return score == null ? null : score / scoreDivisor;
}

/**
 * MDBList: satu panggilan keyed TMDB ID, ratings array per sumber.
 * Bentuk field bisa bervariasi, jadi semua dibaca defensif. Judul/tahun
 * hasil divalidasi bila field-nya ada; tidak cocok = seluruh hasil dibuang.
 */
async function fetchMdblist(fetchFn, apiKey, tmdbId, title, year, type, ctx = {}) {
  const kind = type === 'film' ? 'movie' : 'show';
  let res;
  try {
    res = await fetchWithTimeout(
      fetchFn,
      `${MDBLIST_BASE}/tmdb/${kind}/${tmdbId}?apikey=${encodeURIComponent(apiKey)}`,
      {},
      ctx.timeoutMs,
    );
  } catch {
    ctx.upstreamErrors = (ctx.upstreamErrors ?? 0) + 1;
    return null;
  }
  if (!res) { ctx.upstreamErrors = (ctx.upstreamErrors ?? 0) + 1; return null; }
  if (res.status === 429) { ctx.rateLimited = true; return null; }
  if (res.status >= 400) { ctx.upstreamErrors = (ctx.upstreamErrors ?? 0) + 1; return null; }
  let data;
  try {
    data = await res.json();
  } catch {
    ctx.upstreamErrors = (ctx.upstreamErrors ?? 0) + 1;
    return null;
  }
  if (!data || typeof data !== 'object') return null;

  const resultTitle = text(data.title) ?? text(data.name);
  const releasedYear = typeof data.released === 'string' && /^\d{4}/.test(data.released)
    ? Number(data.released.slice(0, 4))
    : null;
  const resultYear = num(data.year) ?? num(data.release_year) ?? releasedYear;
  if (resultTitle != null && normalizeTitle(resultTitle) !== normalizeTitle(title)) return null;
  if (resultYear != null && resultYear > 0 && year != null && resultYear !== year) return null;

  const ratings = Array.isArray(data.ratings) ? data.ratings : [];
  const bySource = {};
  for (const entry of ratings) {
    const source = String(entry?.source ?? '').toLowerCase().replace(/[^a-z]/g, '');
    if (source && !(source in bySource)) bySource[source] = entry;
  }
  const pick = (...names) => {
    for (const name of names) if (bySource[name]) return bySource[name];
    return null;
  };

  const scores = { ...EMPTY_SCORES };

  const imdb = pick('imdb');
  const imdbRating = imdb && ratingValue(imdb, 10);
  if (imdbRating) {
    scores.imdb = {
      rating: imdbRating,
      votes: positive(imdb.votes),
      runtimeMinutes: positive(data.runtime) ?? positive(data.runtimeMinutes),
      url: url(imdb.url),
    };
  }

  const tomatoes = pick('tomatoes', 'rottentomatoes');
  const audience = pick('tomatoesaudience', 'popcorn', 'audiencescore', 'tomatoespopcorn');
  const tomatometer = tomatoes ? ratingValue(tomatoes, 1, true) : null;
  const audienceScore = audience ? ratingValue(audience, 1, true) : null;
  if (tomatometer != null || audienceScore != null) {
    scores.rottenTomatoes = {
      tomatometer: tomatometer ?? null,
      audienceScore: audienceScore ?? null,
      consensus: null, // MDBList tidak punya konsensus prosa; Zapi yang mengisi.
      criticReviewCount: positive(tomatoes?.votes),
      audienceReviewCount: positive(audience?.votes),
      url: url(tomatoes?.url) ?? url(audience?.url),
    };
  }

  const metacritic = pick('metacritic');
  const metacriticUser = pick('metacriticuser', 'userscore');
  const metascore = metacritic ? ratingValue(metacritic, 1, true) : null;
  const userScore = metacriticUser ? ratingValue(metacriticUser, 10, true) : null;
  if (metascore != null || userScore != null) {
    scores.metacritic = {
      metascore: metascore ?? null,
      userScore: userScore ?? null,
      sentiment: null,
      criticReviewCount: positive(metacritic?.votes),
      url: url(metacritic?.url) ?? url(metacriticUser?.url),
    };
  }

  const letterboxd = pick('letterboxd');
  const letterboxdRating = letterboxd && ratingValue(letterboxd, 20);
  if (letterboxdRating) {
    scores.letterboxd = {
      rating: letterboxdRating,
      ratingCount: positive(letterboxd.votes),
      url: url(letterboxd.url),
    };
  }

  return scores;
}

/**
 * @param {{title?: string, year?: number|null, type?: string, tmdb_id?: number|null}} body
 * @param {typeof fetch} fetchFn
 * @param {{mdblistKey?: string, zapiKey?: string}|string} keys secret MDBLIST_KEY
 *   (utama) dan ZAPI_KEY (fallback); string diperlakukan sebagai zapiKey lama.
 *   Tanpa keduanya: panel sembunyi, bukan error.
 * @returns {Promise<{status: number, json: object}>}
 */
export async function handleScoresRequest(body, fetchFn, keys, opts = {}) {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const type = body?.type;
  const year = body?.year ?? null;
  const tmdbId = body?.tmdb_id ?? null;

  if (
    !title ||
    title.length > 300 ||
    (type !== 'film' && type !== 'series') ||
    (year !== null && (!Number.isInteger(year) || year < 1800 || year > 2200)) ||
    (tmdbId !== null && (!Number.isInteger(tmdbId) || tmdbId <= 0))
  ) {
    return { status: 400, json: { error: 'bad_request' } };
  }

  const state = scopedState(fetchFn, () => ({
    cache: createTtlCache({ maxEntries: 300 }),
    limiter: createRateLimiter({ limit: 90, windowMs: 60_000 }),
  }));
  const cache = opts.cache === false ? null : (opts.cache ?? state.cache);
  const limiter = opts.rateLimiter === false ? null : (opts.rateLimiter ?? state.limiter);
  const cacheKey = `scores:${type}:${tmdbId ?? ''}:${title.toLowerCase()}:${year ?? ''}`;
  if (cache) {
    const hit = cache.get(cacheKey);
    if (hit) return hit; // cache hit tidak memakan kuota rate limit
  }
  const gate = rateLimitGate(limiter, opts.clientIp);
  if (gate) return gate;
  const ctx = { timeoutMs: opts.timeoutMs, rateLimited: false, upstreamErrors: 0 };

  const mdblistKey = typeof keys === 'object' && keys ? keys.mdblistKey ?? '' : '';
  const zapiKey = typeof keys === 'string' ? keys : keys?.zapiKey ?? '';
  if (!mdblistKey && !zapiKey) {
    return { status: 200, json: { scores: { ...EMPTY_SCORES } } };
  }

  // Utama: MDBList sekali panggilan, hanya bila judul punya TMDB ID.
  let scores = { ...EMPTY_SCORES };
  if (mdblistKey && tmdbId != null) {
    scores = (await fetchMdblist(fetchFn, mdblistKey, tmdbId, title, year, type, ctx)) ??
      { ...EMPTY_SCORES };
  }

  // Fallback: sumber yang masih kosong dilengkapi Zapi. RT yang sudah ada
  // tetap dilengkapi konsensus prosanya dari Zapi bila belum ada.
  if (zapiKey) {
    const jobs = [];
    if (!scores.imdb) {
      jobs.push(fetchImdb(fetchFn, zapiKey, title, year, type, ctx).then((v) => { scores.imdb = v; }));
    }
    if (!scores.rottenTomatoes || !scores.rottenTomatoes.consensus) {
      jobs.push(fetchRottenTomatoes(fetchFn, zapiKey, title, year, type, ctx).then((v) => {
        if (!v) return;
        scores.rottenTomatoes = scores.rottenTomatoes
          ? {
              ...scores.rottenTomatoes,
              tomatometer: scores.rottenTomatoes.tomatometer ?? v.tomatometer,
              audienceScore: scores.rottenTomatoes.audienceScore ?? v.audienceScore,
              consensus: v.consensus,
              criticReviewCount: scores.rottenTomatoes.criticReviewCount ?? v.criticReviewCount,
              audienceReviewCount:
                scores.rottenTomatoes.audienceReviewCount ?? v.audienceReviewCount,
              url: scores.rottenTomatoes.url ?? v.url,
            }
          : v;
      }));
    }
    if (!scores.metacritic) {
      jobs.push(fetchMetacritic(fetchFn, zapiKey, title, year, type, ctx).then((v) => {
        scores.metacritic = v;
      }));
    }
    if (!scores.letterboxd && type === 'film') {
      jobs.push(fetchLetterboxd(fetchFn, zapiKey, title, year, type, ctx).then((v) => {
        scores.letterboxd = v;
      }));
    }
    await Promise.all(jobs);
  }

  const hasAny = Boolean(scores.imdb || scores.rottenTomatoes || scores.metacritic || scores.letterboxd);
  // Kuota habis bukan "tidak ada skor": bedakan ke klien dan negative-cache
  // singkat supaya detail/pratinjau berikutnya tidak fan-out ulang membabi buta.
  if (!hasAny && ctx.rateLimited) {
    const limited = {
      status: 429,
      json: { error: 'rate_limited', retry_after_seconds: 60, scores },
    };
    if (cache) cache.set(cacheKey, limited, 60_000);
    return limited;
  }
  const result = {
    status: 200,
    json: ctx.rateLimited ? { scores, warning: 'rate_limited' } : { scores },
  };
  // Hasil parsial (sebagian sumber 429/error) hanya di-cache 2 menit,
  // kosong karena error non-429 60 detik; kosong bersih 5 menit;
  // lengkap bersih 6 jam. Parsial tidak boleh terkunci berjam-jam.
  const partial = ctx.rateLimited || ctx.upstreamErrors > 0;
  const ttl = hasAny
    ? (partial ? 2 * 60_000 : 6 * 60 * 60_000)
    : (partial ? 60_000 : 5 * 60_000);
  if (cache) cache.set(cacheKey, result, ttl);
  return result;
}
