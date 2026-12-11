import { posterSrc } from '../logic/poster.js';
import { escapeHtml } from '../logic/escape.js';
import { formatProgress } from '../logic/progress.js';
import { emptyStateHtml } from './empty.js';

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

const STATUS_STAMP = {
  mau_ditonton: ['MAU', 'stamp--plan'],
  sedang_ditonton: ['JALAN', ''],
  selesai: ['TAMAT', 'stamp--done'],
  dihentikan: ['STOP', 'stamp--dropped'],
};

function card(t, i) {
  const name = escapeHtml(t.title);
  const progress = formatProgress(t);
  const rating = t.rating == null ? '-' : `★ ${t.rating}/10`;
  const year = t.year == null ? '' : String(t.year);
  const status = STATUS_LABEL[t.status] ?? t.status;
  const [stampLabel, stampCls] = STATUS_STAMP[t.status] ?? ['', ''];
  const no = String(i + 1).padStart(3, '0');
  const overlayMeta = [year, t.rating == null ? '' : rating].filter(Boolean).join(' · ');

  return `<a class="poster-card" href="detail.html?id=${escapeHtml(t.id)}" aria-label="${name}, ${escapeHtml(status)}">
    <span class="poster-card__poster">
      <img class="poster-card__img" src="${escapeHtml(posterSrc(t))}" alt="${name}" loading="lazy">
      ${stampLabel ? `<span class="stamp ${stampCls}">${escapeHtml(stampLabel)}</span>` : ''}
      <span class="poster-card__overlay">
        <span class="poster-card__overlay-title">${name}</span>
        <span class="poster-card__overlay-meta">${escapeHtml(status)}${overlayMeta ? ` · <b>${escapeHtml(overlayMeta)}</b>` : ''}</span>
      </span>
    </span>
    <span class="poster-card__body">
      <span class="poster-card__title">${name}</span>
      <span class="poster-card__meta"><span>Arsip ${no}</span><span>${year}</span><span>${rating}</span></span>
      <span class="chip ${STATUS_CLASS[t.status] ?? ''}">${escapeHtml(status)}</span>
      ${progress ? `<span class="muted" style="font-size:14px">${escapeHtml(progress)}</span>` : ''}
    </span>
  </a>`;
}

/**
 * @param {import('../types.js').Title[]} ts
 * @returns {string}
 */
export function gridHtml(ts, emptyOpts) {
  if (!ts.length) {
    return emptyStateHtml(emptyOpts ?? {
      title: 'Belum ada judul',
      text: 'Arsipmu masih menunggu judul pertama. Satu film saja cukup untuk memulai.',
      ctaHref: 'tambah.html',
      ctaLabel: 'Tambah judul pertamamu',
    });
  }
  return `<div class="poster-grid">${ts.map(card).join('')}</div>`;
}
