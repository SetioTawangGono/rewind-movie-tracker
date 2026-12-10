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
export function yearFrom(date) {
  if (!date) return null;
  const s = String(date);
  if (!/^\d{4}/.test(s)) return null;
  return parseInt(s.slice(0, 4), 10);
}

function posterUrl(path) {
  return path ? POSTER_BASE + path : null;
}

function backdropUrl(path) {
  return path ? BACKDROP_BASE + path : null;
}

/**
 * @param {any} raw
 * @param {TitleType} [fallbackType] dipakai bila hasil tidak membawa
 *   media_type (endpoint recommendations TMDB tidak selalu menyertakannya)
 * @returns {SearchResult[]}
 */
export function mapSearchResults(raw, fallbackType) {
  return (raw.results ?? [])
    .filter(
      (item) =>
        item.media_type === 'movie' ||
        item.media_type === 'tv' ||
        (!item.media_type && (fallbackType === 'film' || fallbackType === 'series')),
    )
    .map((item) => ({
      tmdb_id: item.id,
      type: item.media_type ? (item.media_type === 'movie' ? 'film' : 'series') : fallbackType,
      title: item.title ?? item.name ?? '',
      year: yearFrom(item.release_date || item.first_air_date),
      poster_url: posterUrl(item.poster_path),
      overview: item.overview ?? null,
      rating: typeof item.vote_average === 'number' && item.vote_average > 0 ? item.vote_average : null,
    }));
}

/**
 * @param {any} raw
 * @param {TitleType} type
 * @returns {Metadata}
 */
export function mapDetails(raw, type) {
  const isSeries = type === 'series';
  return {
    tmdb_id: raw.id,
    type,
    title: raw.title ?? raw.name ?? '',
    year: yearFrom(raw.release_date || raw.first_air_date),
    poster_url: posterUrl(raw.poster_path),
    overview: raw.overview ?? null,
    genres: (raw.genres ?? []).map((genre) => genre.name),
    total_seasons: isSeries ? raw.number_of_seasons ?? null : null,
    total_episodes: isSeries ? raw.number_of_episodes ?? null : null,
    backdrop_url: backdropUrl(raw.backdrop_path),
  };
}

/**
 * Ekstra halaman detail dari append_to_response=credits,videos.
 * Terpisah dari Metadata supaya insert koleksi tidak membawa kolom asing.
 * @param {any} raw
 * @param {TitleType} type
 * @returns {{cast: {name: string, character: string|null, profile_url: string|null}[],
 *            director: string|null, trailer_key: string|null,
 *            runtime_minutes: number|null}}
 */
export function mapExtras(raw, type) {
  const cast = (raw.credits?.cast ?? []).slice(0, 10).map((person) => ({
    name: person.name ?? '',
    character: person.character || null,
    profile_url: person.profile_path ? PROFILE_BASE + person.profile_path : null,
  })).filter((person) => person.name);

  const crew = raw.credits?.crew ?? [];
  const director =
    crew.find((person) => person.job === 'Director')?.name ??
    (type === 'series' ? raw.created_by?.[0]?.name ?? null : null);

  const videos = (raw.videos?.results ?? []).filter(
    (v) => v.site === 'YouTube' && typeof v.key === 'string' && /^[\w-]{6,20}$/.test(v.key),
  );
  const trailer =
    videos.find((v) => v.type === 'Trailer' && v.official) ??
    videos.find((v) => v.type === 'Trailer') ??
    videos.find((v) => v.type === 'Teaser' && v.official) ??
    null;

  const runtime = type === 'film' ? raw.runtime : raw.episode_run_time?.[0];
  return {
    cast,
    director: director || null,
    trailer_key: trailer?.key ?? null,
    runtime_minutes: Number.isFinite(runtime) && runtime > 0 ? runtime : null,
  };
}

function badRequest() {
  return { status: 400, json: { error: 'bad_request' } };
}

/**
 * @param {any} body
 * @param {typeof fetch} fetchFn
 * @param {string|undefined} token
 * @returns {Promise<{status: number, json: object}>}
 */
export async function handleTmdbRequest(body, fetchFn, token) {
  let url;

  if (body?.mode === 'search') {
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!query) return badRequest();
    url = `${API_BASE}/search/multi?query=${encodeURIComponent(query)}&language=id-ID`;
  } else if (body?.mode === 'details') {
    const tmdbId = Number(body.tmdb_id);
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) return badRequest();
    if (body.type !== 'film' && body.type !== 'series') return badRequest();
    const kind = body.type === 'film' ? 'movie' : 'tv';
    url = `${API_BASE}/${kind}/${tmdbId}?language=id-ID&append_to_response=credits,videos`;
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

  let res;
  try {
    res = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    return { status: 502, json: { error: 'upstream' } };
  }
  if (res.status === 429) return { status: 429, json: { error: 'rate_limited' } };
  if (res.status >= 400) return { status: 502, json: { error: 'upstream' } };

  let data;
  try {
    data = await res.json();
  } catch {
    return { status: 502, json: { error: 'upstream' } };
  }
  if (body.mode === 'search') {
    return { status: 200, json: { results: mapSearchResults(data) } };
  }
  if (body.mode === 'now_playing') {
    return { status: 200, json: { results: mapSearchResults(data, 'film').slice(0, 10) } };
  }
  if (body.mode === 'trending') {
    return { status: 200, json: { results: mapSearchResults(data).slice(0, 12) } };
  }
  if (body.mode === 'recommendations') {
    return { status: 200, json: { results: mapSearchResults(data, body.type).slice(0, 12) } };
  }
  return { status: 200, json: { metadata: mapDetails(data, body.type), extras: mapExtras(data, body.type) } };
}
