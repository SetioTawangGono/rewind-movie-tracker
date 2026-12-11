/**
 * Semua filter aktif digabung dengan AND; hasil terbaru dulu.
 * @param {import('../types.js').Title[]} ts
 * @param {import('../types.js').Filters} [f]
 * @returns {import('../types.js').Title[]}
 */
export function filterTitles(ts, f = {}) {
  const query = f.query ? f.query.toLowerCase() : null;

  return ts
    .filter(
      (t) =>
        (!f.type || t.type === f.type) &&
        (!f.status || t.status === f.status) &&
        (!f.genre || (t.genres ?? []).includes(f.genre)) &&
        (f.year == null || t.year === f.year) &&
        (f.minRating == null || (t.rating != null && t.rating >= f.minRating)) &&
        (!query || t.title.toLowerCase().includes(query)),
    )
    .sort((a, b) => {
      const ta = new Date(a.created_at).getTime() || 0;
      const tb = new Date(b.created_at).getTime() || 0;
      return tb - ta;
    });
}

/**
 * Label jumlah hasil panel filter: total saja bila tidak ada yang
 * tersaring, "X dari Y judul" bila filter mempersempit hasil.
 * @param {number} found
 * @param {number} total
 * @returns {string}
 */
export function resultCountLabel(found, total) {
  if (!total) return '0 judul';
  return found === total ? `${total} judul` : `${found} dari ${total} judul`;
}

/**
 * Ada filter aktif selain keadaan bawaan (Semua/kosong)?
 * Dipakai menghidupkan tombol Reset hanya saat memang ada yang direset.
 * @param {import('../types.js').Filters} [f]
 * @returns {boolean}
 */
export function hasActiveFilters(f = {}) {
  return Boolean(
    f.query || f.type || f.status || f.genre || f.year != null || f.minRating != null,
  );
}
