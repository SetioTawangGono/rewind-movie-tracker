/**
 * Patch status, mengisi `finished_on` sekali saat berubah menjadi selesai.
 * @param {import('../types.js').Title} t
 * @param {import('../types.js').Status} next
 * @param {string} today tanggal ISO `YYYY-MM-DD`
 * @returns {Partial<import('../types.js').NewTitle>}
 */
export function applyStatusChange(t, next, today) {
  const patch = { status: next };
  if (next === 'selesai' && !t.finished_on) patch.finished_on = today;
  return patch;
}

/** Tanggal lokal pengguna YYYY-MM-DD (WIB dini hari bukan kemarin UTC). */
export function localDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
