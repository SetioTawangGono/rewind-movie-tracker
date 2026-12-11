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
const ZAPI_BASE = 'https://api.zapi.ink';
const MDBLIST_BASE = 'https://api.mdblist.com';
const EMPTY_SCORES = {
  imdb: null,
  rottenTomatoes: null,
  metacritic: null,
  letterboxd: null,
};
function normalizeTitle(title) {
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
function slugify(title, separator = '-') {
  return normalizeTitle(title).replace(/ /g, separator);
}
function isTitleMatch(resultTitle, resultYear, title, year) {
  const expected = normalizeTitle(title);
  if (!expected || normalizeTitle(resultTitle) !== expected) return false;
  if (year == null) return true;
  const actual = typeof resultYear === 'string' ? Number(resultYear) : resultYear;
  return Number.isInteger(actual) && actual === year;
}
function num(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    let cleaned = value.replace(/[%\s]/g, '');
    if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) cleaned = cleaned.replace(/,/g, '');
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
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
async function fetchZapi(fetchFn, apiKey, path, ctx = {}) {
  let res;
  try {
    res = await fetchWithTimeout(fetchFn, `${ZAPI_BASE}${path}`, { headers: { 'x-api-key': apiKey } }, ctx.timeoutMs);
  } catch {
    return null;
  }
  if (!res) return null;
  if (res.status === 429) { ctx.rateLimited = true; return null; }
  if (res.status >= 400) return null;
  try {
    const json = await res.json();
    return json?.data ?? json ?? null;
  } catch {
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
  const slugs = year != null ? [`${base}-${year}`, base] : [base];
  for (const slug of slugs) {
    const data = await fetchZapi(
      fetchFn,
      apiKey,
      `/v1/movie:letterboxd/film/${encodeURIComponent(slug)}`,
      ctx,
    );
    if (!data || !isTitleMatch(data.title, data.year, title, year)) continue;
    const rating = num(data.rating);
    if (rating == null || rating <= 0) continue;
    return { rating, ratingCount: num(data.ratingCount), url: url(data.url) };
  }
  return null;
}
function positive(value) {
  const n = num(value);
  return n != null && n > 0 ? n : null;
}
function ratingValue(entry, scoreDivisor, allowZero = false) {
  const value = allowZero ? scoreOrNull(entry?.value, entry?.votes) : positive(entry?.value);
  if (value != null) return value;
  const score = allowZero ? scoreOrNull(entry?.score, entry?.votes) : positive(entry?.score);
  return score == null ? null : score / scoreDivisor;
}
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
    return null;
  }
  if (!res) return null;
  if (res.status === 429) { ctx.rateLimited = true; return null; }
  if (res.status >= 400) return null;
  let data;
  try {
    data = await res.json();
  } catch {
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
async function handleScoresRequest(body, fetchFn, keys, opts = {}) {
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
  const gate = rateLimitGate(limiter, opts.clientIp);
  if (gate) return gate;
  const cacheKey = `scores:${type}:${tmdbId ?? ''}:${title.toLowerCase()}:${year ?? ''}`;
  if (cache) {
    const hit = cache.get(cacheKey);
    if (hit) return hit;
  }
  const ctx = { timeoutMs: opts.timeoutMs, rateLimited: false };
  const mdblistKey = typeof keys === 'object' && keys ? keys.mdblistKey ?? '' : '';
  const zapiKey = typeof keys === 'string' ? keys : keys?.zapiKey ?? '';
  if (!mdblistKey && !zapiKey) {
    return { status: 200, json: { scores: { ...EMPTY_SCORES } } };
  }
  let scores = { ...EMPTY_SCORES };
  if (mdblistKey && tmdbId != null) {
    scores = (await fetchMdblist(fetchFn, mdblistKey, tmdbId, title, year, type, ctx)) ??
      { ...EMPTY_SCORES };
  }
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
  if (cache) cache.set(cacheKey, result, hasAny ? 6 * 60 * 60_000 : 5 * 60_000);
  return result;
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
  const { status, json } = await handleScoresRequest(body, fetch, {
    mdblistKey: Deno.env.get('MDBLIST_KEY') ?? '',
    zapiKey: Deno.env.get('ZAPI_KEY') ?? '',
  }, { clientIp: clientIpFromHeaders(req.headers) });
  const headers = { ...corsHeaders };
  if (json?.retry_after_seconds) headers['Retry-After'] = String(json.retry_after_seconds);
  return new Response(JSON.stringify(json), { status, headers });
});