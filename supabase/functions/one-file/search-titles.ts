// search-titles, versi satu file untuk deploy lewat Supabase Dashboard.
// Sumber asli di repo: supabase/functions/search-titles/index.ts + _shared/resilience.js + _shared/tmdb.js
// Secret: TMDB_TOKEN. Timeout upstream 8 detik, cache TTL in-memory
// (parsial hanya menit), rate limit per IP sesudah cache hit,
// 429 dibedakan dari data kosong, URL https saja.
/**
 * Ketahanan edge function tanpa layanan baru: timeout upstream, cache TTL
 * in-memory, dan rate limit per IP in-memory.
 *
 * Batas jujur: cache dan rate limit hidup per instance function. Instance
 * baru mulai kosong dan beberapa instance tidak berbagi hitungan, jadi ini
 * rem pengaman kuota, bukan batas global yang ketat.
 */

const UPSTREAM_TIMEOUT_MS = 8000;

function clone(value) {
  if (value == null || typeof value !== 'object') return value;
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value));
  }
}

/**
 * Fetch dengan AbortController + race timeout. Race penting untuk fetch
 * yang mengabaikan signal: pemanggil tetap berhenti menunggu pada batasnya.
 * @param {typeof fetch} fetchFn
 * @param {string} url
 * @param {object} [init]
 * @param {number} [timeoutMs]
 */
async function fetchWithTimeout(fetchFn, url, init = {}, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : UPSTREAM_TIMEOUT_MS;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller?.abort();
      const err = new Error('upstream_timeout');
      err.name = 'AbortError';
      err.code = 'upstream_timeout';
      reject(err);
    }, limit);
  });
  try {
    return await Promise.race([
      Promise.resolve().then(() => fetchFn(url, { ...init, signal: controller?.signal })),
      timeout,
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Fetch + baca body JSON dalam SATU deadline: body yang menggantung
 * ikut timeout, bukan lolos sesudah header datang. Request konkuren
 * identik (URL+header sama, cache-miss bersamaan) di-coalesce jadi
 * satu panggilan upstream; hasil di-clone per pemanggil.
 * @returns {Promise<{status: number, data: any, jsonError: boolean}>}
 */
const inflightByFetch = new WeakMap();
function fetchJsonWithTimeout(fetchFn, url, init = {}, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const key = `${url}\u0000${JSON.stringify(init?.headers ?? {})}`;
  let inflight = (typeof fetchFn === 'function' || typeof fetchFn === 'object') && fetchFn != null
    ? inflightByFetch.get(fetchFn)
    : null;
  if (!inflight) {
    inflight = new Map();
    if ((typeof fetchFn === 'function' || typeof fetchFn === 'object') && fetchFn != null) {
      inflightByFetch.set(fetchFn, inflight);
    }
  }
  const existing = inflight.get(key);
  if (existing) return existing.then((r) => clone(r));
  const run = (async () => {
    const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : UPSTREAM_TIMEOUT_MS;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer = null;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller?.abort();
        const err = new Error('upstream_timeout');
        err.name = 'AbortError';
        err.code = 'upstream_timeout';
        reject(err);
      }, limit);
    });
    try {
      return await Promise.race([
        (async () => {
          const res = await fetchFn(url, { ...init, signal: controller?.signal });
          if (!res) return { status: 0, data: null, jsonError: true };
          if (res.status >= 400) return { status: res.status, data: null, jsonError: false };
          try {
            return { status: res.status, data: await res.json(), jsonError: false };
          } catch {
            return { status: res.status, data: null, jsonError: true };
          }
        })(),
        timeout,
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  })();
  inflight.set(key, run);
  run.then(
    () => { if (inflight.get(key) === run) inflight.delete(key); },
    () => { if (inflight.get(key) === run) inflight.delete(key); },
  );
  return run.then((r) => clone(r));
}

/** Cache TTL kecil dengan eviksi entri tertua; nilai di-clone dua arah. */
function createTtlCache({ maxEntries = 200, now = () => Date.now() } = {}) {
  const entries = new Map();
  return {
    get(key) {
      const hit = entries.get(key);
      if (!hit) return undefined;
      if (hit.expiresAt <= now()) {
        entries.delete(key);
        return undefined;
      }
      // Sentuh urutan Map supaya eviksi membuang yang paling lama tak dipakai.
      entries.delete(key);
      entries.set(key, hit);
      return clone(hit.value);
    },
    set(key, value, ttlMs) {
      if (!key || !Number.isFinite(ttlMs) || ttlMs <= 0) return;
      entries.delete(key);
      entries.set(key, { value: clone(value), expiresAt: now() + ttlMs });
      while (entries.size > maxEntries) {
        entries.delete(entries.keys().next().value);
      }
    },
    delete(key) { entries.delete(key); },
    clear() { entries.clear(); },
    get size() { return entries.size; },
  };
}

/** Fixed-window rate limiter per kunci (biasanya IP). */
function createRateLimiter({ limit = 60, windowMs = 60_000, now = () => Date.now(), maxKeys = 1000 } = {}) {
  const buckets = new Map();
  return {
    check(key) {
      const id = String(key || 'unknown');
      const at = now();
      let bucket = buckets.get(id);
      if (!bucket || bucket.resetAt <= at) {
        bucket = { count: 0, resetAt: at + windowMs };
        buckets.delete(id);
        buckets.set(id, bucket);
        while (buckets.size > maxKeys) buckets.delete(buckets.keys().next().value);
      }
      bucket.count += 1;
      const allowed = bucket.count <= limit;
      return {
        allowed,
        remaining: Math.max(0, limit - bucket.count),
        retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((bucket.resetAt - at) / 1000)),
      };
    },
    clear() { buckets.clear(); },
  };
}

/**
 * IP klien dari header proxy. Header khusus platform (cf-connecting-ip,
 * x-real-ip) lebih tepercaya daripada x-forwarded-for kiriman klien;
 * untuk x-forwarded-for ambil hop TERAKHIR (ditambahkan proxy terdekat),
 * bukan hop pertama yang bisa dipalsukan pengirim. Tetap tidak bisa
 * dibuktikan dari kode saja apakah gateway Supabase menimpa header ini;
 * itu wajib diverifikasi live sebelum rate limit dianggap anti-palsu.
 */
function clientIpFromHeaders(headers) {
  const read = (name) => {
    if (!headers) return null;
    if (typeof headers.get === 'function') return headers.get(name);
    return headers[name] ?? headers[name.toLowerCase()] ?? null;
  };
  for (const name of ['cf-connecting-ip', 'x-real-ip']) {
    const value = read(name);
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 128);
  }
  const forwarded = read('x-forwarded-for');
  if (typeof forwarded === 'string' && forwarded.trim()) {
    const hops = forwarded.split(',').map((h) => h.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1].slice(0, 128);
  }
  return 'unknown';
}

/** Hanya URL https yang boleh jadi href/src dari data backend. */
function httpsUrlOrNull(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

/**
 * State cache/limiter per identitas fetchFn. Di produksi fetch global yang
 * sama dipakai ulang antar request dalam satu instance; di tes tiap fake
 * fetch mendapat state sendiri sehingga tidak bocor antar kasus.
 */
const scopedStates = new WeakMap();
function scopedState(fetchFn, factory) {
  if ((typeof fetchFn !== 'function' && typeof fetchFn !== 'object') || fetchFn == null) {
    return factory();
  }
  let state = scopedStates.get(fetchFn);
  if (!state) {
    state = factory();
    scopedStates.set(fetchFn, state);
  }
  return state;
}

/** Cek rate limit; kembalikan respons 429 siap pakai atau null bila lolos. */
function rateLimitGate(limiter, clientIp) {
  if (!limiter) return null;
  const result = limiter.check(clientIp || 'unknown');
  if (result.allowed) return null;
  return {
    status: 429,
    json: { error: 'rate_limited', retry_after_seconds: result.retryAfterSeconds },
  };
}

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


const API_BASE = 'https://api.themoviedb.org/3';
const POSTER_BASE = 'https://image.tmdb.org/t/p/w342';
const BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
const PROFILE_BASE = 'https://image.tmdb.org/t/p/w185';

/**
 * @param {string|undefined|null} date
 * @returns {number|null}
 */
function yearFrom(date) {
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
function cleanOverview(value) {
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
function mapSearchResults(raw, fallbackType) {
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
function mapDetails(raw, type, fallbackRaw = null) {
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
function mapExtras(raw, type) {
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
    trailer_official: Boolean(trailer?.official && trailer?.type === 'Trailer'),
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
    res = await fetchJsonWithTimeout(fetchFn, url, { headers: { Authorization: `Bearer ${token}` } }, timeoutMs);
  } catch {
    return { status: 502, json: { error: 'upstream' } };
  }
  if (!res || res.status === 0) return { status: 502, json: { error: 'upstream' } };
  if (res.status === 429) return { status: 429, json: { error: 'rate_limited' } };
  if (res.status >= 400 || res.jsonError) return { status: 502, json: { error: 'upstream' } };
  return { status: 200, data: res.data };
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
async function handleTmdbRequest(body, fetchFn, token, opts = {}) {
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

const corsHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders,
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      },
    });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'bad_request' }), { status: 400, headers: corsHeaders });
  }
  const { status, json } = await handleTmdbRequest(body, fetch, Deno.env.get('TMDB_TOKEN'), {
    clientIp: clientIpFromHeaders(req.headers),
  });
  const headers = { ...corsHeaders };
  if (json?.retry_after_seconds) headers['Retry-After'] = String(json.retry_after_seconds);
  return new Response(JSON.stringify(json), { status, headers });
});
