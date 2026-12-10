import { listTitles, updateTitle } from '../titles.js';
import { stepValue, createOptimisticSaver } from '../logic/progress-step.js';
import { showUndoToast } from '../ui/toast.js';
import { getProfile } from '../profile.js';
import { summarize } from '../logic/stats.js';
import { isContinueWatching, formatProgress } from '../logic/progress.js';
import { posterSrc } from '../logic/poster.js';
import { filterTitles } from '../logic/filters.js';
import { escapeHtml } from '../logic/escape.js';
import { handleAuthError } from '../guard.js';
import { emptyStateHtml, mountEmptyPosters } from '../ui/empty.js';
import { attachPosterGlow } from '../ui/poster-glow.js';
import { countUpValue, formatNumberID } from '../logic/polish.js';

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
  return `<span class="progress" role="img" aria-label="Season ${t.current_season} dari ${t.total_seasons}"><i style="transform:scaleX(${pct / 100})"></i></span>`;
}

function railCard(t, i) {
  const name = escapeHtml(t.title);
  const progress = formatProgress(t);
  const type = t.type === 'series' ? 'Series' : 'Film';
  const year = t.year == null ? '' : ` · ${t.year}`;
  const plus = t.type === 'series'
    ? `<button class="btn rail-card__plus" type="button" data-plus="${escapeHtml(t.id)}" aria-label="Tandai episode berikutnya ${name}">+1 episode</button>`
    : '';
  return `<article class="rail-card" data-card="${escapeHtml(t.id)}">
    <a class="rail-card__poster" href="detail.html?id=${escapeHtml(t.id)}">
      <img src="${escapeHtml(posterSrc(t))}" alt="${name}" loading="lazy">
      ${stamp(t)}
      <span class="rail-card__no">Arsip ${arsipNo(i)}</span>
    </a>
    <div class="rail-card__body">
      <a class="rail-card__title" href="detail.html?id=${escapeHtml(t.id)}">${name}</a>
      <span class="rail-card__meta">${type}${year}</span>
      ${progress ? `<span class="rail-card__progress" data-progress>${escapeHtml(progress)}</span>` : '<span class="rail-card__progress" data-progress></span>'}
      ${progressBar(t)}
      ${plus}
    </div>
  </article>`;
}

function continueHtml(ts) {
  return `<div class="rail" role="list" aria-label="Sedang ditonton">${ts.map((t, i) => railCard(t, i)).join('')}</div>`;
}

function stat(label, value, decimals = 0) {
  const numeric = typeof value === 'number' && Number.isFinite(value);
  const shown = numeric ? formatNumberID(0, decimals) : value;
  const attrs = numeric ? ` data-count="${value}" data-decimals="${decimals}"` : '';
  return `<div class="stat"><div class="stat__value"${attrs}>${shown}</div><div class="stat__label">${label}</div></div>`;
}

/** Angka statistik menghitung naik 800ms sekali saat masuk viewport. */
function animateStats(main) {
  const els = [...main.querySelectorAll('[data-count]')];
  if (!els.length) return;
  const finish = () => els.forEach((el) => {
    el.textContent = formatNumberID(Number(el.dataset.count), Number(el.dataset.decimals));
  });
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
  let started = false;
  const run = () => {
    if (started) return;
    started = true;
    const t0 = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - t0) / 800);
      els.forEach((el) => {
        el.textContent = formatNumberID(
          countUpValue(Number(el.dataset.count), progress),
          Number(el.dataset.decimals),
        );
      });
      if (progress < 1) requestAnimationFrame(tick);
      else finish();
    };
    requestAnimationFrame(tick);
  };
  if (!('IntersectionObserver' in window)) { run(); return; }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); run(); }
  }, { threshold: 0.3 });
  io.observe(els[0].closest('.stats') ?? els[0]);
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
      <div class="stats" role="status" aria-label="Memuat dashboard">
        <div class="skeleton skel-row"></div><div class="skeleton skel-row"></div>
        <div class="skeleton skel-row"></div><div class="skeleton skel-row"></div>
      </div>
      <div class="skel-rail" aria-hidden="true">
        <div class="skeleton skel-poster"></div><div class="skeleton skel-poster"></div>
        <div class="skeleton skel-poster"></div><div class="skeleton skel-poster"></div>
        <div class="skeleton skel-poster"></div>
      </div>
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
  const avg = averageRating == null ? '-' : averageRating;
  const name = escapeHtml(profile?.display_name || 'Kamu');

  const continueWatching = titles.filter(isContinueWatching);
  const summary = titles.length
    ? `<p class="summary-line">Halo, <strong>${name}</strong>. Kamu sedang menonton <strong>${byStatus.sedang_ditonton} judul</strong>, <strong>${byStatus.selesai} sudah tamat</strong>, dan <strong>${byStatus.mau_ditonton} menunggu</strong> di arsip.</p>`
    : `<p class="summary-line">Halo, <strong>${name}</strong>. Arsipmu masih kosong, mulai dari satu judul.</p>`;
  const body = titles.length
    ? `<section class="stack">
        <div>
          <p class="eyebrow">Sedang jalan</p>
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
    : emptyStateHtml({
        title: 'Koleksimu masih kosong',
        text: 'Layarnya masih gelap, arsipnya belum ada isinya. Tambah satu judul dan bioskop pribadimu mulai hidup.',
        ctaHref: 'tambah.html',
        ctaLabel: 'Tambah judul pertamamu',
      });

  main.innerHTML = `
    <div class="page-head page-head--title">
      <div>
        <p class="eyebrow">Dashboard · Bioskop pribadimu</p>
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
        ${stat('Rata-rata rating', avg, 1)}
      </div>
      ${body}
    </div>
  `;

  animateStats(main);
  mountEmptyPosters(main);
  attachPosterGlow(main);

  // +1 episode optimistic di kartu rel, dengan toast Urungkan.
  const byId = new Map(titles.map((t) => [t.id, t]));
  main.querySelectorAll('[data-plus]').forEach((btn) => {
    const t = byId.get(btn.dataset.plus);
    if (!t) return;
    const card = btn.closest('[data-card]');
    const progressEl = card?.querySelector('[data-progress]');
    const saver = createOptimisticSaver({
      save: (episode) => updateTitle(t.id, { current_episode: episode }),
      rollback: (episode) => {
        t.current_episode = episode;
        if (progressEl) progressEl.textContent = formatProgress(t);
      },
      onError: (err) => {
        if (redirect && handleAuthError(err, redirect)) return;
        showUndoToast('Gagal menyimpan episode. Progres dikembalikan.');
      },
    });
    btn.addEventListener('click', () => {
      const prev = t.current_episode ?? null;
      const next = stepValue(prev, 1);
      t.current_episode = next;
      if (progressEl) progressEl.textContent = formatProgress(t);
      saver.schedule(next, prev);
      showUndoToast(`Episode ${next} ditandai`, {
        onUndo: () => {
          const wasPending = saver.cancelPending();
          t.current_episode = prev;
          if (progressEl) progressEl.textContent = formatProgress(t);
          if (!wasPending) {
            updateTitle(t.id, { current_episode: prev }).catch(() => {
              t.current_episode = next;
              if (progressEl) progressEl.textContent = formatProgress(t);
              showUndoToast('Gagal mengurungkan.');
            });
          }
        },
      });
    });
  });
}
