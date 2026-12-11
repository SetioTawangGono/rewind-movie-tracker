import { supabase } from '../supabase.js';
import { addTitle, listTitles } from '../titles.js';
import { fetchDetails } from '../search.js';
import { ensureScores } from '../scores.js';
import { ensureAvailability } from '../availability.js';
import { getProfile } from '../profile.js';
import { escapeHtml } from '../logic/escape.js';
import { posterSrc } from '../logic/poster.js';
import { genreLabel } from '../logic/genres.js';
import { cleanOverview, overviewForDisplay } from '../logic/overview.js';
import { formatRuntimeID } from '../logic/scores.js';
import { ownedByTmdb, ownedKey, PREVIEW_STATUS_OPTIONS, isPreviewStatus } from '../logic/preview.js';
import { renderScores, renderAvailability, heroScoresHtml, countryName } from './detail-panels.js';
import { enhanceRail } from '../rail.js';
import { showUndoToast } from './toast.js';
import { playArchive, playChip, playError } from './sound.js';
import { localDateString } from '../logic/status.js';

const TYPE_LABEL = { film: 'Film', series: 'Series' };
const invoke = (name, body) => supabase.functions.invoke(name, { body });

let openState = null;

// Cache pratinjau per judul per sesi: buka-tutup judul yang sama tidak
// memukul TMDB/MDBList/ketersediaan berulang kali.
const previewCache = new Map();
const PREVIEW_CACHE_MS = 10 * 60_000;

function castHtml(extras, type) {
  const cast = Array.isArray(extras?.cast) ? extras.cast : [];
  if (!extras?.director && !cast.length) return '';
  const director = extras.director
    ? `<p class="detail-director"><span>${type === 'series' ? 'Kreator' : 'Sutradara'}</span> <b>${escapeHtml(extras.director)}</b></p>`
    : '';
  const cards = cast.map((person) => `
    <article class="cast-card" role="listitem">
      ${person.profile_url
        ? `<img src="${escapeHtml(person.profile_url)}" alt="" loading="lazy">`
        : `<span class="cast-card__initial" aria-hidden="true">${escapeHtml((person.name ?? '').trim().charAt(0) || '?')}</span>`}
      <span class="cast-card__name">${escapeHtml(person.name)}</span>
      ${person.character ? `<span class="cast-card__char">${escapeHtml(person.character)}</span>` : ''}
    </article>`).join('');
  return `<section class="detail-block preview__block">
    <p class="eyebrow">Sutradara &amp; pemeran</p>${director}
    ${cast.length ? `<div class="cast-rail" role="list" aria-label="Pemeran">${cards}</div>` : ''}
  </section>`;
}

function trailerHtml(extras, title) {
  if (!extras?.trailer_key) return '';
  const label = extras.trailer_official ? 'Trailer resmi' : 'Trailer';
  return `<section class="detail-block preview__block">
    <p class="eyebrow">${label}</p>
    <div class="trailer" data-preview-trailer>
      <button class="trailer__facade" type="button" aria-label="Putar ${label.toLowerCase()} ${escapeHtml(title)} di YouTube">
        <img src="https://i.ytimg.com/vi/${escapeHtml(extras.trailer_key)}/hqdefault.jpg" alt="" loading="lazy">
        <span class="trailer__play" aria-hidden="true">▶</span>
        <span class="trailer__label">Tonton trailer</span>
      </button>
    </div>
  </section>`;
}

/**
 * Pratinjau detail judul TMDB yang BELUM diarsip: sinopsis, skor dunia luar,
 * pemeran, trailer, ketersediaan legal, dan tombol Arsipkan. Sengaja TANPA
 * rating bintang, catatan, stepper progres, dan chip status arsip; itu semua
 * hanya ada di halaman detail setelah judul masuk arsip.
 *
 * @param {{tmdb_id: number, type: 'film'|'series', title: string, year?: number|null, poster_url?: string|null, overview?: string|null}} result
 * @param {object} [opts]
 * @param {string|null} [opts.archiveId] bila ternyata sudah di arsip
 * @param {boolean} [opts.requireLogin] landing publik: arsipkan = daftar dulu
 * @param {(title: object|null) => void} [opts.onArchived] sesudah arsip sukses/duplikat
 * @param {object} [opts.previewData] data siap pakai (harness QA), lewati jaringan
 * @returns {{close: () => void}}
 */
export function openTitlePreview(result, opts = {}) {
  openState?.close();

  const lastFocus = document.activeElement;
  const prevOverflow = document.body.style.overflow;
  let selectedStatus = 'mau_ditonton';
  let metadata = opts.previewData?.metadata ?? null;
  let archiveId = opts.archiveId ?? null;
  let closed = false;
  let archiving = false;

  const backdrop = document.createElement('div');
  backdrop.className = 'preview-backdrop';
  backdrop.innerHTML = `
    <div class="preview" role="dialog" aria-modal="true" aria-label="Pratinjau ${escapeHtml(result.title)}">
      <button class="preview__close" type="button" aria-label="Tutup pratinjau">✕</button>
      <div class="preview__scroll">
        <section class="preview__hero">
          <div class="preview__ambient" aria-hidden="true"><img src="${escapeHtml(posterSrc(result))}" alt=""></div>
          <div class="preview__scrim" aria-hidden="true"></div>
          <div class="preview__hero-inner">
            <span class="preview__poster"><img src="${escapeHtml(posterSrc(result))}" alt="Poster ${escapeHtml(result.title)}"></span>
            <div class="preview__hero-body">
              <p class="eyebrow" data-preview-eyebrow>Pratinjau · Belum di arsipmu</p>
              <h2>${escapeHtml(result.title)}</h2>
              <p class="detail-hero__meta" data-preview-meta>${escapeHtml([result.year, TYPE_LABEL[result.type]].filter(Boolean).join(' · '))}</p>
              <div class="hero-scores preview__scores" data-preview-hero-scores hidden></div>
              <div class="preview__actions" data-preview-actions></div>
            </div>
          </div>
        </section>
        <div class="preview__layout">
          <section class="detail-block preview__block">
            <p class="eyebrow">Sinopsis <span class="overview-lang" data-preview-overview-lang hidden>· bahasa Inggris</span></p>
            <p class="preview__overview" data-preview-overview>${cleanOverview(result.overview) ? escapeHtml(cleanOverview(result.overview)) : 'Memuat sinopsis…'}</p>
          </section>
          <div class="preview__panels">
            <section class="scores detail-card" data-preview-scores hidden></section>
            <div class="preview__panel-stack">
              <section class="detail__avail detail-card" data-preview-availability hidden></section>
              <section class="detail-card preview__meta-card" data-preview-meta-card><p class="eyebrow">Ringkasan</p><dl class="preview__meta-list"><div><dt>Tipe</dt><dd>${escapeHtml(TYPE_LABEL[result.type] ?? result.type)}</dd></div>${result.year ? `<div><dt>Tahun</dt><dd>${escapeHtml(String(result.year))}</dd></div>` : ''}</dl></section>
            </div>
          </div>
          <div data-preview-cast></div>
          <div data-preview-trailer-wrap></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(backdrop);
  document.body.style.overflow = 'hidden';

  const dialog = backdrop.querySelector('.preview');
  const actionsEl = backdrop.querySelector('[data-preview-actions]');

  function renderActions() {
    const eyebrow = backdrop.querySelector('[data-preview-eyebrow]');
    if (eyebrow) eyebrow.textContent = archiveId ? 'Pratinjau · Sudah di arsipmu' : 'Pratinjau · Belum di arsipmu';
    if (archiveId) {
      actionsEl.innerHTML = `
        <span class="preview__owned">Sudah di arsip</span>
        <a class="btn" href="detail.html?id=${encodeURIComponent(archiveId)}">Buka detail arsip</a>
        <span class="preview__hint">Rating dan catatanmu ada di detail arsip.</span>`;
      return;
    }
    if (opts.requireLogin) {
      actionsEl.innerHTML = `
        <a class="btn" href="login.html#daftar">Daftar untuk mengarsipkan</a>
        <span class="preview__hint">Rating dan catatan muncul setelah judul masuk arsipmu.</span>`;
      return;
    }
    actionsEl.innerHTML = `
      <div class="filter-chips preview__status" role="group" aria-label="Status awal saat diarsipkan">
        ${PREVIEW_STATUS_OPTIONS.map(([value, label]) =>
          `<button class="filter-chip" type="button" data-preview-status="${value}" aria-pressed="${selectedStatus === value}">${escapeHtml(label)}</button>`
        ).join('')}
      </div>
      <button class="btn preview__archive" type="button" data-preview-archive>+ Arsipkan</button>
      <span class="preview__hint">Rating dan catatan muncul setelah judul masuk arsipmu.</span>`;
    actionsEl.querySelectorAll('[data-preview-status]').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (!isPreviewStatus(chip.dataset.previewStatus)) return;
        selectedStatus = chip.dataset.previewStatus;
        playChip();
        actionsEl.querySelectorAll('[data-preview-status]').forEach((c) =>
          c.setAttribute('aria-pressed', String(c === chip)));
      });
    });
    actionsEl.querySelector('[data-preview-archive]').addEventListener('click', archive);
  }

  async function archive(e) {
    if (archiving) return;
    archiving = true;
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" aria-hidden="true"></span>Mengarsipkan…';
    if (!metadata) {
      const fetched = await fetchDetails(invoke, result.tmdb_id, result.type).catch(() => null);
      metadata = fetched?.metadata ?? null;
    }
    if (!metadata) {
      archiving = false;
      playError();
      showUndoToast('Gagal mengambil data judul.');
      if (!closed) renderActions();
      return;
    }
    const payload = { ...metadata, status: selectedStatus };
    if (selectedStatus === 'selesai') payload.finished_on = localDateString();
    let title; let error;
    try {
      ({ title, error } = await addTitle(payload));
    } catch {
      archiving = false;
      playError();
      showUndoToast('Gagal mengarsipkan judul.');
      if (!closed) renderActions();
      return;
    }
    if (error && error !== 'duplicate') {
      archiving = false;
      playError();
      showUndoToast('Gagal mengarsipkan judul.');
      if (!closed) renderActions();
      return;
    }
    if (error === 'duplicate') {
      // Sudah ada di arsip (mis. ditambah dari permukaan lain): cari id-nya.
      try {
        archiveId = ownedByTmdb(await listTitles()).get(ownedKey(result.type, result.tmdb_id)) ?? null;
      } catch { archiveId = null; }
      archiving = false;
      showUndoToast(`"${result.title}" sudah ada di arsipmu.`);
      opts.onArchived?.(archiveId ? { id: archiveId } : null);
      if (closed) return;
      if (archiveId) {
        renderActions();
        actionsEl.querySelector('a.btn')?.focus();
      } else {
        actionsEl.innerHTML = '<span class="preview__owned">Sudah di arsip</span>';
        backdrop.querySelector('.preview__close')?.focus();
      }
      return;
    }
    archiveId = title.id;
    archiving = false;
    playArchive();
    showUndoToast(`"${result.title}" masuk arsip.`);
    opts.onArchived?.(title);
    // Modal boleh ditutup saat arsip jalan: insert tetap selesai sekali,
    // permukaan asal tetap diperbarui lewat onArchived, tanpa render/fokus
    // ke modal yang sudah hilang.
    if (closed) return;
    renderActions();
    actionsEl.querySelector('a.btn')?.focus();
  }

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeydown, true);
    backdrop.remove();
    document.body.style.overflow = prevOverflow;
    if (openState?.backdrop === backdrop) openState = null;
    lastFocus?.focus?.();
  }

  function onKeydown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusables = [...dialog.querySelectorAll(
      'button:not([disabled]), a[href], input, [tabindex]:not([tabindex="-1"])',
    )].filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector('.preview__close').addEventListener('click', close);
  document.addEventListener('keydown', onKeydown, true);
  openState = { close, backdrop };
  renderActions();
  backdrop.querySelector('.preview__close').focus();

  function applyData({ metadata: meta, extras, scores, availability, country }) {
    if (closed) return;
    if (meta) metadata = meta;
    const shown = meta ?? result;
    if (meta?.backdrop_url) {
      const ambient = backdrop.querySelector('.preview__ambient img');
      ambient.src = meta.backdrop_url;
      backdrop.querySelector('.preview__hero').classList.add('has-backdrop');
    }
    if (meta?.poster_url) {
      backdrop.querySelector('.preview__poster img').src = meta.poster_url;
    }
    const metaParts = [
      shown.year,
      TYPE_LABEL[shown.type] ?? shown.type,
      shown.type === 'series' && shown.total_seasons != null ? `${shown.total_seasons} season` : null,
      shown.type === 'series' && shown.total_episodes != null ? `${shown.total_episodes} episode` : null,
      extras?.runtime_minutes ? `${formatRuntimeID(extras.runtime_minutes)}${shown.type === 'series' ? '/episode' : ''}` : null,
      (shown.genres ?? []).map((g) => genreLabel(g)).join(', ') || null,
    ].filter((part) => part != null && part !== '');
    backdrop.querySelector('[data-preview-meta]').textContent = metaParts.join(' · ');
    const metaRows = [
      ['Tipe', TYPE_LABEL[shown.type] ?? shown.type],
      ['Tahun', shown.year],
      ['Durasi', extras?.runtime_minutes ? `${formatRuntimeID(extras.runtime_minutes)}${shown.type === 'series' ? '/episode' : ''}` : null],
      ['Season', shown.type === 'series' ? shown.total_seasons : null],
      ['Episode', shown.type === 'series' ? shown.total_episodes : null],
      ['Genre', (shown.genres ?? []).map((g) => genreLabel(g)).join(', ') || null],
      [shown.type === 'series' ? 'Kreator' : 'Sutradara', extras?.director],
    ].filter(([, v]) => v != null && v !== '');
    backdrop.querySelector('[data-preview-meta-card]').innerHTML =
      `<p class="eyebrow">Ringkasan</p><dl class="preview__meta-list">${metaRows.map(([k, v]) =>
        `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(String(v))}</dd></div>`).join('')}</dl>`;
    const synopsis = overviewForDisplay(meta ? null : result.overview, meta ?? result);
    backdrop.querySelector('[data-preview-overview]').textContent =
      synopsis.text || 'Tanpa sinopsis dari TMDB.';
    backdrop.querySelector('[data-preview-overview-lang]').hidden = synopsis.lang !== 'en';

    const castWrap = backdrop.querySelector('[data-preview-cast]');
    castWrap.innerHTML = castHtml(extras, shown.type);
    const rail = castWrap.querySelector('.cast-rail');
    if (rail) enhanceRail(rail);

    const trailerWrap = backdrop.querySelector('[data-preview-trailer-wrap]');
    trailerWrap.innerHTML = trailerHtml(extras, shown.title);
    trailerWrap.querySelector('.trailer__facade')?.addEventListener('click', () => {
      trailerWrap.querySelector('[data-preview-trailer]').innerHTML =
        `<iframe src="https://www.youtube-nocookie.com/embed/${escapeHtml(extras.trailer_key)}?autoplay=1&rel=0" title="${extras.trailer_official ? 'Trailer resmi' : 'Trailer'} ${escapeHtml(shown.title)}" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
    });

    if (scores) {
      const heroScores = backdrop.querySelector('[data-preview-hero-scores]');
      const html = heroScoresHtml(scores, null, { mine: false });
      heroScores.innerHTML = html;
      heroScores.hidden = !html;
      renderScores(backdrop.querySelector('[data-preview-scores]'), scores);
    }
    if (availability !== undefined) {
      const el = backdrop.querySelector('[data-preview-availability]');
      el.hidden = false;
      renderAvailability(el, availability, country ?? 'ID', availability?.updated_at ?? null);
    }
  }

  if (opts.previewData) {
    applyData(opts.previewData);
  } else {
    (async () => {
      const country = opts.requireLogin
        ? 'ID'
        : await getProfile().then((p) => p.country || 'ID').catch(() => 'ID');
      const cacheKey = `${result.type}:${result.tmdb_id}:${country}`;
      const cachedPreview = previewCache.get(cacheKey);
      if (cachedPreview && cachedPreview.expiresAt > Date.now()) {
        applyData(cachedPreview.data);
        return;
      }
      const fake = {
        title: result.title, year: result.year ?? null, type: result.type,
        tmdb_id: result.tmdb_id, scores: null, availability: null,
      };
      const [details, scores, availability] = await Promise.all([
        fetchDetails(invoke, result.tmdb_id, result.type).catch(() => ({ metadata: null, extras: null })),
        ensureScores(fake, invoke).catch(() => null),
        ensureAvailability(fake, country, invoke).catch(() => null),
      ]);
      const data = {
        metadata: details.metadata, extras: details.extras, scores, availability, country,
      };
      // Hasil gagal tidak di-cache 10 menit: tanpa metadata jangan cache,
      // parsial (skor/ketersediaan gagal) hanya 1 menit.
      if (data.metadata) {
        const complete = data.scores && data.availability;
        previewCache.set(cacheKey, {
          data,
          expiresAt: Date.now() + (complete ? PREVIEW_CACHE_MS : 60_000),
        });
      }
      applyData(data);
    })().catch(() => {});
  }

  return { close };
}
