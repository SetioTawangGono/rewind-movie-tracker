// get-availability, versi satu file untuk deploy lewat Supabase Dashboard.
// Sumber asli di repo: supabase/functions/get-availability/index.ts + _shared/resilience.js + _shared/availability.js
// Secret: RAPIDAPI_KEY. Timeout upstream 8 detik, cache TTL in-memory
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

const KINDS = ['subscription', 'rent', 'buy', 'free'];
const RAPID_BASE = 'https://streaming-availability.p.rapidapi.com';
const RAPID_HOST = 'streaming-availability.p.rapidapi.com';
const MOTN_BASE = 'https://api.movieofthenight.com/v4';

function optionsFor(raw, cc) {
  const opts = raw?.streamingOptions;
  if (!opts || typeof cc !== 'string') return undefined;
  const upper = Array.isArray(opts[cc]) ? opts[cc] : [];
  const lower = Array.isArray(opts[cc.toLowerCase()]) ? opts[cc.toLowerCase()] : [];
  // Array kosong di satu kunci tidak boleh menutupi data di kunci lain.
  return upper.length ? upper : lower;
}

/**
 * @param {any} raw
 * @param {string} country
 * @returns {import('../../../js/types.js').Availability}
 */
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

/**
 * @param {{tmdb_id?: number, type?: string, country?: string}} body
 * @param {typeof fetch} fetchFn
 * @param {string} key
 * @returns {Promise<{status: number, json: object}>}
 */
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

  const cc = country.trim().toUpperCase();
  const cacheKey = `avail:${type}:${tmdbId}:${cc}`;
  if (cache) {
    const hit = cache.get(cacheKey);
    if (hit) return hit; // cache hit tidak memakan kuota rate limit
  }
  const gate = rateLimitGate(limiter, opts.clientIp);
  if (gate) return gate;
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
  // Kunci dari platform Movie of the Night (motn-key-...) memakai API v4 sendiri;
  // kunci RapidAPI memakai host p.rapidapi.com.
  const motn = typeof key === 'string' && key.startsWith('motn-key-');
  const url = motn
    ? `${MOTN_BASE}/shows/${path}/${tmdbId}?country=${encodeURIComponent(cc.toLowerCase())}`
    : `${RAPID_BASE}/shows/${path}/${tmdbId}?country=${encodeURIComponent(cc)}`;
  const headers = motn
    ? { 'X-API-Key': key }
    : { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': RAPID_HOST };

  let res;
  try {
    res = await fetchJsonWithTimeout(fetchFn, url, { headers }, opts.timeoutMs);
  } catch {
    return { status: 502, json: { error: 'upstream' } };
  }

  if (!res || res.status === 0) return { status: 502, json: { error: 'upstream' } };
  if (res.status === 429) return remember({ status: 429, json: { error: 'rate_limited', retry_after_seconds: 60 } });
  if (res.status >= 400 || res.jsonError) return { status: 502, json: { error: 'upstream' } };
  return remember({ status: 200, json: { availability: { ...mapAvailability(res.data, cc), updated_at: new Date().toISOString() } } });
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
