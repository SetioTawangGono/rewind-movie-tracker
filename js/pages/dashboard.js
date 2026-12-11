import { listTitles, updateTitle, addTitle } from '../titles.js';
import { supabase } from '../supabase.js';
import { fetchMetadata, runRecommendations } from '../search.js';
import { pickRecommendationSource, recommendationHeading } from '../logic/saran.js';
import { attachSwipe } from '../ui/swipe.js';
import { celebrateDone } from '../ui/celebrate.js';
import { playProjectorClick, playDone, playArchive } from '../ui/sound.js';
import { attachPosterMorph } from '../ui/poster-morph.js';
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
import { enhanceRail } from '../rail.js';
import { ownedByTmdb, ownedKey, previewAction } from '../logic/preview.js';
import { openTitlePreview } from '../ui/title-preview.js';
import { sortByLastActivity } from '../logic/activity.js';
import { createQueueById } from '../logic/mutation.js';
import { localDateString } from '../logic/status.js';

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
    <div class="swipe-bg" aria-hidden="true"><span class="swipe-bg__plus">${t.type === 'series' ? '+1 episode' : 'Tamat'}</span><span class="swipe-bg__done">Tamat</span></div>
    <div class="swipe-inner">
    <a class="rail-card__poster" href="detail.html?id=${escapeHtml(t.id)}">
      <img src="${escapeHtml(posterSrc(t))}" alt="${name}" loading="lazy" draggable="false">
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
    </div>
  </article>`;
}

function heroHtml(t) {
  if (!t) return '';
  const name = escapeHtml(t.title);
  const progress = formatProgress(t);
  return `<section class="dash-hero" id="dash-hero">
    <div class="dash-hero__ambient" aria-hidden="true"><img src="${escapeHtml(posterSrc(t))}" alt=""></div>
    <div class="dash-hero__scrim" aria-hidden="true"></div>
    <div class="dash-hero__inner">
      <p class="eyebrow">Terakhir kamu berhenti di sini</p>
      <h2>${name}</h2>
      <p class="dash-hero__progress" data-hero-progress>${escapeHtml(progress || (t.type === 'series' ? 'Series' : 'Film'))}</p>
      <div class="dash-hero__actions">
        ${t.type === 'series' ? `<button class="btn" type="button" data-plus="${escapeHtml(t.id)}">+1 episode</button>` : ''}
        <a class="btn btn--ghost" href="detail.html?id=${escapeHtml(t.id)}">Buka detail</a>
      </div>
    </div>
  </section>`;
}

function continueHtml(ts) {
  return `<div class="rail" role="list" aria-label="Sedang ditonton">${ts.map((t, i) => railCard(t, i)).join('')}</div>`;
}

function stat(label, value, decimals = 0, key = '') {
  const numeric = typeof value === 'number' && Number.isFinite(value);
  const shown = numeric ? formatNumberID(0, decimals) : value;
  const attrs = `${numeric ? ` data-count="${value}" data-decimals="${decimals}"` : ''}${key ? ` data-stat="${key}"` : ''}`;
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
        <td class="table__title"><a href="detail.html?id=${escapeHtml(t.id)}">${escapeHtml(t.title)}</a></td>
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
    <div class="page-head page-head--title"><div><p class="eyebrow">Dashboard · Bioskop pribadimu</p>
    <h1 class="headline">Arsip tontonanmu, bukan daftar <em>orang lain.</em></h1></div></div>
    <div class="stack stack--lg" role="status" aria-label="Memuat dashboard">
      <div class="skeleton skel-hero"><div class="skel-hero__inner">
        <div class="skeleton skel-line" style="width:220px"></div>
        <div class="skeleton skel-title"></div>
        <div class="skeleton skel-btn"></div>
      </div></div>
      <div class="stats">
        <div class="skeleton skel-row"></div><div class="skeleton skel-row"></div>
        <div class="skeleton skel-row"></div><div class="skeleton skel-row"></div>
      </div>
      <div class="skel-rail" aria-hidden="true">
        ${'<div class="skel-card" style="flex:0 0 176px"><div class="skeleton skel-poster"></div><div class="skeleton skel-line"></div><div class="skeleton skel-line skel-line--short"></div></div>'.repeat(5)}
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

  const continueWatching = sortByLastActivity(titles.filter(isContinueWatching));
  const summary = titles.length
    ? `<p class="summary-line">Kamu sedang menonton <strong>${byStatus.sedang_ditonton} judul</strong>, <strong>${byStatus.selesai} sudah tamat</strong>, dan <strong>${byStatus.mau_ditonton} menunggu</strong> di arsip.</p>`
    : `<p class="summary-line">Halo, <strong>${name}</strong>. Arsipmu masih kosong, mulai dari satu judul.</p>`;
  const heroTitle = continueWatching[0] ?? null;
  const continueSection = continueWatching.length
    ? `${heroHtml(heroTitle)}
      <section class="stack">
        <div>
          <p class="eyebrow">Sedang jalan</p>
          <h2>Lanjut nonton</h2>
        </div>
        ${continueHtml(continueWatching)}
      </section>`
    : '';
  const body = titles.length
    ? `<section class="stack">
        <div>
          <p class="eyebrow">Catatan terbaru</p>
          <h2>Baru masuk arsip</h2>
        </div>
        ${latestTable(titles)}
      </section>
      <section class="stack" id="dash-rekomendasi" hidden>
        <div>
          <p class="eyebrow">Dari arsipmu</p>
          <h2 id="dash-rekomendasi-judul"></h2>
        </div>
        <div id="dash-rekomendasi-rail"></div>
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
        ${titles.length
          ? `<h1 class="headline headline--compact">Selamat datang kembali, <em>${name}.</em></h1>`
          : '<h1 class="headline">Arsip tontonanmu, bukan daftar <em>orang lain.</em></h1>'}
      </div>
      <a class="btn" href="tambah.html">+ Tambah judul</a>
    </div>
    <div class="stack stack--lg">
      ${summary}
      ${continueSection}
      ${titles.length ? `<div class="stats">
        ${stat('Total judul', titles.length, 0, 'total')}
        ${stat('Tamat', byStatus.selesai, 0, 'selesai')}
        ${stat('Sedang jalan', byStatus.sedang_ditonton, 0, 'sedang')}
        ${stat('Rata-rata rating /10', avg, 1, 'avg')}
      </div>` : ''}
      ${body}
    </div>
  `;

  animateStats(main);
  mountEmptyPosters(main);
  attachPosterGlow(main);
  attachPosterMorph(main);
  main.querySelectorAll('.rail').forEach((el) => enhanceRail(el));

  const byId = new Map(titles.map((t) => [t.id, t]));
  // Statistik ikut mutasi lokal (tamat/undo/arsip), bukan angka muat awal.
  function refreshStats() {
    const sum = summarize(titles);
    const values = {
      total: titles.length,
      selesai: sum.byStatus.selesai,
      sedang: sum.byStatus.sedang_ditonton,
      avg: sum.averageRating,
    };
    for (const [key, value] of Object.entries(values)) {
      const el = main.querySelector(`[data-stat="${key}"]`);
      if (!el) continue;
      if (value == null) { el.textContent = '-'; el.removeAttribute('data-count'); continue; }
      el.dataset.count = String(value);
      el.textContent = formatNumberID(value, Number(el.dataset.decimals ?? 0));
    }
  }
  const invoke = (name, body) => supabase.functions.invoke(name, { body });

  // Backdrop hero dari TMDB details; gagal = ambient poster tetap tampil.
  if (heroTitle?.tmdb_id != null) {
    fetchMetadata(invoke, heroTitle.tmdb_id, heroTitle.type)
      .then((meta) => {
        if (!meta?.backdrop_url) return;
        const hero = main.querySelector('#dash-hero');
        const img = hero?.querySelector('.dash-hero__ambient img');
        if (img) { img.src = meta.backdrop_url; hero.classList.add('has-backdrop'); }
      })
      .catch(() => {});
  }

  // +1 episode optimistic bersama: tombol kartu, tombol hero, geser kanan.
  const savers = new Map();
  const queues = createQueueById();
  const mutateTitle = (t, patch) => queues.for(t.id).enqueue((ctx) => updateTitle(t.id, patch, ctx?.signal));
  function saverFor(t) {
    if (!savers.has(t.id)) {
      savers.set(t.id, createOptimisticSaver({
        save: (episode) => mutateTitle(t, { current_episode: episode }),
        rollback: (episode) => { t.current_episode = episode; syncProgress(t); },
        onError: (err) => {
          if (redirect && handleAuthError(err, redirect)) return;
          showUndoToast('Gagal menyimpan episode. Progres dikembalikan.');
        },
      }));
    }
    return savers.get(t.id);
  }
  function syncProgress(t) {
    const card = main.querySelector(`[data-card="${CSS.escape(t.id)}"]`);
    const el = card?.querySelector('[data-progress]');
    if (el) el.textContent = formatProgress(t);
    if (heroTitle?.id === t.id) {
      const heroEl = main.querySelector('[data-hero-progress]');
      if (heroEl) heroEl.textContent = formatProgress(t);
    }
  }
  function plusEpisode(t) {
    const prev = t.current_episode ?? null;
    const next = stepValue(prev, 1);
    t.current_episode = next;
    syncProgress(t);
    playProjectorClick();
    const saver = saverFor(t);
    saver.schedule(next, prev);
    showUndoToast(`Episode ${next} ditandai`, {
      onUndo: () => {
        t.current_episode = prev;
        syncProgress(t);
        saver.undoTo(prev, next);
      },
    });
  }
  main.querySelectorAll('[data-plus]').forEach((btn) => {
    const t = byId.get(btn.dataset.plus);
    if (t) btn.addEventListener('click', () => plusEpisode(t));
  });

  // Tandai tamat dari geser kiri: optimistic + momen tamat + urungkan.
  function markDone(t, card) {
    if (t.status === 'selesai') return;
    const prevStatus = t.status;
    const prevFinished = t.finished_on ?? null;
    t.status = 'selesai';
    refreshStats();
    const stampEl = card?.querySelector('.stamp');
    if (stampEl) { stampEl.textContent = 'TAMAT'; stampEl.className = 'stamp stamp--done'; }
    celebrateDone(stampEl);
    playDone();
    const patch = { status: 'selesai' };
    if (!prevFinished) patch.finished_on = localDateString();
    let undone = false;
    mutateTitle(t, patch).catch((err) => {
      if (undone) return;
      t.status = prevStatus;
      refreshStats();
      if (stampEl) {
        const [label, cls] = STATUS_STAMP[prevStatus] ?? [prevStatus, ''];
        stampEl.textContent = label;
        stampEl.className = `stamp ${cls}`;
      }
      if (redirect && handleAuthError(err, redirect)) return;
      showUndoToast('Gagal menandai tamat. Dikembalikan.');
    });
    showUndoToast(`"${t.title}" tamat. Selamat!`, {
      onUndo: () => {
        undone = true;
        t.status = prevStatus;
        refreshStats();
        if (stampEl) {
          const [label, cls] = STATUS_STAMP[prevStatus] ?? [prevStatus, ''];
          stampEl.textContent = label;
          stampEl.className = `stamp ${cls}`;
        }
        mutateTitle(t, { status: prevStatus, finished_on: prevFinished }).catch(() => {
          showUndoToast('Gagal mengurungkan.');
        });
      },
    });
  }
  main.querySelectorAll('[data-card]').forEach((card) => {
    const t = byId.get(card.dataset.card);
    if (!t) return;
    attachSwipe(card, {
      onPlus: () => { if (t.type === 'series') plusEpisode(t); else markDone(t, card); },
      onDone: () => markDone(t, card),
    });
  });

  // Rel rekomendasi "Karena kamu menamatkan X"; gagal = sembunyi diam-diam.
  (async () => {
    const source = pickRecommendationSource(titles);
    if (!source) return;
    const { results, error } = await runRecommendations(invoke, source.tmdb_id, source.type);
    if (error || !results.length) return;
    const section = main.querySelector('#dash-rekomendasi');
    const rail = main.querySelector('#dash-rekomendasi-rail');
    if (!section || !rail) return;
    const owned = ownedByTmdb(titles);
    const found = results.filter((r) => r.tmdb_id !== source.tmdb_id).slice(0, 12);
    if (!found.length) return;
    main.querySelector('#dash-rekomendasi-judul').textContent = recommendationHeading(source);
    rail.innerHTML = `<div class="rail" role="list" aria-label="Rekomendasi">${found.map((r, i) => {
      const action = previewAction(r, owned);
      const poster = `<img src="${escapeHtml(posterSrc(r))}" alt="" loading="lazy" draggable="false">`;
      const posterHtml = action.kind === 'archive'
        ? `<a class="rail-card__poster" href="detail.html?id=${escapeHtml(action.id)}" aria-label="Buka detail arsip ${escapeHtml(r.title)}">${poster}</a>`
        : `<button class="rail-card__poster" type="button" data-preview="${i}" aria-label="Pratinjau ${escapeHtml(r.title)}">${poster}</button>`;
      const titleHtml = action.kind === 'archive'
        ? `<a class="rail-card__title" href="detail.html?id=${escapeHtml(action.id)}">${escapeHtml(r.title)}</a>`
        : `<button class="rail-card__title" type="button" data-preview="${i}">${escapeHtml(r.title)}</button>`;
      return `
      <article class="rail-card" data-rek="${i}">
        ${posterHtml}
        <div class="rail-card__body">
          ${titleHtml}
          <span class="rail-card__meta">${r.type === 'series' ? 'Series' : 'Film'}${r.year != null ? ` · ${r.year}` : ''}</span>
          ${action.kind === 'archive'
            ? '<button class="btn btn--ghost tambah-owned" type="button" disabled>Sudah di arsip</button>'
            : `<button class="btn rail-card__plus" type="button" data-arsip="${i}">+ Arsipkan</button>`}
        </div>
      </article>`;
    }).join('')}</div>`;
    section.hidden = false;
    attachPosterGlow(section);
    enhanceRail(rail.querySelector('.rail'));
    const markOwned = (i, archiveId) => {
      const r = found[i];
      if (archiveId) owned.set(ownedKey(r.type, r.tmdb_id), archiveId);
      const card = rail.querySelector(`[data-rek="${i}"]`);
      const btn = card?.querySelector('[data-arsip]');
      if (btn) btn.outerHTML = '<button class="btn btn--ghost tambah-owned" type="button" disabled>Sudah di arsip</button>';
      if (archiveId && card) {
        card.querySelectorAll('[data-preview]').forEach((el) => {
          const link = document.createElement('a');
          link.className = el.className;
          link.href = `detail.html?id=${archiveId}`;
          link.innerHTML = el.innerHTML;
          el.replaceWith(link);
        });
      }
    };
    rail.querySelectorAll('[data-preview]').forEach((el) => {
      el.addEventListener('click', () => {
        const i = Number(el.dataset.preview);
        openTitlePreview(found[i], { onArchived: (t) => markOwned(i, t?.id) });
      });
    });
    rail.querySelectorAll('[data-arsip]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const i = Number(btn.dataset.arsip);
        const r = found[i];
        btn.disabled = true;
        const metadata = await fetchMetadata(invoke, r.tmdb_id, r.type);
        if (!metadata) { btn.disabled = false; showUndoToast('Gagal mengambil data judul.'); return; }
        const { title, error: addError } = await addTitle({ ...metadata, status: 'mau_ditonton' });
        if (addError && addError !== 'duplicate') {
          btn.disabled = false;
          showUndoToast('Gagal mengarsipkan judul.');
          return;
        }
        playArchive();
        markOwned(i, title?.id);
        showUndoToast(`"${r.title}" masuk arsip sebagai Mau ditonton.`, {
          duration: 7000,
          actions: title?.id ? [
            { label: 'Sedang ditonton', onClick: () => updateTitle(title.id, { status: 'sedang_ditonton' }).then(() => showUndoToast('Status diubah: Sedang ditonton.')).catch(() => showUndoToast('Gagal mengubah status.')) },
            { label: 'Selesai', onClick: () => updateTitle(title.id, { status: 'selesai', finished_on: localDateString() }).then(() => showUndoToast('Status diubah: Selesai.')).catch(() => showUndoToast('Gagal mengubah status.')) },
          ] : [],
        });
      });
    });
  })().catch(() => {});
}
