import { getTitle, updateTitle, deleteTitle } from '../titles.js';
import { getProfile } from '../profile.js';
import { supabase } from '../supabase.js';
import { ensureAvailability } from '../availability.js';
import { ensureScores } from '../scores.js';
import { fetchDetails } from '../search.js';
import { starClickValue, starState, ratingStarLabel } from '../logic/detail.js';
import { enhanceRail } from '../rail.js';
import { stepValue, parseProgressValue, createOptimisticSaver } from '../logic/progress-step.js';
import { createSerialQueue } from '../logic/mutation.js';
import { formatProgress } from '../logic/progress.js';
import { showUndoToast } from '../ui/toast.js';
import {
  hasAnyScore,
  isScoresStale,
  formatDecimalID,
  formatVotesID,
  formatRuntimeID,
} from '../logic/scores.js';
import { applyStatusChange, localDateString } from '../logic/status.js';
import { posterSrc } from '../logic/poster.js';
import { genreLabel } from '../logic/genres.js';
import { overviewForDisplay } from '../logic/overview.js';
import { escapeHtml } from '../logic/escape.js';
import { handleAuthError } from '../guard.js';
import { createDebouncedAutosave } from '../logic/polish.js';
import { attachPosterGlow } from '../ui/poster-glow.js';
import { celebrateDone } from '../ui/celebrate.js';
import {
  playProjectorClick, playChip, playStar, playStepper,
  playDone, playDelete, playToastSuccess, playError,
} from '../ui/sound.js';
import { openSharePreview } from '../ui/share-card.js';
import { posterTransitionName } from '../logic/polish2.js';
import { renderAvailability, renderScores, heroScoresHtml, countryName } from '../ui/detail-panels.js';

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
const STARS = [1, 2, 3, 4, 5];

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
  // Sinopsis tersimpan bisa kosong (TMDB id-ID belum diterjemahkan saat
  // diarsipkan). Bila kosong dan ada tmdb_id, details TMDB yang memang
  // diambil untuk backdrop/cast mengisi tampilannya (fallback en-US dari
  // backend), tanpa menulis ulang baris arsip.
  function overviewHtml(text, lang) {
    if (!text) return '<p class="muted">Tanpa sinopsis</p>';
    const long = text.length > 280;
    const label = lang === 'en' ? '<span class="overview-lang">· bahasa Inggris</span> ' : '';
    return `<div class="overview-fold${long ? '' : ' is-open'}" id="overview-fold">
        <p class="overview-fold__text">${label}${escapeHtml(text)}</p>
        ${long ? '<button class="overview-fold__toggle" id="overview-toggle" type="button" aria-expanded="false">Baca selengkapnya</button>' : ''}
      </div>`;
  }
  const storedSynopsis = overviewForDisplay(t.overview, null);
  const overview = overviewHtml(storedSynopsis.text, storedSynopsis.lang);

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
          <div id="overview-wrap">${overview}</div>
        </section>
        <section class="detail-block" id="cast-block" hidden>
          <p class="eyebrow">Sutradara &amp; pemeran</p>
          <p class="detail-director" id="director-line" hidden></p>
          <div class="cast-rail" id="cast-rail" role="list" aria-label="Pemeran"></div>
        </section>
        <section class="detail-block" id="trailer-block" hidden>
          <p class="eyebrow" id="trailer-eyebrow">Trailer</p>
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
          <p class="arsip-hint">Setengah bintang = 1 poin, skala 1 sampai 10. <span id="rating-status" role="status" aria-live="polite"></span></p>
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
  let confirmedStatus = t.status;
  let statusSeq = 0;
  // Semua mutasi judul ini satu antrean serial: status, rating, progres,
  // catatan, simpan manual, hapus tidak pernah jalan paralel.
  const mutationQueue = createSerialQueue();
  let deleted = false;
  function mutate(patch) {
    if (deleted) {
      const err = new Error('queue_closed');
      err.code = 'queue_closed';
      return Promise.reject(err);
    }
    return mutationQueue.enqueue(async (ctx) => {
      const data = await updateTitle(t.id, patch, ctx?.signal);
      if (ctx?.isCurrent() && data?.updated_at) t.updated_at = data.updated_at;
      return data;
    });
  }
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
      await openSharePreview(
        { ...t, rating, notes: notesEl.value },
        latestScores,
        {
          onResult: (result) => {
            if (result === 'shared') showToast('Kartu dibagikan', false);
            else if (result === 'downloaded') showToast('Kartu diunduh', false);
            else if (result === 'cancelled') showToast('Berbagi dibatalkan', false);
            else showToast('Gagal membuat kartu', true);
          },
        },
      );
    } catch {
      showToast('Gagal membuat kartu', true);
    } finally {
      btn.disabled = false;
    }
  });

  // Sinopsis lipat 3 baris. Delegasi supaya tetap jalan setelah sinopsis
  // fallback TMDB menggantikan "Tanpa sinopsis".
  main.querySelector('#overview-wrap')?.addEventListener('click', (e) => {
    const toggle = e.target.closest('#overview-toggle');
    if (!toggle) return;
    const fold = main.querySelector('#overview-fold');
    const open = fold.classList.toggle('is-open');
    toggle.textContent = open ? 'Tutup' : 'Baca selengkapnya';
    toggle.setAttribute('aria-expanded', String(open));
  });

  // Catatan auto-save serial: gagal tidak menghapus ketikan baru,
  // tombol Coba lagi benar-benar menyimpan teks saat ini.
  const notesStatus = main.querySelector('#notes-status');
  let savedNotes = t.notes ?? '';
  const notesAutosave = createDebouncedAutosave({
    delay: 800,
    save: async (value) => {
      notesStatus.className = 'notes-status';
      notesStatus.textContent = 'Menyimpan…';
      try {
        await mutate({ notes: value.trim() || null });
        savedNotes = value;
        if (notesEl.value === value) notesStatus.textContent = 'Tersimpan otomatis';
      } catch (err) {
        notesStatus.className = 'notes-status is-error';
        notesStatus.innerHTML = 'Gagal menyimpan. Teks tetap di sini. <button type="button" id="notes-retry">Coba lagi</button>';
        notesStatus.querySelector('#notes-retry')?.addEventListener('click', () => {
          notesAutosave.schedule(notesEl.value);
          notesAutosave.flush().catch(() => {});
        });
        if (redirect && handleAuthError(err, redirect)) return;
      }
    },
  });
  notesEl.addEventListener('input', () => {
    if (deleted) return;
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

  const ratingStatus = main.querySelector('#rating-status');
  const ratingSaver = createOptimisticSaver({
    delay: 250,
    save: async (value) => {
      if (ratingStatus) ratingStatus.textContent = 'Menyimpan…';
      await mutate({ rating: value });
      t.rating = value;
    },
    rollback: (value) => {
      rating = value;
      t.rating = value;
      syncRating();
    },
    onSaved: () => { if (ratingStatus) ratingStatus.textContent = 'Tersimpan otomatis.'; },
    onError: (err) => {
      if (ratingStatus) ratingStatus.textContent = 'Gagal menyimpan rating.';
      if (redirect && handleAuthError(err, redirect)) return;
      showToast('Gagal menyimpan rating. Dikembalikan.', true);
    },
  });
  function setRating(next) {
    if (deleted) return;
    const prev = rating;
    if (next === prev) return;
    rating = next;
    syncRating();
    if (ratingStatus) ratingStatus.textContent = 'Menyimpan…';
    ratingSaver.schedule(next, prev);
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
    btn.addEventListener('focus', () => paintStars(rating ?? n * 2));
    btn.addEventListener('keydown', (e) => {
      // Panah kiri/kanan: nilai ganjil (setengah bintang) bisa keyboard.
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      const base = rating ?? 0;
      const next = e.key === 'Home' ? 1
        : e.key === 'End' ? 10
        : Math.min(10, Math.max(1, base + (e.key === 'ArrowRight' ? 1 : -1)));
      playStar(next);
      setRating(next);
      const target = main.querySelector(`[data-star="${Math.ceil(next / 2)}"]`);
      target?.focus();
      paintStars(next);
    });
    btn.addEventListener('blur', () => paintStars(rating));
    btn.addEventListener('click', (e) => {
      // Keyboard (detail 0) = bintang penuh; klik yang sama lagi = hapus.
      const value = e.detail === 0 ? n * 2 : valueAt(e);
      const next = rating === value ? null : value;
      playStar(next);
      setRating(next);
    });
  });

  main.querySelector('#no-rating').addEventListener('click', () => {
    playStar(null);
    setRating(null);
  });

  function showToast(message, isError) {
    if (isError) playError(); else playToastSuccess();
    toast.hidden = false;
    toast.textContent = message;
    toast.className = `toast ${isError ? 'toast--error' : 'toast--ok'}`;
  }

  function numberOrNull(el) {
    return parseProgressValue(el?.value);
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
    if (deleted || next === currentStatus) return;
    const prev = currentStatus;
    statusSeq += 1;
    const mySeq = statusSeq;
    currentStatus = next;
    syncStatusUi(true);
    if (next === 'selesai' && prev !== 'selesai') {
      celebrateDone(main.querySelector('#status-stamp'));
      playDone();
    }
    try {
      const data = await mutationQueue.enqueue(async (ctx) => {
        const patch = applyStatusChange(t, next, localDateString());
        const saved = await updateTitle(t.id, patch, ctx?.signal);
        if (saved?.updated_at) t.updated_at = saved.updated_at;
        return saved;
      });
      confirmedStatus = data.status;
      t.status = data.status;
      t.finished_on = data.finished_on ?? t.finished_on;
      if (mySeq === statusSeq) {
        currentStatus = data.status;
        syncStatusUi(false);
      }
    } catch (err) {
      if (mySeq !== statusSeq) return;
      currentStatus = confirmedStatus;
      t.status = confirmedStatus;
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
    save: (patch) => mutate(patch),
    rollback: (patch) => { Object.assign(t, patch); syncProgressUi(); },
    onError: (err) => {
      if (redirect && handleAuthError(err, redirect)) return;
      showToast('Gagal menyimpan progres. Dikembalikan.', true);
    },
  });
  function applyProgress(next, { toastUndo = false } = {}) {
    if (deleted) return;
    const prev = { current_season: t.current_season ?? null, current_episode: t.current_episode ?? null };
    Object.assign(t, next);
    syncProgressUi();
    progressSaver.schedule({ ...next }, prev);
    if (toastUndo) {
      showUndoToast(`Episode ${next.current_episode} ditandai`, {
        onUndo: () => {
          Object.assign(t, prev);
          syncProgressUi();
          // undoTo membatalkan yang belum terkirim atau mengantre sesudah
          // request yang sedang jalan; gagal = saver rollback ke `next`.
          progressSaver.undoTo({ ...prev }, { ...next });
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
      if (seasonEl) seasonEl.value = numberOrNull(seasonEl) ?? '';
      if (episodeEl) episodeEl.value = numberOrNull(episodeEl) ?? '';
      applyProgress({
        current_season: numberOrNull(seasonEl),
        current_episode: numberOrNull(episodeEl),
      });
    });
  });

  main.querySelector('#save').addEventListener('click', async (e) => {
    const saveBtn = e.currentTarget;
    if (deleted || saveBtn.disabled) return;
    const prevSavedStatus = t.status;
    saveBtn.disabled = true;
    const saveLabel = saveBtn.innerHTML;
    saveBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span>Menyimpan…';
    try {
      await progressSaver.flush();
      await ratingSaver.flush();
      await notesAutosave.flush();
      if (deleted) return;
      // Patch diambil SETELAH flush: nilai rollback/perubahan selama
      // flush adalah nilai terakhir yang benar, bukan tangkapan basi.
      const nextStatus = currentStatus;
      const patch = {
        status: nextStatus,
        rating,
        notes: notesEl.value.trim() || null,
        current_season: numberOrNull(seasonEl),
        current_episode: numberOrNull(episodeEl),
      };
      if (nextStatus !== t.status) {
        Object.assign(patch, applyStatusChange(t, nextStatus, localDateString()));
      }
      const savedTitle = await mutate(patch);
      Object.assign(t, savedTitle);
      savedNotes = notesEl.value;
      currentStatus = t.status;
      confirmedStatus = t.status;
      rating = t.rating;
      syncRating();
      syncStatusUi(false);
      showToast('Tersimpan', false);
      if (t.status === 'selesai' && prevSavedStatus !== 'selesai') {
        celebrateDone(main.querySelector('#status-stamp'));
        playDone();
      }
    } catch (err) {
      if (err?.code === 'queue_closed') return;
      if (redirect && handleAuthError(err, redirect)) return;
      showToast('Gagal menyimpan', true);
    } finally {
      saveBtn.disabled = deleted;
      saveBtn.innerHTML = saveLabel;
    }
  });

  main.querySelector('#delete').addEventListener('click', async (e) => {
    if (!confirm('Hapus judul ini?')) return;
    const delBtn = e.currentTarget;
    delBtn.disabled = true;
    // Hapus adalah barrier: batalkan autosave tertunda dan tutup antrean
    // supaya tidak ada update yang enqueue sesudah baris terhapus.
    deleted = true;
    const pendingProgress = progressSaver.cancelPending();
    const pendingRating = ratingSaver.cancelPending();
    const pendingNotes = notesAutosave.cancel();
    try {
      await mutationQueue.enqueueBarrier((ctx) => deleteTitle(t.id, ctx?.signal));
      playDelete();
      setTimeout(() => { location.href = 'koleksi.html'; }, 200);
    } catch (err) {
      deleted = false;
      mutationQueue.reopen();
      // Hapus gagal: pulihkan autosave tertunda yang tadi dibatalkan,
      // jangan hilang diam-diam.
      progressSaver.restorePending(pendingProgress);
      ratingSaver.restorePending(pendingRating);
      notesAutosave.restore(pendingNotes);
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
        const synopsis = overviewForDisplay(t.overview, meta);
        if (synopsis.text && !storedSynopsis.text) {
          const wrap = main.querySelector('#overview-wrap');
          if (wrap) wrap.innerHTML = overviewHtml(synopsis.text, synopsis.lang);
        }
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
          const trailerLabel = extras.trailer_official ? 'Trailer resmi' : 'Trailer';
          main.querySelector('#trailer-eyebrow').textContent = trailerLabel;
          const trailer = main.querySelector('#trailer');
          trailer.innerHTML = `
            <button class="trailer__facade" type="button" aria-label="Putar ${trailerLabel.toLowerCase()} di YouTube">
              <img src="https://i.ytimg.com/vi/${escapeHtml(extras.trailer_key)}/hqdefault.jpg" alt="" loading="lazy">
              <span class="trailer__play" aria-hidden="true">▶</span>
              <span class="trailer__label">Tonton trailer</span>
            </button>`;
          block.hidden = false;
          trailer.querySelector('.trailer__facade').addEventListener('click', () => {
            trailer.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${escapeHtml(extras.trailer_key)}?autoplay=1&rel=0" title="${trailerLabel} ${name}" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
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
        (titleId, patch) => mutate(patch)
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
      (titleId, patch) => mutate(patch)
    );
    const updatedAt = result?.updated_at
      ?? t.availability_updated_at
      ?? (result && result !== cached ? new Date().toISOString() : null);
    renderAvailability(availabilityEl, result, country, updatedAt);
  }

  await scoresPromise;
}
