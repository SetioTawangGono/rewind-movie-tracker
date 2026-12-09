// Nama genre datang dari TMDB (language=id-ID). Sebagian terjemahan TMDB
// kurang tepat; petakan ke istilah Indonesia yang benar khusus tampilan.
// Nilai mentah di data tidak diubah agar filter tetap konsisten.
const GENRE_LABELS = {
  'Cerita Fiksi': 'Fiksi Ilmiah',
};

/**
 * @param {string} name nama genre mentah dari TMDB
 * @returns {string} label genre untuk ditampilkan
 */
export function genreLabel(name) {
  return GENRE_LABELS[name] ?? name;
}
