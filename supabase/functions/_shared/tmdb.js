/**
 * @typedef {'film'|'series'} TitleType
 *
 * @typedef {Object} SearchResult
 * @property {number} tmdb_id
 * @property {TitleType} type
 * @property {string} title
 * @property {number|null} year
 * @property {string|null} poster_url
 * @property {string|null} overview
 * @property {number|null} [rating]
 *
 * @typedef {SearchResult & {
 *   genres: string[],
 *   total_seasons: number|null,
 *   total_episodes: number|null,
 *   backdrop_url: string|null,
 *   overview_lang: 'id'|'en'|null,
 * }} Metadata
 */

import {
  fetchWithTimeout,
  createTtlCache,
  createRateLimiter,
  scopedState,
  rateLimitGate,
} from './resilience.js';

const API_BASE = 'https://api.themoviedb.org/3';
const POSTER_BASE = 'https://image.tmdb.org/t/p/w342';
const BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
const PROFILE_BASE = 'https://image.tmdb.org/t/p/w185';

/**
 * @param {string|undefined|null} date
 * @returns {number|null}
 */
export function yearFrom(date) {
  if (!date) return null;
  const s = String(date);
  if (!/^\d{4}/.test(s)) return null;
  const year = parseInt(s.slice(0, 4), 10);
  return year > 0 ? year : null; // TMDB kadang mengirim 0000-00-00
}

/** Teks bersih atau null; string kosong/whitespace tidak boleh lolos. */
function cleanText(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** Judul pertama yang tidak kosong: lokal, lalu nama alternatif, lalu asli. */
function pickTitle(...values) {
  for (const value of values) {
    const title = cleanText(value);
    if (title) return title;
  }
  return '';
}

function positiveInt(value) {
  return Number.isInteger(value) && value > 0 ? value : null;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function posterUrl(path) {
  return path ? POSTER_BASE + path : null;
}

function backdropUrl(path) {
  return path ? BACKDROP_BASE + path : null;
}

/**
 * Overview TMDB language=id-ID sering string kosong untuk film yang belum
 * diterjemahkan. Kosong/whitespace harus jadi null, bukan lolos sebagai ''
 * (?? hanya menangkap null/undefined), supaya fallback en-US bisa jalan
 * dan UI tidak menampilkan sinopsis kosong.
 * @param {unknown} value
 * @returns {string|null}
 */
export function cleanOverview(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/**
 * @param {any} raw
 * @param {TitleType} [fallbackType] dipakai bila hasil tidak membawa
 *   media_type (endpoint recommendations TMDB tidak selalu menyertakannya)
 * @returns {SearchResult[]}
 */
export function mapSearchResults(raw, fallbackType) {
  return asArray(raw?.results)
    .filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        positiveInt(item.id) != null &&
        (item.media_type === 'movie' ||
          item.media_type === 'tv' ||
          (!item.media_type && (fallbackType === 'film' || fallbackType === 'series'))),
    )
    .map((item) => ({
      tmdb_id: item.id,
      type: item.media_type ? (item.media_type === 'movie' ? 'film' : 'series') : fallbackType,
      title: pickTitle(item.title, item.name, item.original_title, item.original_name),
      year: yearFrom(item.release_date || item.first_air_date),
      poster_url: posterUrl(item.poster_path),
      overview: cleanOverview(item.overview),
      rating: typeof item.vote_average === 'number' && item.vote_average > 0 ? item.vote_average : null,
    }));
}

/**
 * @param {any} raw response details id-ID
 * @param {TitleType} type
 * @param {any} [fallbackRaw] response details en-US (request extras yang sama);
 *   overview-nya dipakai hanya bila overview id-ID kosong, ditandai
 *   overview_lang 'en' supaya UI bisa memberi label bahasa Inggris.
 * @returns {Metadata}
 */
export function mapDetails(raw, type, fallbackRaw = null) {
  const isSeries = type === 'series';
  const overviewId = cleanOverview(raw.overview);
  const overviewEn = overviewId ? null : cleanOverview(fallbackRaw?.overview);
  return {
    tmdb_id: raw.id,
    type,
    title: pickTitle(
      raw.title, raw.name,
      fallbackRaw?.title, fallbackRaw?.name,
      raw.original_title, raw.original_name,
    ),
    year: yearFrom(raw.release_date || raw.first_air_date),
    poster_url: posterUrl(raw.poster_path),
    overview: overviewId ?? overviewEn,
    overview_lang: overviewId ? 'id' : overviewEn ? 'en' : null,
    genres: [...new Set(asArray(raw.genres).map((genre) => cleanText(genre?.name)).filter(Boolean))],
    total_seasons: isSeries ? positiveInt(raw.number_of_seasons) : null,
    total_episodes: isSeries ? positiveInt(raw.number_of_episodes) : null,
    backdrop_url: backdropUrl(raw.backdrop_path),
  };
}

/**
 * Ekstra halaman detail dari append_to_response=credits,videos bahasa en-US.
 * Credits/videos sengaja en-US: language=id-ID membuat nama cast/sutradara
 * non-Latin (mis. Hangul untuk film Korea) dan trailer resmi sering kosong.
 * Terpisah dari Metadata supaya insert koleksi tidak membawa kolom asing.
 * @param {any} raw
 * @param {TitleType} type
 * @returns {{cast: {name: string, character: string|null, profile_url: string|null}[],
 *            director: string|null, trailer_key: string|null,
 *            runtime_minutes: number|null}}
 */
export function mapExtras(raw, type) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const cast = asArray(raw.credits?.cast).slice(0, 10).map((person) => ({
    name: cleanText(person?.name) ?? '',
    character: cleanText(person?.character),
    profile_url: person?.profile_path ? PROFILE_BASE + person.profile_path : null,
  })).filter((person) => person.name);

  const crew = asArray(raw.credits?.crew);
  const director = pickTitle(
    crew.find((person) => person?.job === 'Director')?.name,
    type === 'series' ? asArray(raw.created_by)[0]?.name : null,
  ) || null;

  const videos = asArray(raw.videos?.results).filter(
    (v) => v.site === 'YouTube' && typeof v.key === 'string' && /^[\w-]{6,20}$/.test(v.key),
  );
  const trailer =
    videos.find((v) => v.type === 'Trailer' && v.official) ??
    videos.find((v) => v.type === 'Trailer') ??
    videos.find((v) => v.type === 'Teaser' && v.official) ??
    null;

  const runtime = type === 'film'
    ? raw.runtime
    : asArray(raw.episode_run_time).find((value) => Number.isFinite(value) && value > 0);
  return {
    cast,
    director: director || null,
    trailer_key: trailer?.key ?? null,
    trailer_official: Boolean(trailer?.official),
    runtime_minutes: Number.isFinite(runtime) && runtime > 0 ? runtime : null,
  };
}

function badRequest() {
  return { status: 400, json: { error: 'bad_request' } };
}

/**
 * Satu panggilan TMDB dengan pemetaan galat seragam.
 * @returns {Promise<{status: number, data?: any, json?: object}>}
 */
async function fetchTmdbJson(url, fetchFn, token, timeoutMs) {
  let res;
  try {
    res = await fetchWithTimeout(fetchFn, url, { headers: { Authorization: `Bearer ${token}` } }, timeoutMs);
  } catch {
    return { status: 502, json: { error: 'upstream' } };
  }
  if (!res) return { status: 502, json: { error: 'upstream' } };
  if (res.status === 429) return { status: 429, json: { error: 'rate_limited' } };
  if (res.status >= 400) return { status: 502, json: { error: 'upstream' } };
  try {
    return { status: 200, data: await res.json() };
  } catch {
    return { status: 502, json: { error: 'upstream' } };
  }
}

/**
 * Details dua request paralel: metadata id-ID (judul/sinopsis/genre Indonesia)
 * dan extras en-US append credits,videos (nama Latin + trailer resmi).
 * Kegagalan extras tidak menggagalkan metadata: extras kosong, runtime
 * tetap diambil dari metadata id-ID.
 */
async function handleDetails(body, fetchFn, token, timeoutMs) {
  const tmdbId = Number(body.tmdb_id);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return badRequest();
  if (body.type !== 'film' && body.type !== 'series') return badRequest();
  const kind = body.type === 'film' ? 'movie' : 'tv';
  const [meta, extra] = await Promise.all([
    fetchTmdbJson(`${API_BASE}/${kind}/${tmdbId}?language=id-ID`, fetchFn, token, timeoutMs),
    fetchTmdbJson(`${API_BASE}/${kind}/${tmdbId}?language=en-US&append_to_response=credits,videos`, fetchFn, token, timeoutMs),
  ]);
  if (meta.status !== 200) return { status: meta.status, json: meta.json };
  const extras = extra.status === 200
    ? mapExtras(extra.data, body.type)
    : { cast: [], director: null, trailer_key: null, trailer_official: false, runtime_minutes: null };
  extras.runtime_minutes ??= mapExtras(meta.data, body.type).runtime_minutes;
  return {
    status: 200,
    partial: extra.status !== 200,
    json: { metadata: mapDetails(meta.data, body.type, extra.status === 200 ? extra.data : null), extras },
  };
}

/**
 * @param {any} body
 * @param {typeof fetch} fetchFn
 * @param {string|undefined} token
 * @returns {Promise<{status: number, json: object}>}
 */
export async function handleTmdbRequest(body, fetchFn, token, opts = {}) {
  const state = scopedState(fetchFn, () => ({
    cache: createTtlCache({ maxEntries: 300 }),
    limiter: createRateLimiter({ limit: 180, windowMs: 60_000 }),
  }));
  const cache = opts.cache === false ? null : (opts.cache ?? state.cache);
  const limiter = opts.rateLimiter === false ? null : (opts.rateLimiter ?? state.limiter);
  const timeoutMs = opts.timeoutMs;

  const cacheKey = (() => {
    if (body?.mode === 'details') return `details:${body.type}:${body.tmdb_id}`;
    if (body?.mode === 'search' && typeof body.query === 'string') {
      return `search:${body.query.trim().toLowerCase()}`;
    }
    if (body?.mode === 'now_playing' || body?.mode === 'trending') return body.mode;
    if (body?.mode === 'recommendations') return `rec:${body.type}:${body.tmdb_id}`;
    return null;
  })();
  const ttlMs = body?.mode === 'details' ? 6 * 60 * 60_000
    : body?.mode === 'recommendations' ? 60 * 60_000
    : body?.mode === 'search' ? 5 * 60_000
    : 15 * 60_000;
  if (cache && cacheKey) {
    const hit = cache.get(cacheKey);
    if (hit) return hit; // cache hit tidak memakan kuota rate limit
  }
  const gate = rateLimitGate(limiter, opts.clientIp);
  if (gate) return gate;
  const remember = (result) => {
    if (cache && cacheKey) {
      if (result.status === 200) {
        // Parsial (extras gagal) atau hasil kosong: TTL menit, bukan jam.
        const empty = Array.isArray(result.json?.results) && result.json.results.length === 0;
        cache.set(cacheKey, result, result.partial || empty ? 2 * 60_000 : ttlMs);
      } else if (result.status === 429) cache.set(cacheKey, result, 60_000);
    }
    const { partial, ...clean } = result;
    return clean;
  };

  if (body?.mode === 'details') return remember(await handleDetails(body, fetchFn, token, timeoutMs));

  let url;
  if (body?.mode === 'search') {
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!query || query.length > 200) return badRequest();
    url = `${API_BASE}/search/multi?query=${encodeURIComponent(query)}&language=id-ID`;
  } else if (body?.mode === 'now_playing') {
    url = `${API_BASE}/movie/now_playing?language=id-ID&region=ID`;
  } else if (body?.mode === 'trending') {
    url = `${API_BASE}/trending/all/week?language=id-ID`;
  } else if (body?.mode === 'recommendations') {
    const tmdbId = Number(body.tmdb_id);
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) return badRequest();
    if (body.type !== 'film' && body.type !== 'series') return badRequest();
    const kind = body.type === 'film' ? 'movie' : 'tv';
    url = `${API_BASE}/${kind}/${tmdbId}/recommendations?language=id-ID`;
  } else {
    return badRequest();
  }

  const { status, data, json } = await fetchTmdbJson(url, fetchFn, token, timeoutMs);
  if (status !== 200) return remember({ status, json });
  if (body.mode === 'search') {
    return remember({ status: 200, json: { results: mapSearchResults(data) } });
  }
  if (body.mode === 'now_playing') {
    return remember({ status: 200, json: { results: mapSearchResults(data, 'film').slice(0, 10) } });
  }
  if (body.mode === 'trending') {
    return remember({ status: 200, json: { results: mapSearchResults(data).slice(0, 12) } });
  }
  return remember({ status: 200, json: { results: mapSearchResults(data, body.type).slice(0, 12) } });
}
