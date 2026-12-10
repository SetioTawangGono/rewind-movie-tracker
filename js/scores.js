import { isScoresStale, hasAnyScore } from './logic/scores.js';

/**
 * Kembalikan cache skor bila masih segar (7 hari); bila usang panggil fungsi
 * `get-scores` lalu simpan hasilnya lewat `save` (bila diberikan).
 * Panel ini pengayaan: kegagalan apa pun mengembalikan cache lama atau null,
 * tidak pernah menggagalkan halaman detail.
 * @param {import('./types.js').Title} t
 * @param {(name: string, body: object) => Promise<{data?: any, error?: any}>} invoke
 * @param {Date} [now]
 * @param {((id: string, patch: object) => Promise<any>)|undefined} [save]
 * @returns {Promise<import('./types.js').Scores|null>}
 */
export async function ensureScores(t, invoke, now = new Date(), save) {
  if (!isScoresStale(t, now)) return t.scores;

  let scores;
  try {
    const { data, error } = await invoke('get-scores', {
      title: t.title,
      year: t.year ?? null,
      type: t.type,
      tmdb_id: t.tmdb_id ?? null,
    });
    if (error || !data?.scores) return t.scores ?? null;
    scores = data.scores;
  } catch {
    return t.scores ?? null;
  }

  // Semua sumber kosong (mis. secret MDBLIST_KEY/ZAPI_KEY belum dipasang): jangan cache,
  // supaya panel langsung hidup begitu secret terpasang, tanpa menunggu 7 hari.
  if (!hasAnyScore(scores)) return t.scores ?? null;

  if (save) {
    try {
      await save(t.id, {
        scores,
        scores_updated_at: now.toISOString(),
      });
    } catch {
      // Kolom scores belum ada di DB live (migration 0002 belum jalan) atau
      // simpan gagal: hasil tetap ditampilkan, jangan crash.
    }
  }

  return scores;
}
