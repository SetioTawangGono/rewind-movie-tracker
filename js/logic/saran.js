/**
 * Logika murni saran film di halaman Tambah dan ringkasan Pengaturan.
 */

/**
 * Pilih judul koleksi yang jadi sumber rekomendasi TMDB.
 * Utamakan yang sudah selesai dengan rating tertinggi (seri: yang paling
 * baru ditambahkan), lalu sedang ditonton terbaru, lalu mau ditonton terbaru.
 * Hanya judul ber-tmdb_id yang bisa jadi sumber.
 * @param {import('../types.js').Title[]} titles urutan apa pun
 * @returns {import('../types.js').Title|null}
 */
export function pickRecommendationSource(titles) {
  const usable = (titles ?? []).filter(
    (t) => Number.isInteger(t?.tmdb_id) && t.tmdb_id > 0 && (t.type === 'film' || t.type === 'series'),
  );
  if (!usable.length) return null;

  const byNewest = (a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));

  const finished = usable
    .filter((t) => t.status === 'selesai')
    .sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || byNewest(a, b));
  if (finished.length) return finished[0];

  const watching = usable.filter((t) => t.status === 'sedang_ditonton').sort(byNewest);
  if (watching.length) return watching[0];

  const planned = usable.filter((t) => t.status === 'mau_ditonton').sort(byNewest);
  if (planned.length) return planned[0];

  return usable.sort(byNewest)[0];
}

/**
 * Judul baris rekomendasi mengikuti status sumbernya, jujur apa adanya.
 * @param {import('../types.js').Title} source
 * @returns {string}
 */
export function recommendationHeading(source) {
  if (source.status === 'selesai') return `Karena kamu menamatkan ${source.title}`;
  if (source.status === 'sedang_ditonton') return `Karena kamu sedang menonton ${source.title}`;
  return `Karena kamu mau menonton ${source.title}`;
}

/**
 * Rata-rata rating format Indonesia: satu desimal, koma.
 * @param {number|null|undefined} average
 * @returns {string|null} null bila belum ada rating
 */
export function formatAverageRating(average) {
  if (typeof average !== 'number' || !Number.isFinite(average)) return null;
  return average.toFixed(1).replace('.', ',');
}
