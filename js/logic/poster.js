/**
 * URL poster aman: https, data URI gambar, atau aset relatif lokal.
 * http ditolak (mixed content), skema lain ditolak.
 * @param {unknown} value
 * @returns {string|null}
 */
export function safePosterUrl(value) {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (!url) return null;
  if (/^https:\/\//i.test(url)) return url;
  if (/^data:image\/(png|jpe?g|webp|gif|svg\+xml);/i.test(url)) return url;
  if (/^(img\/|\.\/img\/|\/img\/)/.test(url)) return url;
  return null;
}

/**
 * @param {Pick<import('../types.js').Title, 'poster_url'>} t
 * @returns {string}
 */
export function posterSrc({ poster_url }) {
  return safePosterUrl(poster_url) || 'img/no-poster.svg';
}
