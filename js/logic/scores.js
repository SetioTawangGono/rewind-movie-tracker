const DAY_MS = 24 * 60 * 60 * 1000;
const FRESH_MS = 7 * DAY_MS;
const PARTIAL_FRESH_MS = 2 * 60 * 1000;

/**
 * Skor parsial: ditandai `_partial` saat disimpan (warning rate_limited),
 * atau terdeteksi dari bentuknya untuk data lama di DB: sumber yang
 * seharusnya ada masih kosong (Letterboxd hanya film).
 */
export function isPartialScores(scores, type) {
  if (!hasAnyScore(scores)) return false;
  if (scores._partial) return true;
  if (!scores.imdb || !scores.rottenTomatoes || !scores.metacritic) return true;
  if (type === 'film' && !scores.letterboxd) return true;
  return false;
}

/**
 * Cache skor dianggap usang bila kosong atau lebih tua dari 7 hari.
 * Skor agregator bergerak lambat, jadi tidak perlu sesering ketersediaan.
 * @param {import('../types.js').Title} t
 * @param {Date} now
 * @returns {boolean}
 */
export function isScoresStale(t, now) {
  if (!hasAnyScore(t.scores)) return true;
  if (!t.scores_updated_at) return true;
  const updated = new Date(t.scores_updated_at).getTime();
  if (Number.isNaN(updated)) return true;
  // Parsial hanya segar 2 menit (samakan TTL backend), lengkap 7 hari.
  const fresh = isPartialScores(t.scores, t.type) ? PARTIAL_FRESH_MS : FRESH_MS;
  return now.getTime() - updated > fresh;
}

/**
 * Ada minimal satu sumber skor yang terisi?
 * @param {import('../types.js').Scores|null|undefined} scores
 * @returns {boolean}
 */
export function hasAnyScore(scores) {
  if (!scores || typeof scores !== 'object') return false;
  return Boolean(scores.imdb || scores.rottenTomatoes || scores.metacritic || scores.letterboxd);
}

/**
 * Angka desimal gaya Indonesia: 9.5 jadi "9,5", 87 jadi "87".
 * @param {number} value
 * @param {number} [digits]
 * @returns {string}
 */
export function formatDecimalID(value, digits = 1) {
  const fixed = Number(value).toFixed(digits);
  return fixed.replace(/\.0+$/, '').replace('.', ',');
}

/**
 * Jumlah vote ringkas gaya Indonesia: 2100000 jadi "2,1 jt", 484000 jadi "484 rb".
 * @param {number} value
 * @returns {string}
 */
export function formatVotesID(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n >= 1_000_000) return `${formatDecimalID(n / 1_000_000)} jt`;
  if (n >= 1_000) return `${formatDecimalID(n / 1_000, n >= 100_000 ? 0 : 1)} rb`;
  return String(Math.round(n));
}

/**
 * Runtime menit jadi "49 mnt" atau "2 j 12 mnt".
 * @param {number} minutes
 * @returns {string}
 */
export function formatRuntimeID(minutes) {
  const total = Math.round(Number(minutes));
  if (!Number.isFinite(total) || total <= 0 || total > 720) return ''; // >12 jam = total runtime series, bukan durasi tontonan
  if (total < 60) return `${total} mnt`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours} j ${rest} mnt` : `${hours} j`;
}
