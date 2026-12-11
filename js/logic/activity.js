/**
 * Aktivitas terakhir judul dari data yang benar-benar ada.
 * Urutan bukti: updated_at (bila migrasi 0004 sudah jalan), finished_on,
 * lalu created_at. Tanpa updated_at, progres/status yang berubah tidak
 * meninggalkan jejak waktu, jadi created_at adalah pendekatan terbaik
 * yang jujur dari skema sekarang, bukan karangan.
 * @param {object} t
 * @returns {number} epoch ms, 0 bila tidak ada tanggal valid
 */
export function lastActivityAt(t) {
  for (const value of [t?.updated_at, t?.finished_on, t?.created_at]) {
    if (!value) continue;
    const at = new Date(value).getTime();
    if (Number.isFinite(at) && at > 0) return at;
  }
  return 0;
}

/** Judul sedang ditonton, aktivitas terakhir paling atas. */
export function sortByLastActivity(titles) {
  return [...(titles ?? [])].sort((a, b) => lastActivityAt(b) - lastActivityAt(a));
}
