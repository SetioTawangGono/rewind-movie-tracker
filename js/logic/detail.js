/**
 * Logic murni halaman detail: bintang setengah.
 * Database tetap skala 1..10 (integer), bintang 5 dengan setengah
 * berarti nilai ganjil = setengah bintang.
 */

/**
 * Nilai rating (1..10) dari klik pada bintang ke-`star` (1..5).
 * Klik separuh kiri = setengah bintang, separuh kanan = penuh.
 * @param {number} star 1..5
 * @param {number} fraction posisi klik 0..1 di dalam bintang
 * @returns {number|null} 1..10 atau null bila masukan tidak valid
 */
export function starClickValue(star, fraction) {
  if (!Number.isInteger(star) || star < 1 || star > 5) return null;
  if (!Number.isFinite(fraction)) return null;
  const f = Math.min(1, Math.max(0, fraction));
  return (star - 1) * 2 + (f < 0.5 ? 1 : 2);
}

/**
 * Pecah rating skala 10 jadi bintang penuh + setengah untuk tampilan.
 * @param {number|null|undefined} rating
 * @returns {{full: number, half: boolean}}
 */
export function ratingToStars(rating) {
  if (rating == null || !Number.isFinite(rating)) return { full: 0, half: false };
  const clamped = Math.min(10, Math.max(0, Math.round(rating)));
  return { full: Math.floor(clamped / 2), half: clamped % 2 === 1 };
}

/**
 * Keadaan satu bintang (1..5) untuk rating tertentu.
 * @param {number|null|undefined} rating
 * @param {number} star 1..5
 * @returns {'full'|'half'|'empty'}
 */
export function starState(rating, star) {
  const { full, half } = ratingToStars(rating);
  if (star <= full) return 'full';
  if (half && star === full + 1) return 'half';
  return 'empty';
}

/**
 * Label rating satu bahasa skala dengan hero: "9 dari 10", atau null.
 * Setengah bintang = 1 poin, jadi nilai database tampil apa adanya.
 * @param {number|null|undefined} rating
 * @returns {string|null}
 */
export function ratingStarLabel(rating) {
  if (rating == null || !Number.isFinite(rating)) return null;
  const value = Math.min(10, Math.max(0, Math.round(rating)));
  return `${value} dari 10`;
}
