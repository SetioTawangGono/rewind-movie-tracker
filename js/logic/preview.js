/**
 * Keputusan klik poster di semua permukaan:
 * - judul sudah di arsip  -> halaman detail arsip (rating/catatan ada di sana)
 * - judul TMDB belum arsip -> pratinjau detail (tanpa rating/catatan)
 * - judul manual tanpa TMDB dan bukan milik arsip -> tidak ada aksi
 */

/** Kunci kepemilikan TMDB: film dan series bisa berbagi tmdb_id yang sama. */
export function ownedKey(type, tmdbId) {
  return `${type}:${tmdbId}`;
}

/**
 * Peta type:tmdb_id -> id arsip, untuk tahu poster mana yang sudah dimiliki.
 * @param {Array<{id?: string, tmdb_id?: number|null, type?: string}>} titles
 * @returns {Map<string, string>}
 */
export function ownedByTmdb(titles) {
  const map = new Map();
  for (const t of titles ?? []) {
    if (Number.isInteger(t?.tmdb_id) && t.id && (t.type === 'film' || t.type === 'series')) {
      map.set(ownedKey(t.type, t.tmdb_id), t.id);
    }
  }
  return map;
}

/**
 * @param {{id?: string, tmdb_id?: number|null, type?: string, kind?: string}} item
 * @param {Map<string, string>} [owned] peta dari ownedByTmdb
 * @returns {{kind: 'archive', id: string} | {kind: 'preview', tmdb_id: number, type: string} | {kind: 'none'}}
 */
export function previewAction(item, owned) {
  if (!item) return { kind: 'none' };
  // Baris arsip sendiri (koleksi, dashboard, hasil Ctrl+K "Di arsipmu").
  if (item.kind === 'own' && item.id) return { kind: 'archive', id: item.id };
  if (Number.isInteger(item.tmdb_id) && item.tmdb_id > 0) {
    const archiveId = owned?.get(ownedKey(item.type, item.tmdb_id));
    if (archiveId) return { kind: 'archive', id: archiveId };
    if (item.type === 'film' || item.type === 'series') {
      return { kind: 'preview', tmdb_id: item.tmdb_id, type: item.type };
    }
    return { kind: 'none' };
  }
  // Judul manual: hanya bisa dibuka bila memang baris arsip (punya id + status).
  if (item.id && item.status) return { kind: 'archive', id: item.id };
  return { kind: 'none' };
}

/** Status awal yang boleh dipilih saat mengarsipkan dari pratinjau. */
export const PREVIEW_STATUS_OPTIONS = [
  ['mau_ditonton', 'Mau ditonton'],
  ['sedang_ditonton', 'Sedang ditonton'],
  ['selesai', 'Selesai'],
];

export function isPreviewStatus(value) {
  return PREVIEW_STATUS_OPTIONS.some(([v]) => v === value);
}
