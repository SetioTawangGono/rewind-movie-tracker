/** Ekspor arsip ke JSON/CSV dari data koleksi yang sudah dimuat. */

const COLUMNS = [
  ['title', 'Judul'], ['type', 'Tipe'], ['year', 'Tahun'], ['status', 'Status'],
  ['rating', 'Rating /10'], ['current_season', 'Season'], ['current_episode', 'Episode'],
  ['total_seasons', 'Total season'], ['genres', 'Genre'], ['notes', 'Catatan'],
  ['created_at', 'Ditambahkan'],
];

function cell(t, key) {
  const v = t?.[key];
  if (v == null) return '';
  return Array.isArray(v) ? v.join('; ') : String(v);
}

function csvEscape(value) {
  // Netralkan formula injection: sel yang diawali = + - @ (atau tab/CR
  // sebelum tanda itu) diberi awalan apostrof supaya spreadsheet
  // membacanya sebagai teks, bukan rumus.
  const safe = /^[\t\r ]*[=+\-@]/.test(value) || /^[\t\r]/.test(value)
    ? `'${value}`
    : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function titlesToCsv(titles) {
  const rows = [COLUMNS.map(([, label]) => label).join(',')];
  for (const t of titles ?? []) {
    rows.push(COLUMNS.map(([key]) => csvEscape(cell(t, key))).join(','));
  }
  return rows.join('\n');
}

export function titlesToJson(titles, exportedAt = new Date().toISOString()) {
  return JSON.stringify({
    aplikasi: 'Rewind',
    diekspor_pada: exportedAt,
    jumlah_judul: (titles ?? []).length,
    judul: (titles ?? []).map((t) => Object.fromEntries(COLUMNS.map(([key]) => [key, t?.[key] ?? null]))),
  }, null, 2);
}
