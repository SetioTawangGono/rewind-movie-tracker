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
export function mapAvailability(raw, country) {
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

    const rawLink = typeof opt.link === 'string' ? opt.link.trim() : '';
    const link = rawLink && !/^(javascript|data|vbscript):/i.test(rawLink) ? rawLink : null;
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
export async function handleAvailabilityRequest(body, fetchFn, key) {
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

  const cc = country.trim().toUpperCase();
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
    res = await fetchFn(url, { headers });
  } catch {
    return { status: 502, json: { error: 'upstream' } };
  }

  if (!res) return { status: 502, json: { error: 'upstream' } };
  if (res.status === 429) return { status: 429, json: { error: 'rate_limited' } };
  if (res.status >= 400) return { status: 502, json: { error: 'upstream' } };

  try {
    const data = await res.json();
    return { status: 200, json: { availability: mapAvailability(data, cc) } };
  } catch {
    return { status: 502, json: { error: 'upstream' } };
  }
}
