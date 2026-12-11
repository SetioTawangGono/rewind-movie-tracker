/**
 * Sinopsis tampilan: overview tersimpan/hasil daftar bisa string kosong
 * (TMDB id-ID belum diterjemahkan), jadi kosong/whitespace dianggap tidak ada.
 * @param {unknown} value
 * @returns {string|null}
 */
export function cleanOverview(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/**
 * Pilih sinopsis yang ditampilkan. Teks tersimpan yang ada selalu menang;
 * bila kosong, pakai overview dari details TMDB (sudah fallback en-US di
 * backend) beserta penanda bahasanya. Tidak menulis apa pun ke database.
 * @param {unknown} stored overview dari baris arsip / hasil daftar
 * @param {{overview?: unknown, overview_lang?: unknown}|null|undefined} fetched metadata details
 * @returns {{text: string|null, lang: 'id'|'en'|null}}
 */
export function overviewForDisplay(stored, fetched) {
  const storedText = cleanOverview(stored);
  if (storedText) return { text: storedText, lang: null };
  const fetchedText = cleanOverview(fetched?.overview);
  if (!fetchedText) return { text: null, lang: null };
  return { text: fetchedText, lang: fetched?.overview_lang === 'en' ? 'en' : 'id' };
}
