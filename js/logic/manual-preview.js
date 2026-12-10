/**
 * Model pratinjau kliping form manual: murni tampilan, tidak mengubah
 * data yang dikirim ke addTitle.
 */

/** @param {string} raw input genre dipisah koma @returns {string[]} */
export function parseGenres(raw) {
  return String(raw ?? '')
    .split(',')
    .map((g) => g.trim())
    .filter(Boolean);
}

/**
 * @param {{type: string, title: string, year: string, genres: string}} input
 * @returns {{caption: string, title: string, genres: string[]}}
 */
export function manualPreviewModel({ type, title, year, genres }) {
  const typeLabel = type === 'series' ? 'Series' : 'Film';
  const yearNum = Number(year);
  const yearLabel = Number.isInteger(yearNum) && yearNum > 0 ? ` · ${yearNum}` : '';
  return {
    caption: `${typeLabel}${yearLabel}`,
    title: String(title ?? '').trim() || 'Judul arsipmu',
    genres: parseGenres(genres),
  };
}
