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

const STATUS_STAMP = {
  mau_ditonton: ['MAU', 'stamp--plan'],
  sedang_ditonton: ['JALAN', ''],
  selesai: ['TAMAT', 'stamp--done'],
  dihentikan: ['STOP', 'stamp--dropped'],
};

const STATUS_CLASS = {
  mau_ditonton: 'chip--plan',
  sedang_ditonton: 'chip--watching',
  selesai: 'chip--done',
  dihentikan: 'chip--dropped',
};

const arsipNo = (i) => String(i + 1).padStart(3, '0');

function stamp(t) {
  const [label, cls] = STATUS_STAMP[t.status] ?? [STATUS_LABEL[t.status] ?? t.status, ''];
  return `<span class="stamp ${cls}">${escapeHtml(label)}</span>`;
}

/** Bar progres hanya dari data nyata: season berjalan dari total season. */
function progressBar(t) {
  if (t.type !== 'series' || !t.current_season || !t.total_seasons) return '';
  const pct = Math.min(100, Math.round((t.current_season / t.total_seasons) * 100));
  return `<span class="progress" role="img" aria-label="Season ${t.current_season} dari ${t.total_seasons}"><i style="width:${pct}%"></i></span>`;
}

function heroContinue(t) {
  const name = escapeHtml(t.title);
  const progress = formatProgress(t);
  const type = t.type === 'series' ? 'Series' : 'Film';
  const year = t.year == null ? '' : ` · ${t.year}`;
  return `<a class="hero-continue" href="detail.html?id=${escapeHtml(t.id)}">
    <span class="clip">
      <img src="${escapeHtml(posterSrc(t))}" alt="${name}">
      <span class="clip__cap" style="display:block">Arsip ${arsipNo(0)}</span>
    </span>
    <span class="hero-continue__body">
      ${stamp(t)}
      <span class="mono" style="color:var(--text-muted)">${type}${year}</span>
      <span class="hero-continue__title">${name}</span>
      ${progress ? `<span class="hero-continue__meta">${escapeHtml(progress)}</span>` : ''}
      ${progressBar(t)}
      <span class="btn">Lanjutkan tontonan</span>
    </span>
  </a>`;
}

function continueCard(t, i) {
  const name = escapeHtml(t.title);
  const progress = formatProgress(t);
  return `<a class="continue-card" href="detail.html?id=${escapeHtml(t.id)}">
    <span class="continue-card__no">${arsipNo(i)}</span>
    <img class="continue-card__img" src="${escapeHtml(posterSrc(t))}" alt="${name}" loading="lazy">
    <span class="continue-card__body">
      <span class="continue-card__title">${name}</span>
      <span class="continue-card__meta">
        <span class="chip chip--watching">${escapeHtml(STATUS_LABEL[t.status] ?? t.status)}</span>
        ${progress ? `<span>${escapeHtml(progress)}</span>` : ''}
      </span>
    </span>
    <span class="btn btn--ghost">Lanjut</span>
  </a>`;
}

function continueHtml(ts) {
  const [first, ...rest] = ts;
  return `${heroContinue(first)}
    ${rest.length ? `<div class="continue-list">${rest.map((t, i) => continueCard(t, i + 1)).join('')}</div>` : ''}`;
}

function stat(label, value) {
  return `<div class="stat"><div class="stat__value">${value}</div><div class="stat__label">${label}</div></div>`;
}

function latestTable(ts) {
  const rows = filterTitles(ts, {})
    .slice(0, 5)
    .map((t, i) => {
      const type = t.type === 'series' ? 'Series' : 'Film';
      const status = STATUS_LABEL[t.status] ?? t.status;
      const date = new Date(t.created_at).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      return `<tr>
        <td class="table__no">${arsipNo(i)}</td>
        <td class="table__title">${escapeHtml(t.title)}</td>
        <td><span class="chip">${escapeHtml(type)}</span></td>
        <td><span class="chip ${STATUS_CLASS[t.status] ?? ''}">${escapeHtml(status)}</span></td>
        <td class="muted">${date}</td>
      </tr>`;
    })
    .join('');

  return `<div class="table-wrap"><table class="table">
    <thead><tr><th>No.</th><th>Judul</th><th>Tipe</th><th>Status</th><th>Ditambahkan</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

/**
 * Isi halaman Dashboard: headline arsip, hero lanjut nonton, statistik, terbaru.
 * @param {HTMLElement} main
 * @param {(url: string) => void} [redirect]
 */
export async function initDashboard(main, redirect) {
  main.innerHTML = `
    <p class="eyebrow">Dashboard</p>
    <h1 class="headline">Arsip tontonanmu, bukan daftar <em>orang lain.</em></h1>
    <div class="stack" style="margin-top:var(--s5)">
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
    main.innerHTML = `
      <p class="eyebrow">Dashboard</p>
      <div class="empty"><p>Gagal memuat dashboard.</p>
      <a class="btn btn--ghost" href="dashboard.html">Coba lagi</a></div>`;
    return;
  }

  const { byStatus, averageRating } = summarize(titles);
  const avg = averageRating == null ? '-' : averageRating.toFixed(1).replace('.', ',');
  const name = escapeHtml(profile?.display_name || 'Kamu');

  const continueWatching = titles.filter(isContinueWatching);
  const summary = titles.length
    ? `<p class="summary-line">Halo, <strong>${name}</strong>. Kamu sedang menonton <strong>${byStatus.sedang_ditonton} judul</strong>, <strong>${byStatus.selesai} sudah tamat</strong>, dan <strong>${byStatus.mau_ditonton} menunggu</strong> di arsip.</p>`
    : `<p class="summary-line">Halo, <strong>${name}</strong>. Arsipmu masih kosong, mulai dari satu judul.</p>`;
  const body = titles.length
    ? `<section class="stack">
        <div>
          <p class="eyebrow">Lanjut nonton</p>
          <h2>Terakhir kamu berhenti di sini</h2>
        </div>
        ${
          continueWatching.length
            ? continueHtml(continueWatching)
            : '<p class="muted">Belum ada yang sedang ditonton. Pilih dari koleksimu, lalu tandai sedang ditonton.</p>'
        }
      </section>
      <section class="stack">
        <div>
          <p class="eyebrow">Catatan terbaru</p>
          <h2>Baru masuk arsip</h2>
        </div>
        ${latestTable(titles)}
      </section>`
    : `<div class="empty">
        <p>Koleksimu masih kosong</p>
        <a class="btn" href="tambah.html">Tambah judul pertamamu</a>
      </div>`;

  main.innerHTML = `
    <div class="page-head">
      <div>
        <p class="eyebrow">Dashboard</p>
        <h1 class="headline">Arsip tontonanmu, bukan daftar <em>orang lain.</em></h1>
      </div>
      <a class="btn" href="tambah.html">+ Tambah judul</a>
    </div>
    <div class="stack stack--lg">
      ${summary}
      <div class="stats">
        ${stat('Total judul', titles.length)}
        ${stat('Tamat', byStatus.selesai)}
        ${stat('Sedang jalan', byStatus.sedang_ditonton)}
        ${stat('Rata-rata rating', avg)}
      </div>
      ${body}
    </div>
  `;
}
