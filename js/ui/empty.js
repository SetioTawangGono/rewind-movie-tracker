import { escapeHtml } from '../logic/escape.js';

/**
 * Empty state berposter: poster aset lokal redup melayang, kalimat
 * personal, CTA. Poster dimuat lazy dari js/poster-assets.js supaya
 * halaman aplikasi tidak memikul 360 KB sebelum benar-benar kosong.
 * @param {{title: string, text?: string, ctaHref?: string, ctaLabel?: string,
 *   poster?: string}} opts
 * @returns {string}
 */
export function emptyStateHtml({ title, text = '', ctaHref = '', ctaLabel = '', poster = 'parasite' }) {
  return `<div class="empty empty--poster">
    <span class="empty__posters" aria-hidden="true">
      <img class="empty__poster empty__poster--a" data-empty-poster="past-lives" alt="">
      <img class="empty__poster empty__poster--b" data-empty-poster="${escapeHtml(poster)}" alt="">
      <img class="empty__poster empty__poster--c" data-empty-poster="dune-part-two" alt="">
    </span>
    <p>${escapeHtml(title)}</p>
    ${text ? `<span class="empty__text">${escapeHtml(text)}</span>` : ''}
    ${ctaHref && ctaLabel ? `<a class="btn" href="${escapeHtml(ctaHref)}">${escapeHtml(ctaLabel)}</a>` : ''}
  </div>`;
}

/**
 * Isi src poster empty state di dalam root (lazy import aset).
 * @param {ParentNode} root
 */
export function mountEmptyPosters(root) {
  const imgs = root.querySelectorAll?.('[data-empty-poster]');
  if (!imgs?.length) return;
  import('../poster-assets.js')
    .then(({ POSTERS }) => {
      imgs.forEach((img) => {
        const src = POSTERS[img.dataset.emptyPoster];
        if (src) img.src = src;
      });
    })
    .catch(() => {});
}
