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
const KINDS = ['subscription', 'rent', 'buy', 'free'];
const RAPID_BASE = 'https://streaming-availability.p.rapidapi.com';
const RAPID_HOST = 'streaming-availability.p.rapidapi.com';
const MOTN_BASE = 'https://api.movieofthenight.com/v4';
function optionsFor(raw, cc) {
  const opts = raw?.streamingOptions;
  if (!opts || typeof cc !== 'string') return undefined;
  const upper = Array.isArray(opts[cc]) ? opts[cc] : [];
  const lower = Array.isArray(opts[cc.toLowerCase()]) ? opts[cc.toLowerCase()] : [];
  return upper.length ? upper : lower;
}
function mapAvailability(raw, country) {
  const cc = typeof country === 'string' ? country.trim().toUpperCase() : country;
  const options = optionsFor(raw, cc);
  const seen = new Set();
  const platforms = [];
  for (const opt of Array.isArray(options) ? options : []) {
    const name = typeof opt?.service?.name === 'string' ? opt.service.name.trim() : '';
    const kind = typeof opt?.type === 'string' ? opt.type.trim().toLowerCase() : opt?.type;
    if (!name || !KINDS.includes(kind)) continue;
    const key = `${name.toLowerCase()}\u0000${kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const link = httpsUrlOrNull(opt.link);
    platforms.push({ name, kind, link });
  }
  return { country: cc, platforms };
}
async function handleAvailabilityRequest(body, fetchFn, key, opts = {}) {
  const tmdbId = body?.tmdb_id;
  const type = body?.type;
  const country = body?.country;
  if (
    !Number.isInteger(tmdbId) ||
    tmdbId <= 0 ||
    (type !== 'film' && type !== 'series') ||
    typeof country !== 'string' ||
    !/^[A-Za-z]{2}$/.test(country.trim())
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
  const cc = country.trim().toUpperCase();
  const cacheKey = `avail:${type}:${tmdbId}:${cc}`;
  if (cache) {
    const hit = cache.get(cacheKey);
    if (hit) return hit;
  }
  const remember = (result) => {
    if (cache) {
      if (result.status === 200) {
        const hasPlatforms = result.json.availability?.platforms?.length > 0;
        cache.set(cacheKey, result, hasPlatforms ? 6 * 60 * 60_000 : 30 * 60_000);
      } else if (result.status === 429) {
        cache.set(cacheKey, result, 60_000);
      }
    }
    return result;
  };
  const path = type === 'film' ? 'movie' : 'tv';
  const motn = typeof key === 'string' && key.startsWith('motn-key-');
  const url = motn
    ? `${MOTN_BASE}/shows/${path}/${tmdbId}?country=${encodeURIComponent(cc.toLowerCase())}`
    : `${RAPID_BASE}/shows/${path}/${tmdbId}?country=${encodeURIComponent(cc)}`;
  const headers = motn
    ? { 'X-API-Key': key }
    : { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': RAPID_HOST };
  let res;
  try {
    res = await fetchWithTimeout(fetchFn, url, { headers }, opts.timeoutMs);
  } catch {
    return { status: 502, json: { error: 'upstream' } };
  }
  if (!res) return { status: 502, json: { error: 'upstream' } };
  if (res.status === 429) return remember({ status: 429, json: { error: 'rate_limited', retry_after_seconds: 60 } });
  if (res.status >= 400) return { status: 502, json: { error: 'upstream' } };
  try {
    const data = await res.json();
    return remember({ status: 200, json: { availability: { ...mapAvailability(data, cc), updated_at: new Date().toISOString() } } });
  } catch {
    return { status: 502, json: { error: 'upstream' } };
  }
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
  const { status, json } = await handleAvailabilityRequest(
    body,
    fetch,
    Deno.env.get('RAPIDAPI_KEY') ?? '',
    { clientIp: clientIpFromHeaders(req.headers) },
  );
  const headers = { ...corsHeaders };
  if (json?.retry_after_seconds) headers['Retry-After'] = String(json.retry_after_seconds);
  return new Response(JSON.stringify(json), { status, headers });
});