const UPSTREAM_TIMEOUT_MS = 8000;
function clone(value) {
  if (value == null || typeof value !== 'object') return value;
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value));
  }
}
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
function clientIpFromHeaders(headers) {
  const read = (name) => {
    if (!headers) return null;
    if (typeof headers.get === 'function') return headers.get(name);
    return headers[name] ?? headers[name.toLowerCase()] ?? null;
  };
  const forwarded = read('x-forwarded-for');
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 128) || 'unknown';
  }
  for (const name of ['cf-connecting-ip', 'x-real-ip']) {
    const value = read(name);
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 128);
  }
  return 'unknown';
}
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
function rateLimitGate(limiter, clientIp) {
  if (!limiter) return null;
  const result = limiter.check(clientIp || 'unknown');
  if (result.allowed) return null;
  return {
    status: 429,
    json: { error: 'rate_limited', retry_after_seconds: result.retryAfterSeconds },
  };
}
const API_BASE = 'https://api.themoviedb.org/3';
const POSTER_BASE = 'https://image.tmdb.org/t/p/w342';
const BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
const PROFILE_BASE = 'https://image.tmdb.org/t/p/w185';
function yearFrom(date) {
  if (!date) return null;
  const s = String(date);
  if (!/^\d{4}/.test(s)) return null;
  const year = parseInt(s.slice(0, 4), 10);
  return year > 0 ? year : null; // TMDB kadang mengirim 0000-00-00
}
function cleanText(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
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
function cleanOverview(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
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
    trailer_official: Boolean(trailer?.official),
    runtime_minutes: Number.isFinite(runtime) && runtime > 0 ? runtime : null,
  };
}
function badRequest() {
  return { status: 400, json: { error: 'bad_request' } };
}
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
  return { status: 200, json: { metadata: mapDetails(meta.data, body.type, extra.status === 200 ? extra.data : null), extras } };
}
async function handleTmdbRequest(body, fetchFn, token, opts = {}) {
  const state = scopedState(fetchFn, () => ({
    cache: createTtlCache({ maxEntries: 300 }),
    limiter: createRateLimiter({ limit: 180, windowMs: 60_000 }),
  }));
  const cache = opts.cache === false ? null : (opts.cache ?? state.cache);
  const limiter = opts.rateLimiter === false ? null : (opts.rateLimiter ?? state.limiter);
  const gate = rateLimitGate(limiter, opts.clientIp);
  if (gate) return gate;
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
    if (hit) return hit;
  }
  const remember = (result) => {
    if (cache && cacheKey) {
      if (result.status === 200) cache.set(cacheKey, result, ttlMs);
      else if (result.status === 429) cache.set(cacheKey, result, 60_000);
    }
    return result;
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