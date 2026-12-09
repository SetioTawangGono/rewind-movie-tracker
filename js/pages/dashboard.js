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

/** Titik status: amber untuk SEMUA status; pembeda = label mono. */
function statusDot(t) {
  const label = STATUS_LABEL[t.status] ?? t.status;
  return `<span class="status-line"><span class="status-dot" aria-hidden="true"></span><span class="mono">${escapeHtml(label)}</span></span>`;
}

/** Persentase progres menonton (0–100) dari season/episode bila tersedia. */
function progressPercent(t) {
  if (t.type !== 'series') return null;
  const cur = t.current_episode ?? t.current_season;
  const tot = t.current_episode != null ? t.total_episodes : t.total_seasons;
  if (cur == null || tot == null || tot <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((cur / tot) * 100)));
}

function continueRow(t) {
  const name = escapeHtml(t.title);
  const progress = formatProgress(t);
  const pct = progressPercent(t);
  const bar = pct == null
    ? ''
    : `<span class="continue-row__bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span class="continue-row__fill" style="width:${pct}%"></span></span>`;
  return `<a class="continue-row" href="detail.html?id=${escapeHtml(t.id)}">
    <img class="continue-row__img" src="${escapeHtml(posterSrc(t))}" alt="${name}" loading="lazy">
    <span class="continue-row__body">
      <span class="continue-row__title">${name}</span>
      <span class="continue-row__meta">${statusDot(t)}${progress ? `<span class="mono">${escapeHtml(progress)}</span>` : ''}</span>
      ${bar}
    </span>
    <span class="continue-row__go" aria-hidden="true">→</span>
  </a>`;
}

function continueHtml(ts) {
  return `<div class="continue-list">${ts.map(continueRow).join('')}</div>`;
}

function stat(label, value, countUp) {
  const attr = countUp ? ` data-count="${value}"` : '';
  const shown = countUp ? '0' : value;
  return `<div class="stat"><div class="mono stat__label">${escapeHtml(label)}</div><div class="stat__value"${attr}>${shown}</div></div>`;
}

function recentList(ts) {
  const rows = filterTitles(ts, {})
    .slice(0, 5)
    .map((t, i) => {
      const type = t.type === 'series' ? 'Series' : 'Film';
      const status = STATUS_LABEL[t.status] ?? t.status;
      const no = String(i + 1).padStart(3, '0');
      return `<a class="recent-row" href="detail.html?id=${escapeHtml(t.id)}">
        <span class="recent-row__no">${no}</span>
        <span class="recent-row__title">${escapeHtml(t.title)}</span>
        <span class="mono recent-row__meta">${escapeHtml(type)} · ${escapeHtml(status)}</span>
      </a>`;
    })
    .join('');

  return `<div class="recent-list">${rows}</div>`;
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
        <div class="section-head"><h2>Lanjut nonton</h2></div>
        ${
          continueWatching.length
            ? continueHtml(continueWatching)
            : '<p class="muted">Belum ada yang sedang ditonton</p>'
        }
      </section>
      <section>
        <div class="section-head"><h2>Baru ditambahkan</h2></div>
        ${recentList(titles)}
      </section>`
    : `<div class="empty">
        <p>Koleksimu masih kosong</p>
        <a class="btn" href="tambah.html">Tambah judul pertamamu</a>
      </div>`;

  main.innerHTML = `
    <div class="page-head">
      <div>
        <p class="mono dashboard__greet">Selamat datang kembali</p>
        <h1>Halo, ${name}</h1>
      </div>
      <a class="btn" href="tambah.html">+ Tambah judul</a>
    </div>
    <div class="stack">
      ${summary}
      <div class="stats">
        ${stat('Total judul', titles.length, true)}
        ${stat('Selesai', byStatus.selesai, true)}
        ${stat('Sedang ditonton', byStatus.sedang_ditonton, true)}
        ${stat('Rata-rata rating', avg, false)}
      </div>
      ${body}
    </div>
  `;

  // CountUp — khusus statistik (dashboard + strip landing). Hormati reduced-motion.
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  main.querySelectorAll('.stat__value[data-count]').forEach((el) => {
    const target = Number(el.dataset.count) || 0;
    if (reduce) { el.textContent = String(target); return; }
    const dur = 900;
    const start = performance.now();
    function step(now) {
      const p = Math.min((now - start) / dur, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  });
}
