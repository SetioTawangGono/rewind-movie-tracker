/**
 * Kolom tabel `titles` yang boleh dikirim klien saat insert
 * (supabase/migrations/0001_init.sql). Kolom server-managed
 * (id, user_id, created_at, availability*, scores*) sengaja tidak
 * masuk: diisi default/trigger/Edge Function, bukan klien.
 *
 * Metadata TMDB membawa field asing seperti backdrop_url dan rating
 * pencarian yang TIDAK punya kolom di titles. Mengirimnya apa adanya
 * membuat PostgREST menolak insert (unknown column) dan tombol
 * + Arsipkan gagal dengan "Gagal mengarsipkan judul."
 */
export const TITLE_INSERT_COLUMNS = [
  'type',
  'title',
  'year',
  'poster_url',
  'overview',
  'genres',
  'tmdb_id',
  'status',
  'rating',
  'notes',
  'finished_on',
  'current_season',
  'current_episode',
  'total_seasons',
  'total_episodes',
];

/**
 * Saring payload insert judul ke whitelist kolom titles.
 * Field asing apa pun (backdrop_url, extras, rating pencarian, dll)
 * dibuang; kunci yang tidak ada / undefined tidak dikirim supaya
 * default database tetap berlaku.
 *
 * @param {Record<string, unknown>|null|undefined} m
 * @returns {Record<string, unknown>}
 */
export function sanitizeTitlePayload(m) {
  const out = {};
  if (!m || typeof m !== 'object') return out;
  for (const col of TITLE_INSERT_COLUMNS) {
    if (m[col] !== undefined) out[col] = m[col];
  }
  return out;
}
