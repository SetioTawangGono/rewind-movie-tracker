import { getTitle, updateTitle, deleteTitle } from '../titles.js';
import { getProfile } from '../profile.js';
import { supabase } from '../supabase.js';
import { ensureAvailability } from '../availability.js';
import { ensureScores } from '../scores.js';
import { fetchDetails } from '../search.js';
import { starClickValue, starState, ratingStarLabel } from '../logic/detail.js';
import { enhanceRail } from '../rail.js';
import { stepValue, createOptimisticSaver } from '../logic/progress-step.js';
import { formatProgress } from '../logic/progress.js';
import { showUndoToast } from '../ui/toast.js';
import {
  hasAnyScore,
  isScoresStale,
  formatDecimalID,
  formatVotesID,
  formatRuntimeID,
} from '../logic/scores.js';
import { applyStatusChange } from '../logic/status.js';
import { posterSrc } from '../logic/poster.js';
import { genreLabel } from '../logic/genres.js';
import { escapeHtml } from '../logic/escape.js';
import { handleAuthError } from '../guard.js';
import { createDebouncedAutosave } from '../logic/polish.js';
import { attachPosterGlow } from '../ui/poster-glow.js';
import { celebrateDone } from '../ui/celebrate.js';
import {
  playProjectorClick, playChip, playStar, playStepper,
  playDone, playDelete, playToastSuccess, playError,
} from '../ui/sound.js';
import { shareOrDownloadCard } from '../ui/share-card.js';
import { posterTransitionName } from '../logic/polish2.js';

const STATUS_OPTIONS = [
  ['mau_ditonton', 'Mau ditonton'],
  ['sedang_ditonton', 'Sedang ditonton'],
  ['selesai', 'Selesai'],
  ['dihentikan', 'Dihentikan'],
];

const TYPE_LABEL = { film: 'Film', series: 'Series' };
const STATUS_STAMP = {
  mau_ditonton: ['MAU', 'stamp--plan'],
  sedang_ditonton: ['JALAN', ''],
  selesai: ['TAMAT', 'stamp--done'],
  dihentikan: ['STOP', 'stamp--dropped'],
};
const KIND_LABEL = { subscription: 'Langganan', rent: 'Sewa', buy: 'Beli', free: 'Gratis' };
const STARS = [1, 2, 3, 4, 5];

function countryName(code) {
  try {
    return new Intl.DisplayNames(['id'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}

/**
 * @param {HTMLElement} el
 * @param {import('../types.js').Availability|null} availability
 * @param {string} country
 * @param {string|null} updatedAt
 */
function renderAvailability(el, availability, country, updatedAt) {
  const heading = `<h2>Tersedia di ${escapeHtml(countryName(country))}</h2>`;
  const platforms = availability?.platforms ?? [];
  const body = platforms.length
    ? `<div class="row detail__platforms">${platforms
        .map(
          (p) =>
            `<span class="chip chip--accent">${escapeHtml(p.name)} · ${escapeHtml(
              KIND_LABEL[p.kind] ?? p.kind
            )}</span>`
        )
        .join('')}</div>`
    : '<p class="muted">Belum ada info ketersediaan</p>';
  const updated = updatedAt ? '<p class="muted">Diperbarui hari ini</p>' : '';

  el.innerHTML = heading + body + updated;
}

function scoreRow(source, detail, valueHtml, url) {
  const label = url
    ? `<a class="scores__src" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source)} ↗</a>`
    : `<span class="scores__src">${escapeHtml(source)}</span>`;
  const det = detail ? `<p class="scores__det">${escapeHtml(detail)}</p>` : '';
  return `<div class="scores__row"><div>${label}${det}</div><p class="scores__value">${valueHtml}</p></div>`;
}

/**
 * Panel Skor Lengkap: baris sumber yang kosong hilang satu-satu,
 * semua kosong berarti panel sembunyi diam-diam.
 * @param {HTMLElement} el
 * @param {import('../types.js').Scores|null} scores
 */
function renderScores(el, scores) {
  if (!hasAnyScore(scores)) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }

  const rows = [];
  const { imdb, rottenTomatoes: rt, metacritic: mc, letterboxd: lb } = scores;

  if (imdb) {
    const parts = [];
    if (imdb.votes != null) parts.push(`${formatVotesID(imdb.votes)} vote`);
    if (imdb.runtimeMinutes != null) parts.push(formatRuntimeID(imdb.runtimeMinutes));
    rows.push(
      scoreRow('IMDb', parts.filter(Boolean).join(' · '), `${formatDecimalID(imdb.rating)}<small>/10</small>`, imdb.url),
    );
  }

  if (rt) {
    const parts = [];
    if (rt.tomatometer != null && rt.audienceScore != null) {
      parts.push(`Audience Score ${formatDecimalID(rt.audienceScore, 0)}%`);
    }
    if (rt.criticReviewCount != null) parts.push(`${formatVotesID(rt.criticReviewCount)} ulasan kritikus`);
    const value = rt.tomatometer ?? rt.audienceScore;
    const detail = rt.tomatometer == null ? ['Audience Score', ...parts].join(' · ') : parts.join(' · ');
    rows.push(scoreRow('Rotten Tomatoes', detail, `${formatDecimalID(value, 0)}<small>%</small>`, rt.url));
  }

  if (mc) {
    const parts = [];
    if (mc.metascore != null && mc.userScore != null) {
      parts.push(`Skor pengguna ${formatDecimalID(mc.userScore)}/10`);
    }
    if (mc.sentiment) parts.push(mc.sentiment);
    if (mc.metascore != null) {
      rows.push(scoreRow('Metacritic', parts.join(' · '), `${formatDecimalID(mc.metascore, 0)}<small>/100</small>`, mc.url));
    } else if (mc.userScore != null) {
      rows.push(scoreRow('Metacritic', ['Skor pengguna', ...parts].join(' · '), `${formatDecimalID(mc.userScore)}<small>/10</small>`, mc.url));
    }
  }

  if (lb) {
    const detail = lb.ratingCount != null ? `${formatVotesID(lb.ratingCount)} penilaian komunitas` : 'Rating komunitas film';
    rows.push(scoreRow('Letterboxd', detail, `${formatDecimalID(lb.rating)}<small>/5</small>`, lb.url));
  }

  const quote = rt?.consensus
    ? `<blockquote class="scores__quote"><p>“${escapeHtml(rt.consensus)}”</p><cite>— Konsensus kritikus, Rotten Tomatoes</cite></blockquote>`
    : '';

  el.hidden = false;
  el.innerHTML = `<p class="eyebrow">Penilaian dunia luar</p><h2>Skor lengkap</h2>${rows.join('')}${quote}`;
}

/** Baris skor ringkas di hero: rating kamu + dunia luar, yang kosong hilang. */
function heroScoresHtml(scores, rating) {
  const items = [];
  items.push(`<span class="hero-score hero-score--mine"><small>Rating kamu</small><b id="hero-rating-value">${rating == null ? '–' : rating}<i>/10</i></b></span>`);
  if (scores?.imdb) items.push(`<span class="hero-score"><small>IMDb</small><b>${formatDecimalID(scores.imdb.rating)}<i>/10</i></b></span>`);
  const rt = scores?.rottenTomatoes;
  if (rt && (rt.tomatometer ?? rt.audienceScore) != null) {
    items.push(`<span class="hero-score"><small>Rotten Tomatoes</small><b>${formatDecimalID(rt.tomatometer ?? rt.audienceScore, 0)}<i>%</i></b></span>`);
  }
  if (scores?.metacritic?.metascore != null) items.push(`<span class="hero-score"><small>Metacritic</small><b>${formatDecimalID(scores.metacritic.metascore, 0)}<i>/100</i></b></span>`);
  if (scores?.letterboxd) items.push(`<span class="hero-score"><small>Letterboxd</small><b>${formatDecimalID(scores.letterboxd.rating)}<i>/5</i></b></span>`);
  return items.join('');
}

/**
 * Isi halaman Detail untuk judul dari `?id=`.
 * @param {HTMLElement} main
 * @param {(url: string) => void} [redirect]
 */
export async function initDetail(main, redirect) {
  const id = new URLSearchParams(location.search).get('id');

  main.innerHTML = `<div role="status" aria-label="Memuat detail">
    <div class="skeleton skel-detail-hero"><div class="skel-detail-inner">
      <div class="skeleton skel-detail-poster"></div>
      <div class="skel-stack">
        <div class="skeleton skel-line" style="width:180px"></div>
        <div class="skeleton skel-title"></div>
        <div class="skeleton skel-line" style="width:70%"></div>
        <div class="skeleton skel-line skel-line--short"></div>
      </div>
    </div></div>
    <div class="detail-layout" aria-hidden="true"><div class="skel-stack">
      <div class="skeleton skel-line" style="width:120px"></div>
      <div class="skeleton skel-row"></div><div class="skeleton skel-row"></div>
      <div class="skeleton skel-score-row"></div>
    </div><div class="skel-stack">
      <div class="skeleton skel-row"></div><div class="skeleton skel-row"></div>
      <div class="skeleton skel-row"></div><div class="skeleton skel-btn"></div>
    </div></div></div>`;

  let t;
  try {
    t = id ? await getTitle(id) : null;
  } catch (err) {
    if (redirect && handleAuthError(err, redirect)) return;
    main.innerHTML = `
      <div class="empty">
        <p>Gagal memuat judul.</p>
        <a class="btn" href="koleksi.html">Kembali ke Koleksi</a>
      </div>`;
    return;
  }

  if (!t) {
    main.innerHTML = `
      <div class="empty">
        <p>Judul tidak ditemukan</p>
        <a class="btn" href="koleksi.html">Kembali ke Koleksi</a>
      </div>`;
    return;
  }

  let country = 'ID';
  try {
    country = (await getProfile()).country || 'ID';
  } catch {
    // Tetap tampilkan halaman; bagian ketersediaan memakai negara bawaan.
  }

  const name = escapeHtml(t.title);
  const metaParts = [
    t.year,
    TYPE_LABEL[t.type] ?? t.type,
    t.type === 'series' && t.total_seasons != null ? `${t.total_seasons} season` : null,
    (t.genres ?? []).map((g) => genreLabel(g)).join(', ') || null,
  ].filter((part) => part != null && part !== '');
  const overviewLong = (t.overview ?? '').length > 280;
  const overview = t.overview
    ? `<div class="overview-fold${overviewLong ? '' : ' is-open'}" id="overview-fold">
        <p class="overview-fold__text">${escapeHtml(t.overview)}</p>
        ${overviewLong ? '<button class="overview-fold__toggle" id="overview-toggle" type="button" aria-expanded="false">Baca selengkapnya</button>' : ''}
      </div>`
    : '<p class="muted">Tanpa sinopsis</p>';

  const [stampLabel, stampCls] = STATUS_STAMP[t.status] ?? [t.status, ''];
  main.innerHTML = `
    <div class="page-head detail-head">
      <p class="eyebrow">Detail arsip</p>
      <a class="btn btn--ghost" href="koleksi.html">← Koleksi</a>
    </div>
    <button class="btn focus-exit" id="focus-exit" type="button">Keluar fokus</button>
    <section class="detail-hero" id="detail-hero">
      <div class="detail-hero__ambient" aria-hidden="true"><img src="${escapeHtml(posterSrc(t))}" alt=""></div>
      <div class="detail-hero__scrim" aria-hidden="true"></div>
      <div class="detail-hero__inner">
        <span class="detail-hero__poster">
          <img class="detail__poster" src="${escapeHtml(posterSrc(t))}" alt="${name}" style="view-transition-name:${posterTransitionName(t.id)}">
          <span class="stamp ${stampCls}" id="status-stamp">${escapeHtml(stampLabel)}</span>
        </span>
        <div class="detail-hero__body">
          <p class="eyebrow">${escapeHtml(TYPE_LABEL[t.type] ?? t.type)}${t.year == null ? '' : ` · ${t.year}`}</p>
          <h1>${name}</h1>
          <p class="detail-hero__meta">${metaParts.map((part) => escapeHtml(String(part))).join(' · ')}<span id="meta-runtime"></span></p>
          <div class="hero-scores" id="hero-scores">${heroScoresHtml(t.scores ?? null, t.rating)}</div>
          <p class="detail-hero__progress" id="hero-progress">${t.type === 'series' ? escapeHtml(formatProgress(t)) : ''}</p>
          <div class="detail-hero__actions">
            ${t.type === 'series'
              ? '<button class="btn js-plus-episode" type="button">+1 episode</button>'
              : `<button class="btn" id="hero-done" type="button" ${t.status === 'selesai' ? 'disabled' : ''}>${t.status === 'selesai' ? 'Sudah tamat' : 'Tandai selesai'}</button>`}
            <button class="btn btn--ghost" id="share-btn" type="button">Bagikan kartu</button>
            <button class="btn btn--ghost" id="focus-btn" type="button" aria-pressed="false">Fokus</button>
          </div>
        </div>
      </div>
    </section>

    <div class="detail-layout">
      <div class="detail-main stack stack--lg">
        <section class="detail-block">
          <p class="eyebrow">Sinopsis</p>
          ${overview}
        </section>
        <section class="detail-block" id="cast-block" hidden>
          <p class="eyebrow">Sutradara &amp; pemeran</p>
          <p class="detail-director" id="director-line" hidden></p>
          <div class="cast-rail" id="cast-rail" role="list" aria-label="Pemeran"></div>
        </section>
        <section class="detail-block" id="trailer-block" hidden>
          <p class="eyebrow">Trailer resmi</p>
          <div class="trailer" id="trailer"></div>
        </section>
      </div>

      <aside class="arsip-panel" aria-label="Arsipku">
        <div class="arsip-panel__head">
          <p class="eyebrow">Arsipku</p>
          <span class="arsip-panel__no">${escapeHtml(TYPE_LABEL[t.type] ?? t.type)}${t.year == null ? '' : ` · ${t.year}`}</span>
        </div>

        <div class="arsip-group">
          <div class="arsip-group__head"><span>Status</span></div>
          <div class="filter-chips arsip-status" id="status-chips" role="group" aria-label="Status">
            ${STATUS_OPTIONS.map(([value, label]) =>
              `<button class="filter-chip" type="button" data-status="${value}" aria-pressed="${t.status === value}">${escapeHtml(label)}</button>`
            ).join('')}
          </div>
        </div>

        <div class="arsip-group">
          <div class="arsip-group__head">
            <span>Rating kamu</span>
            <span class="arsip-rating__value" id="star-label">${escapeHtml(ratingStarLabel(t.rating) ?? 'Belum dinilai')}</span>
          </div>
          <div class="arsip-rating">
            <div class="stars" role="group" aria-label="Rating skala 10, klik separuh bintang untuk nilai ganjil">
              ${STARS.map((n) =>
                `<button class="star" type="button" data-star="${n}" data-state="${starState(t.rating, n)}" aria-pressed="${starState(t.rating, n) !== 'empty'}" aria-label="Nilai ${n * 2 - 1} atau ${n * 2} dari 10, separuh kiri ${n * 2 - 1}">★</button>`
              ).join('')}
            </div>
            <button class="stars__clear" type="button" id="no-rating" aria-pressed="${t.rating == null}">Tanpa rating</button>
          </div>
          <p class="arsip-hint">Setengah bintang = 1 poin, skala 1 sampai 10.</p>
        </div>

        ${
          t.type === 'series'
            ? `<div class="arsip-group">
                <div class="arsip-group__head">
                  <span>Progres</span>
                  ${t.total_seasons == null ? '' : `<span class="arsip-group__meta">dari ${t.total_seasons} season</span>`}
                </div>
                <div class="arsip-progress">
                  <div class="field">
                    <label for="season">Season</label>
                    <div class="stepper">
                      <button type="button" data-step="season:-1" aria-label="Kurangi season">−</button>
                      <input class="input" id="season" type="number" min="0" inputmode="numeric" value="${t.current_season ?? ''}" placeholder="0">
                      <button type="button" data-step="season:1" aria-label="Tambah season">+</button>
                    </div>
                  </div>
                  <div class="field">
                    <label for="episode">Episode</label>
                    <div class="stepper">
                      <button type="button" data-step="episode:-1" aria-label="Kurangi episode">−</button>
                      <input class="input" id="episode" type="number" min="0" inputmode="numeric" value="${t.current_episode ?? ''}" placeholder="0">
                      <button type="button" data-step="episode:1" aria-label="Tambah episode">+</button>
                    </div>
                  </div>
                </div>
                <button class="btn detail__plus js-plus-episode" type="button">+1 episode</button>
              </div>`
            : ''
        }

        <div class="arsip-group">
          <div class="arsip-group__head">
            <label for="notes">Catatan</label>
            <span class="notes-status" id="notes-status" role="status" aria-live="polite"></span>
          </div>
          <textarea class="textarea" id="notes" placeholder="Tulis kesanmu, tersimpan otomatis…">${escapeHtml(t.notes ?? '')}</textarea>
        </div>

        <div class="arsip-panel__foot">
          <button class="btn" id="save" type="button">Simpan</button>
          <button class="btn btn--danger" id="delete" type="button">Hapus</button>
          <span class="toast" id="toast" role="status" aria-live="polite" hidden></span>
        </div>
      </aside>
    </div>

    <div class="detail-bottom">
      <section id="scores" class="scores detail-card" hidden></section>
      <section id="availability" class="detail__avail detail-card"></section>
    </div>
  `;

  let currentStatus = t.status;
  const notesEl = main.querySelector('#notes');
  const seasonEl = main.querySelector('#season');
  const episodeEl = main.querySelector('#episode');
  const toast = main.querySelector('#toast');
  attachPosterGlow(main);

  // Mode fokus: backdrop + poster + judul + panel skor saja.
  const focusBtn = main.querySelector('#focus-btn');
  function setFocus(on) {
    document.body.classList.toggle('focus-mode', on);
    focusBtn?.setAttribute('aria-pressed', String(on));
    if (on) window.scrollTo(0, 0);
  }
  focusBtn?.addEventListener('click', () => setFocus(!document.body.classList.contains('focus-mode')));
  main.querySelector('#focus-exit')?.addEventListener('click', () => setFocus(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('focus-mode')) setFocus(false);
  });

  // Kartu arsip yang bisa dibagikan (PNG 1080x1350).
  let latestScores = t.scores ?? null;
  main.querySelector('#share-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const result = await shareOrDownloadCard({ ...t, rating, notes: notesEl.value }, latestScores);
      showToast(result === 'shared' ? 'Kartu dibagikan' : 'Kartu diunduh', false);
    } catch {
      showToast('Gagal membuat kartu', true);
    } finally {
      btn.disabled = false;
    }
  });

  // Sinopsis lipat 3 baris.
  const overviewToggle = main.querySelector('#overview-toggle');
  overviewToggle?.addEventListener('click', () => {
    const fold = main.querySelector('#overview-fold');
    const open = fold.classList.toggle('is-open');
    overviewToggle.textContent = open ? 'Tutup' : 'Baca selengkapnya';
    overviewToggle.setAttribute('aria-expanded', String(open));
  });

  // Catatan auto-save: debounce 800ms, indikator status, rollback bila gagal.
  const notesStatus = main.querySelector('#notes-status');
  let savedNotes = t.notes ?? '';
  const notesAutosave = createDebouncedAutosave({
    delay: 800,
    save: async (value) => {
      notesStatus.className = 'notes-status';
      notesStatus.textContent = 'Menyimpan…';
      try {
        t = await updateTitle(t.id, { notes: value.trim() || null });
        savedNotes = value;
        notesStatus.textContent = 'Tersimpan otomatis';
      } catch (err) {
        notesEl.value = savedNotes;
        notesStatus.className = 'notes-status is-error';
        notesStatus.innerHTML = 'Gagal menyimpan, teks dikembalikan. <button type="button" id="notes-retry">Coba lagi</button>';
        notesStatus.querySelector('#notes-retry')?.addEventListener('click', () => {
          notesEl.focus();
          notesStatus.textContent = '';
        });
        if (redirect && handleAuthError(err, redirect)) return;
      }
    },
  });
  notesEl.addEventListener('input', () => {
    notesStatus.className = 'notes-status';
    notesStatus.textContent = 'Mengetik…';
    notesAutosave.schedule(notesEl.value);
  });

  let rating = t.rating;

  function paintStars(value) {
    main.querySelectorAll('[data-star]').forEach((btn) => {
      const state = starState(value, Number(btn.dataset.star));
      btn.dataset.state = state;
      btn.setAttribute('aria-pressed', String(state !== 'empty'));
    });
    const label = main.querySelector('#star-label');
    if (label) label.textContent = ratingStarLabel(value) ?? 'Belum dinilai';
  }

  function syncRating() {
    paintStars(rating);
    main.querySelector('#no-rating').setAttribute('aria-pressed', String(rating == null));
    const heroValue = main.querySelector('#hero-rating-value');
    if (heroValue) heroValue.innerHTML = `${rating == null ? '–' : rating}<i>/10</i>`;
  }

  main.querySelectorAll('[data-star]').forEach((btn) => {
    const n = Number(btn.dataset.star);
    const valueAt = (e) => {
      const rect = btn.getBoundingClientRect();
      const fraction = rect.width ? (e.clientX - rect.left) / rect.width : 1;
      return starClickValue(n, fraction);
    };
    btn.addEventListener('mousemove', (e) => paintStars(valueAt(e)));
    btn.addEventListener('mouseleave', () => paintStars(rating));
    btn.addEventListener('focus', () => paintStars(n * 2));
    btn.addEventListener('blur', () => paintStars(rating));
    btn.addEventListener('click', (e) => {
      // Keyboard (detail 0) = bintang penuh; klik yang sama lagi = hapus.
      const value = e.detail === 0 ? n * 2 : valueAt(e);
      rating = rating === value ? null : value;
      playStar(rating);
      syncRating();
    });
  });

  main.querySelector('#no-rating').addEventListener('click', () => {
    rating = null;
    playStar(null);
    syncRating();
  });

  function showToast(message, isError) {
    if (isError) playError(); else playToastSuccess();
    toast.hidden = false;
    toast.textContent = message;
    toast.className = `toast ${isError ? 'toast--error' : 'toast--ok'}`;
  }

  function numberOrNull(el) {
    if (!el || el.value === '') return null;
    const n = Number(el.value);
    return Number.isFinite(n) ? n : null;
  }

  function syncStatusUi(pop = false) {
    const heroDone = main.querySelector('#hero-done');
    if (heroDone) {
      heroDone.disabled = currentStatus === 'selesai';
      heroDone.textContent = currentStatus === 'selesai' ? 'Sudah tamat' : 'Tandai selesai';
    }
    main.querySelectorAll('#status-chips [data-status]').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(chip.dataset.status === currentStatus));
    });
    const stampEl = main.querySelector('#status-stamp');
    if (stampEl) {
      const [label, cls] = STATUS_STAMP[currentStatus] ?? [currentStatus, ''];
      stampEl.textContent = label;
      stampEl.className = `stamp ${cls}${pop ? ' stamp--pop' : ''}`;
    }
  }

  async function changeStatus(next) {
    if (next === currentStatus) return;
    const prev = currentStatus;
    currentStatus = next;
    syncStatusUi(true);
    if (next === 'selesai' && prev !== 'selesai') {
      celebrateDone(main.querySelector('#status-stamp'));
      playDone();
    }
    try {
      const patch = applyStatusChange(t, next, new Date().toISOString().slice(0, 10));
      t = await updateTitle(t.id, patch);
      currentStatus = t.status;
      syncStatusUi(false);
    } catch (err) {
      currentStatus = prev;
      syncStatusUi(false);
      if (redirect && handleAuthError(err, redirect)) return;
      showToast('Gagal mengganti status', true);
    }
  }
  main.querySelectorAll('#status-chips [data-status]').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (chip.dataset.status !== 'selesai' || currentStatus === 'selesai') playChip();
      changeStatus(chip.dataset.status);
    });
  });
  main.querySelector('#hero-done')?.addEventListener('click', () => changeStatus('selesai'));

  // Stepper + +1 episode: optimistic, debounce, rollback, toast Urungkan.
  const heroProgress = main.querySelector('#hero-progress');
  function syncProgressUi() {
    if (seasonEl) seasonEl.value = t.current_season ?? '';
    if (episodeEl) episodeEl.value = t.current_episode ?? '';
    if (heroProgress) heroProgress.textContent = formatProgress(t);
  }
  const progressSaver = createOptimisticSaver({
    save: (patch) => updateTitle(t.id, patch),
    rollback: (patch) => { Object.assign(t, patch); syncProgressUi(); },
    onError: (err) => {
      if (redirect && handleAuthError(err, redirect)) return;
      showToast('Gagal menyimpan progres. Dikembalikan.', true);
    },
  });
  function applyProgress(next, { toastUndo = false } = {}) {
    const prev = { current_season: t.current_season ?? null, current_episode: t.current_episode ?? null };
    Object.assign(t, next);
    syncProgressUi();
    progressSaver.schedule({ ...next }, prev);
    if (toastUndo) {
      showUndoToast(`Episode ${next.current_episode} ditandai`, {
        onUndo: () => {
          const wasPending = progressSaver.cancelPending();
          Object.assign(t, prev);
          syncProgressUi();
          if (!wasPending) {
            updateTitle(t.id, prev).catch(() => {
              Object.assign(t, next);
              syncProgressUi();
              showUndoToast('Gagal mengurungkan.');
            });
          }
        },
      });
    }
  }
  main.querySelectorAll('[data-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [field, delta] = btn.dataset.step.split(':');
      playStepper(Number(delta));
      if (field === 'season') {
        applyProgress({ current_season: stepValue(t.current_season, Number(delta)), current_episode: t.current_episode ?? null });
      } else {
        applyProgress({ current_season: t.current_season ?? null, current_episode: stepValue(t.current_episode, Number(delta)) });
      }
    });
  });
  main.querySelectorAll('.js-plus-episode').forEach((btn) => btn.addEventListener('click', () => {
    playProjectorClick();
    applyProgress(
      { current_season: t.current_season ?? null, current_episode: stepValue(t.current_episode, 1) },
      { toastUndo: true },
    );
  }));
  [seasonEl, episodeEl].forEach((el) => {
    el?.addEventListener('change', () => {
      applyProgress({
        current_season: numberOrNull(seasonEl),
        current_episode: numberOrNull(episodeEl),
      });
    });
  });

  main.querySelector('#save').addEventListener('click', async (e) => {
    const saveBtn = e.currentTarget;
    if (saveBtn.disabled) return;
    const nextStatus = currentStatus;
    const patch = {
      status: nextStatus,
      rating,
      notes: notesEl.value.trim() || null,
      current_season: numberOrNull(seasonEl),
      current_episode: numberOrNull(episodeEl),
    };
    if (nextStatus !== t.status) {
      Object.assign(patch, applyStatusChange(t, nextStatus, new Date().toISOString().slice(0, 10)));
    }

    const prevSavedStatus = t.status;
    saveBtn.disabled = true;
    const saveLabel = saveBtn.innerHTML;
    saveBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span>Menyimpan…';
    try {
      await progressSaver.flush();
      await notesAutosave.flush();
      patch.notes = notesEl.value.trim() || null;
      t = await updateTitle(t.id, patch);
      savedNotes = notesEl.value;
      currentStatus = t.status;
      syncStatusUi(false);
      showToast('Tersimpan', false);
      if (t.status === 'selesai' && prevSavedStatus !== 'selesai') {
        celebrateDone(main.querySelector('#status-stamp'));
        playDone();
      }
    } catch (err) {
      if (redirect && handleAuthError(err, redirect)) return;
      showToast('Gagal menyimpan', true);
    } finally {
      saveBtn.disabled = false;
      saveBtn.innerHTML = saveLabel;
    }
  });

  main.querySelector('#delete').addEventListener('click', async (e) => {
    if (!confirm('Hapus judul ini?')) return;
    const delBtn = e.currentTarget;
    delBtn.disabled = true;
    try {
      await deleteTitle(t.id);
      playDelete();
      setTimeout(() => { location.href = 'koleksi.html'; }, 200);
    } catch (err) {
      delBtn.disabled = false;
      if (redirect && handleAuthError(err, redirect)) return;
      showToast('Gagal menghapus', true);
    }
  });

  // Backdrop + cast/sutradara/trailer dari TMDB details (extras).
  // Function live lama tanpa extras: bagian itu sembunyi, halaman tetap utuh.
  if (t.tmdb_id != null) {
    fetchDetails((name, body) => supabase.functions.invoke(name, { body }), t.tmdb_id, t.type)
      .then(({ metadata: meta, extras }) => {
        if (meta?.backdrop_url) {
          const hero = main.querySelector('#detail-hero');
          const ambient = hero?.querySelector('.detail-hero__ambient img');
          if (ambient) {
            ambient.src = meta.backdrop_url;
            hero.classList.add('has-backdrop');
          }
        }
        if (!extras) return;
        if (extras.runtime_minutes) {
          const runtimeEl = main.querySelector('#meta-runtime');
          if (runtimeEl) runtimeEl.textContent = ` · ${formatRuntimeID(extras.runtime_minutes)}${t.type === 'series' ? '/episode' : ''}`;
        }
        const cast = Array.isArray(extras.cast) ? extras.cast : [];
        if (extras.director || cast.length) {
          const block = main.querySelector('#cast-block');
          if (extras.director) {
            const line = main.querySelector('#director-line');
            line.hidden = false;
            line.innerHTML = `<span>${t.type === 'series' ? 'Kreator' : 'Sutradara'}</span> <b>${escapeHtml(extras.director)}</b>`;
          }
          main.querySelector('#cast-rail').innerHTML = cast.map((person) => `
            <article class="cast-card" role="listitem">
              ${person.profile_url
                ? `<img src="${escapeHtml(person.profile_url)}" alt="" loading="lazy">`
                : `<span class="cast-card__initial" aria-hidden="true">${escapeHtml(person.name.trim().charAt(0) || '?')}</span>`}
              <span class="cast-card__name">${escapeHtml(person.name)}</span>
              ${person.character ? `<span class="cast-card__char">${escapeHtml(person.character)}</span>` : ''}
            </article>`).join('');
          block.hidden = false;
          enhanceRail(main.querySelector('#cast-rail'));
        }
        if (extras.trailer_key) {
          const block = main.querySelector('#trailer-block');
          const trailer = main.querySelector('#trailer');
          trailer.innerHTML = `
            <button class="trailer__facade" type="button" aria-label="Putar trailer resmi di YouTube">
              <img src="https://i.ytimg.com/vi/${escapeHtml(extras.trailer_key)}/hqdefault.jpg" alt="" loading="lazy">
              <span class="trailer__play" aria-hidden="true">▶</span>
              <span class="trailer__label">Tonton trailer</span>
            </button>`;
          block.hidden = false;
          trailer.querySelector('.trailer__facade').addEventListener('click', () => {
            trailer.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${escapeHtml(extras.trailer_key)}?autoplay=1&rel=0" title="Trailer resmi ${name}" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
          });
        }
      })
      .catch(() => {});
  }

  // Panel skor jalan paralel dengan ketersediaan; gagal = sembunyi diam-diam.
  const scoresEl = main.querySelector('#scores');
  const scoresPromise = (async () => {
    try {
      if (hasAnyScore(t.scores) && !isScoresStale(t, new Date())) {
        latestScores = t.scores;
        renderScores(scoresEl, t.scores);
        main.querySelector('#hero-scores').innerHTML = heroScoresHtml(t.scores, rating);
        return;
      }
      scoresEl.hidden = false;
      scoresEl.innerHTML = `
        <p class="eyebrow">Penilaian dunia luar</p>
        <h2>Skor lengkap</h2>
        <div class="skel-stack" role="status" aria-label="Mengumpulkan skor"><div class="skeleton skel-row"></div><div class="skeleton skel-row"></div><div class="skeleton skel-row"></div><div class="skeleton skel-row"></div></div>`;
      const scores = await ensureScores(
        t,
        (functionName, body) => supabase.functions.invoke(functionName, { body }),
        new Date(),
        (titleId, patch) => updateTitle(titleId, patch)
      );
      latestScores = scores;
      renderScores(scoresEl, scores);
      main.querySelector('#hero-scores').innerHTML = heroScoresHtml(scores, rating);
    } catch {
      scoresEl.hidden = true;
      scoresEl.innerHTML = '';
    }
  })();

  const availabilityEl = main.querySelector('#availability');
  if (t.tmdb_id == null) {
    availabilityEl.hidden = true;
  } else {
    availabilityEl.innerHTML = `
      <h2>Tersedia di ${escapeHtml(countryName(country))}</h2>
      <div class="skel-stack" role="status" aria-label="Memeriksa ketersediaan"><div class="skeleton skel-line"></div><div class="skeleton skel-line skel-line--short"></div></div>`;
    const cached = t.availability;
    const result = await ensureAvailability(
      t,
      country,
      (functionName, body) => supabase.functions.invoke(functionName, { body }),
      new Date(),
      (titleId, patch) => updateTitle(titleId, patch)
    );
    const updatedAt =
      t.availability_updated_at ?? (result && result !== cached ? new Date().toISOString() : null);
    renderAvailability(availabilityEl, result, country, updatedAt);
  }

  await scoresPromise;
}
