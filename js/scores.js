import { isScoresStale, hasAnyScore, isPartialScores } from './logic/scores.js';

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
// Negative cache per sesi: kuota habis / semua kosong tidak fan-out ulang
// tiap detail atau pratinjau dibuka. Per identitas invoke supaya tes dan
// sesi berbeda tidak saling mencemari.
const negativeByInvoke = new WeakMap();
function negativeCache(invoke) {
  let map = negativeByInvoke.get(invoke);
  if (!map) { map = new Map(); negativeByInvoke.set(invoke, map); }
  return map;
}

export async function ensureScores(t, invoke, now = new Date(), save) {
  if (!isScoresStale(t, now)) return t.scores;
  const negative = negativeCache(invoke);
  const key = `${t.type}:${t.tmdb_id ?? ''}:${t.title}:${t.year ?? ''}`;
  if ((negative.get(key) ?? 0) > now.getTime()) return t.scores ?? null;

  let scores;
  try {
    const { data, error } = await invoke('get-scores', {
      title: t.title,
      year: t.year ?? null,
      type: t.type,
      tmdb_id: t.tmdb_id ?? null,
    });
    if (error || !data?.scores) {
      const limited = error?.context?.status === 429 || data?.error === 'rate_limited';
      if (limited) negative.set(key, now.getTime() + 60_000);
      return t.scores ?? null;
    }
    scores = data.scores;
    if (data.warning === 'rate_limited') {
      negative.set(key, now.getTime() + 60_000);
      // Tandai parsial supaya DB tidak menganggapnya segar 7 hari.
      scores = { ...scores, _partial: true };
    } else if (isPartialScores(scores, t.type)) {
      scores = { ...scores, _partial: true };
    }
  } catch {
    return t.scores ?? null;
  }

  // Semua sumber kosong (mis. secret MDBLIST_KEY/ZAPI_KEY belum dipasang): jangan cache,
  // supaya panel langsung hidup begitu secret terpasang, tanpa menunggu 7 hari.
  if (!hasAnyScore(scores)) {
    negative.set(key, now.getTime() + 5 * 60_000);
    return t.scores ?? null;
  }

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
