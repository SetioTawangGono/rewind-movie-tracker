/**
 * @typedef {import('./types.js').TitleType} TitleType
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
 *   overview_lang?: 'id'|'en'|null,
 * }} Metadata
 */

const MESSAGES = {
  duplicate: 'Sudah ada di koleksimu',
  rate_limited: 'Kuota pencarian habis untuk sekarang. Kamu tetap bisa mengisi manual.',
  upstream: 'Pencarian sedang bermasalah. Kamu tetap bisa mengisi manual.',
  unknown: 'Terjadi kesalahan. Coba lagi.',
};

/**
 * Panggil search-titles mode daftar (search/trending/recommendations).
 * Galat apa pun, termasuk mode yang belum ter-deploy di function live,
 * jadi kode error, bukan lemparan, supaya pemanggil bisa sembunyi diam-diam.
 * @param {(name: string, body: object) => Promise<{data?: any, error?: any}>} invoke
 * @param {object} body
 * @returns {Promise<{results: SearchResult[], error: null|'rate_limited'|'upstream'|'unauthorized'}>}
 */
async function runList(invoke, body) {
  let data;
  let error;
  try {
    ({ data, error } = await invoke('search-titles', body));
  } catch {
    return { results: [], error: 'upstream' };
  }
  if (error) {
    const status = error.context?.status;
    if (status === 401) return { results: [], error: 'unauthorized' };
    return { results: [], error: status === 429 ? 'rate_limited' : 'upstream' };
  }
  return { results: Array.isArray(data?.results) ? data.results : [], error: null };
}

/**
 * @param {(name: string, body: object) => Promise<{data?: any, error?: any}>} invoke
 * @param {string} query
 * @returns {Promise<{results: SearchResult[], error: null|'rate_limited'|'upstream'|'unauthorized'}>}
 */
export async function runSearch(invoke, query) {
  const q = typeof query === 'string' ? query.trim() : '';
  if (!q) return { results: [], error: null };
  return runList(invoke, { mode: 'search', query: q });
}

/**
 * Saran "Sedang ramai minggu ini" dari trending TMDB.
 * @param {(name: string, body: object) => Promise<{data?: any, error?: any}>} invoke
 * @returns {Promise<{results: SearchResult[], error: null|'rate_limited'|'upstream'|'unauthorized'}>}
 */
export async function runNowPlaying(invoke) {
  return runList(invoke, { mode: 'now_playing' });
}

export async function runTrending(invoke) {
  return runList(invoke, { mode: 'trending' });
}

/**
 * Rekomendasi TMDB berdasarkan satu judul koleksi.
 * @param {(name: string, body: object) => Promise<{data?: any, error?: any}>} invoke
 * @param {number} tmdb_id
 * @param {TitleType} type
 * @returns {Promise<{results: SearchResult[], error: null|'rate_limited'|'upstream'|'unauthorized'}>}
 */
export async function runRecommendations(invoke, tmdb_id, type) {
  if (!Number.isInteger(tmdb_id) || tmdb_id <= 0 || (type !== 'film' && type !== 'series')) {
    return { results: [], error: null };
  }
  return runList(invoke, { mode: 'recommendations', tmdb_id, type });
}

/**
 * @param {(name: string, body: object) => Promise<{data?: any, error?: any}>} invoke
 * @param {number} tmdb_id
 * @param {TitleType} type
 * @returns {Promise<Metadata|null>}
 */
export async function fetchMetadata(invoke, tmdb_id, type) {
  try {
    const { data, error } = await invoke('search-titles', { mode: 'details', tmdb_id, type });
    if (error) return null;
    return data?.metadata ?? null;
  } catch {
    return null;
  }
}

/**
 * Details + ekstra halaman detail (cast, sutradara, trailer YouTube resmi,
 * durasi). Function live versi lama tidak mengembalikan extras:
 * hasilnya null dan bagian cast/trailer sembunyi diam-diam.
 * @param {(name: string, body: object) => Promise<{data?: any, error?: any}>} invoke
 * @param {number} tmdb_id
 * @param {TitleType} type
 * @returns {Promise<{metadata: Metadata|null, extras: object|null}>}
 */
export async function fetchDetails(invoke, tmdb_id, type) {
  try {
    const { data, error } = await invoke('search-titles', { mode: 'details', tmdb_id, type });
    if (error) return { metadata: null, extras: null };
    return { metadata: data?.metadata ?? null, extras: data?.extras ?? null };
  } catch {
    return { metadata: null, extras: null };
  }
}

/**
 * @param {'duplicate'|'rate_limited'|'upstream'|'unknown'} code
 * @returns {string}
 */
export function errorMessage(code) {
  return MESSAGES[code] ?? MESSAGES.unknown;
}
