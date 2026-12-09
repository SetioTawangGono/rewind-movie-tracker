import { posterSrc } from '../logic/poster.js';
import { escapeHtml } from '../logic/escape.js';
import { formatProgress } from '../logic/progress.js';
import { genreLabel } from '../logic/genres.js';

const STATUS_LABEL = {
  mau_ditonton: 'Mau ditonton',
  sedang_ditonton: 'Sedang ditonton',
  selesai: 'Selesai',
  dihentikan: 'Dihentikan',
};

function card(t, index) {
  const name = escapeHtml(t.title);
  const progress = formatProgress(t);
  const year = t.year == null ? '-' : t.year;
  const rating = t.rating == null ? '<span>-</span>' : `<span>★ ${t.rating}</span>`;
  const status = STATUS_LABEL[t.status] ?? t.status;
  const genre = (t.genres ?? []).map(genreLabel).join(', ');
  const no = index == null ? '' : String(index + 1).padStart(3, '0');

  return `<a class="poster-card" href="detail.html?id=${escapeHtml(t.id)}">
    <img class="poster-card__img" src="${escapeHtml(posterSrc(t))}" alt="${name}" loading="lazy">
    <div class="poster-card__body">
      <div class="poster-card__label mono">
        ${no ? `<span class="poster-card__no">${no}</span>` : ''}
        <span class="poster-card__title">${name}</span>
        <span>${year}</span>
        ${genre ? `<span>${escapeHtml(genre)}</span>` : ''}
        <span class="poster-card__status"><span class="status-dot" aria-hidden="true"></span>${escapeHtml(status)}</span>
      </div>
      <div class="poster-card__meta">${rating}${progress ? `<span>${escapeHtml(progress)}</span>` : ''}</div>
    </div>
  </a>`;
}

/**
 * @param {import('../types.js').Title[]} ts
 * @returns {string}
 */
export function gridHtml(ts) {
  if (!ts.length) {
    return '<div class="empty"><p>Belum ada judul</p><a class="btn" href="tambah.html">Tambah judul pertamamu</a></div>';
  }
  return `<div class="poster-grid">${ts.map((t, i) => card(t, i)).join('')}</div>`;
}
