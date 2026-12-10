import { posterSrc } from '../logic/poster.js';
import { escapeHtml } from '../logic/escape.js';
import { formatProgress } from '../logic/progress.js';

const STATUS_LABEL = {
  mau_ditonton: 'Mau ditonton',
  sedang_ditonton: 'Sedang ditonton',
  selesai: 'Selesai',
  dihentikan: 'Dihentikan',
};

const STATUS_CLASS = {
  mau_ditonton: 'chip--plan',
  sedang_ditonton: 'chip--watching',
  selesai: 'chip--done',
  dihentikan: 'chip--dropped',
};

function card(t, i) {
  const name = escapeHtml(t.title);
  const progress = formatProgress(t);
  const rating = t.rating == null ? '-' : `★ ${t.rating}`;
  const year = t.year == null ? '-' : t.year;
  const status = STATUS_LABEL[t.status] ?? t.status;
  const no = String(i + 1).padStart(3, '0');

  return `<a class="poster-card" href="detail.html?id=${escapeHtml(t.id)}">
    <span class="clip" style="display:block">
      <img class="poster-card__img" src="${escapeHtml(posterSrc(t))}" alt="${name}" loading="lazy">
      <span class="clip__cap" style="display:block">Arsip ${no}</span>
    </span>
    <span class="poster-card__body">
      <span class="poster-card__title">${name}</span>
      <span class="poster-card__meta"><span>${year}</span><span>${rating}</span></span>
      <span class="chip ${STATUS_CLASS[t.status] ?? ''}">${escapeHtml(status)}</span>
      ${progress ? `<span class="muted" style="font-size:14px">${escapeHtml(progress)}</span>` : ''}
    </span>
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
  return `<div class="poster-grid">${ts.map(card).join('')}</div>`;
}
