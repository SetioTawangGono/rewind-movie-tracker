import { listTitles } from '../titles.js';
import { getProfile } from '../profile.js';
import { summarize } from '../logic/stats.js';
import { isContinueWatching, formatProgress } from '../logic/progress.js';
import { posterSrc } from '../logic/poster.js';
import { filterTitles } from '../logic/filters.js';
import { escapeHtml } from '../logic/escape.js';
import { handleAuthError } from '../guard.js';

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

function continueCard(t) {
  const name = escapeHtml(t.title);
  const progress = formatProgress(t);
  return `<a class="continue-card" href="detail.html?id=${escapeHtml(t.id)}">
    <img class="continue-card__img" src="${escapeHtml(posterSrc(t))}" alt="${name}" loading="lazy">
    <span class="continue-card__body">
      <span class="continue-card__title">${name}</span>
      <span class="continue-card__meta">
        <span class="chip chip--watching">${escapeHtml(STATUS_LABEL[t.status] ?? t.status)}</span>
        ${progress ? `<span>${escapeHtml(progress)}</span>` : ''}
      </span>
    </span>
    <span class="btn">Lanjut</span>
  </a>`;
}

function continueHtml(ts) {
  return `<div class="continue-list">${ts.map(continueCard).join('')}</div>`;
}

function stat(label, value) {
  return `<div class="stat"><div class="stat__label">${label}</div><div class="stat__value">${value}</div></div>`;
}

function latestTable(ts) {
  const rows = filterTitles(ts, {})
    .slice(0, 5)
    .map((t) => {
      const type = t.type === 'series' ? 'Series' : 'Film';
      const status = STATUS_LABEL[t.status] ?? t.status;
      const date = new Date(t.created_at).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      return `<tr>
        <td>${escapeHtml(t.title)}</td>
        <td><span class="chip">${escapeHtml(type)}</span></td>
        <td><span class="chip ${STATUS_CLASS[t.status] ?? ''}">${escapeHtml(status)}</span></td>
        <td class="muted">${date}</td>
      </tr>`;
    })
    .join('');

  return `<div class="card"><table class="table">
    <thead><tr><th>Judul</th><th>Tipe</th><th>Status</th><th>Ditambahkan</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

/**
 * Isi halaman Dashboard: ringkasan, rak lanjut nonton, lima judul terbaru.
 * @param {HTMLElement} main
 * @param {(url: string) => void} [redirect]
 */
export async function initDashboard(main, redirect) {
  main.innerHTML = `
    <div class="page-head"><h1>Dashboard</h1></div>
    <div class="stack">
      <div class="loading" role="status"><span class="spinner"></span>Memuat dashboard…</div>
      <div class="stats">
        <div class="skeleton"></div>
        <div class="skeleton"></div>
        <div class="skeleton"></div>
        <div class="skeleton"></div>
      </div>
      <div class="skeleton"></div>
    </div>
  `;

  let titles;
  let profile;
  try {
    [titles, profile] = await Promise.all([listTitles(), getProfile().catch(() => null)]);
  } catch (err) {
    if (redirect && handleAuthError(err, redirect)) return;
    main.innerHTML = '<p class="empty">Gagal memuat dashboard.</p>';
    return;
  }

  const { byStatus, averageRating } = summarize(titles);
  const avg = averageRating == null ? '-' : averageRating.toFixed(1).replace('.', ',');
  const name = escapeHtml(profile?.display_name || 'Kamu');

  const continueWatching = titles.filter(isContinueWatching);
  const summary = titles.length
    ? `<p class="summary-line">Kamu sedang menonton <strong>${byStatus.sedang_ditonton} judul</strong> · <strong>${byStatus.selesai} selesai</strong> · <strong>${byStatus.mau_ditonton} di rencana</strong></p>`
    : '';
  const body = titles.length
    ? `<section>
        <h2>Lanjut nonton</h2>
        ${
          continueWatching.length
            ? continueHtml(continueWatching)
            : '<p class="muted">Belum ada yang sedang ditonton</p>'
        }
      </section>
      <section>
        <h2>Baru ditambahkan</h2>
        ${latestTable(titles)}
      </section>`
    : `<div class="empty">
        <p>Koleksimu masih kosong</p>
        <a class="btn" href="tambah.html">Tambah judul pertamamu</a>
      </div>`;

  main.innerHTML = `
    <div class="page-head">
      <h1>Halo, ${name}</h1>
      <a class="btn" href="tambah.html">+ Tambah judul</a>
    </div>
    <div class="stack">
      ${summary}
      <div class="stats">
        ${stat('Total judul', titles.length)}
        ${stat('Selesai', byStatus.selesai)}
        ${stat('Sedang ditonton', byStatus.sedang_ditonton)}
        ${stat('Rata-rata rating', avg)}
      </div>
      ${body}
    </div>
  `;
}
