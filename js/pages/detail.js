import { getTitle, updateTitle, deleteTitle } from '../titles.js';
import { getProfile } from '../profile.js';
import { supabase } from '../supabase.js';
import { ensureAvailability } from '../availability.js';
import { ensureScores } from '../scores.js';
import { fetchMetadata } from '../search.js';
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
import { playProjectorClick } from '../ui/sound.js';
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
const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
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
    <div class="detail ticket" aria-hidden="true"><div class="detail__side">
      <div class="skeleton skel-line" style="width:120px;min-height:56px"></div>
      <div class="skeleton skel-score-row"></div><div class="skeleton skel-score-row"></div>
      <div class="skeleton skel-score-row"></div><div class="skeleton skel-score-row"></div>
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
  const year = t.year == null ? '' : `<span>${t.year}</span>`;
  const type = `<span class="chip chip--accent">${escapeHtml(TYPE_LABEL[t.type] ?? t.type)}</span>`;
  const genres = (t.genres ?? []).map((g) => `<span class="chip">${escapeHtml(genreLabel(g))}</span>`).join('');
  const overviewLong = (t.overview ?? '').length > 280;
  const overview = t.overview
    ? `<div class="overview-fold${overviewLong ? '' : ' is-open'}" id="overview-fold">
        <p class="overview-fold__text">${escapeHtml(t.overview)}</p>
        ${overviewLong ? '<button class="overview-fold__toggle" id="overview-toggle" type="button" aria-expanded="false">Baca selengkapnya</button>' : ''}
      </div>`
    : '<p class="muted">Tanpa sinopsis</p>';

  const [stampLabel, stampCls] = STATUS_STAMP[t.status] ?? [t.status, ''];
  main.innerHTML = `
    <div class="page-head">
      <div><p class="eyebrow">Detail arsip</p></div>
      <div class="share-row">
        <button class="btn btn--ghost" id="focus-btn" type="button" aria-pressed="false">Fokus</button>
        <button class="btn btn--ghost" id="share-btn" type="button">Bagikan kartu</button>
        <a class="btn btn--ghost" href="koleksi.html">← Koleksi</a>
      </div>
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
          <div class="detail__meta">${year}${type}${genres}</div>
          ${overview}
          <p class="detail-hero__progress" id="hero-progress">${t.type === 'series' ? escapeHtml(formatProgress(t)) : ''}</p>
        </div>
      </div>
    </section>
    <div class="detail ticket">
      <div class="detail__side">
        <div class="detail__rating-big">
          <span class="detail__rating-big-value" id="rating-big-value">${t.rating == null ? '–' : t.rating}</span>
          <span class="detail__rating-big-label">dari 10 · rating kamu</span>
        </div>
        <section id="scores" class="scores" hidden></section>
        <section id="availability" class="detail__avail"></section>
      </div>
      <div class="stack">

        <div class="field">
          <span>Status</span>
          <div class="filter-chips" id="status-chips" role="group" aria-label="Status">
            ${STATUS_OPTIONS.map(([value, label]) =>
              `<button class="filter-chip" type="button" data-status="${value}" aria-pressed="${t.status === value}">${escapeHtml(label)}</button>`
            ).join('')}
          </div>
        </div>

        <div class="field">
          <span>Rating</span>
          <div class="stars" role="group" aria-label="Rating bintang">
            ${STARS.map((n) =>
              `<button class="star" type="button" data-star="${n}" aria-pressed="${t.rating != null && t.rating >= n * 2}" aria-label="${n} dari 5 bintang">★</button>`
            ).join('')}
            <span class="muted" id="star-label">${t.rating == null ? 'Belum dinilai' : `${t.rating}/10`}</span>
          </div>
          <div class="rating-pills" role="group" aria-label="Rating angka">
            ${RATINGS.map((n) =>
              `<button class="rating-pill" type="button" data-rating="${n}" aria-pressed="${t.rating === n}">${n}</button>`
            ).join('')}
            <button class="btn btn--ghost btn--pill" type="button" id="no-rating" aria-pressed="${t.rating == null}">Tanpa rating</button>
          </div>
        </div>

        <div class="field">
          <label for="notes">Catatan</label>
          <textarea class="textarea" id="notes" placeholder="Tulis kesanmu, tersimpan otomatis…">${escapeHtml(t.notes ?? '')}</textarea>
          <span class="notes-status" id="notes-status" role="status" aria-live="polite"></span>
        </div>

        ${
          t.type === 'series'
            ? `<div class="stack">
                <div class="row detail__progress">
                  <div class="field">
                    <label for="season">Season</label>
                    <div class="stepper">
                      <button type="button" data-step="season:-1" aria-label="Kurangi season">−</button>
                      <input class="input" id="season" type="number" min="0" inputmode="numeric" value="${t.current_season ?? ''}">
                      <button type="button" data-step="season:1" aria-label="Tambah season">+</button>
                    </div>
                  </div>
                  <div class="field">
                    <label for="episode">Episode</label>
                    <div class="stepper">
                      <button type="button" data-step="episode:-1" aria-label="Kurangi episode">−</button>
                      <input class="input" id="episode" type="number" min="0" inputmode="numeric" value="${t.current_episode ?? ''}">
                      <button type="button" data-step="episode:1" aria-label="Tambah episode">+</button>
                    </div>
                  </div>
                  ${t.total_seasons == null ? '' : `<span class="muted">dari ${t.total_seasons} season</span>`}
                </div>
                <button class="btn detail__plus" type="button" id="plus-episode">+1 episode</button>
              </div>`
            : ''
        }

        <div class="ticket__perf" aria-hidden="true"></div>
        <div class="row">
          <button class="btn" id="save" type="button">Simpan</button>
          <button class="btn btn--danger" id="delete" type="button">Hapus</button>
          <span class="toast" id="toast" role="status" aria-live="polite" hidden></span>
        </div>
      </div>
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

  function syncRating() {
    main.querySelectorAll('[data-rating]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.rating) === rating));
    });
    main.querySelector('#no-rating').setAttribute('aria-pressed', String(rating == null));
    const big = main.querySelector('#rating-big-value');
    if (big) big.textContent = rating == null ? '–' : String(rating);
    main.querySelectorAll('[data-star]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(rating != null && rating >= Number(btn.dataset.star) * 2));
    });
    const label = main.querySelector('#star-label');
    if (label) label.textContent = rating == null ? 'Belum dinilai' : `${rating}/10`;
  }

  main.querySelectorAll('[data-star]').forEach((btn) => {
    const n = Number(btn.dataset.star);
    btn.addEventListener('mouseenter', () => {
      main.querySelectorAll('[data-star]').forEach((b) => {
        b.classList.toggle('is-hover', Number(b.dataset.star) <= n);
      });
    });
    btn.addEventListener('mouseleave', () => {
      main.querySelectorAll('[data-star]').forEach((b) => b.classList.remove('is-hover'));
    });
    btn.addEventListener('focus', () => btn.dispatchEvent(new Event('mouseenter')));
    btn.addEventListener('blur', () => btn.dispatchEvent(new Event('mouseleave')));
    btn.addEventListener('click', () => {
      const value = n * 2;
      rating = rating === value ? null : value;
      syncRating();
    });
  });

  main.querySelectorAll('[data-rating]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = Number(btn.dataset.rating);
      rating = rating === n ? null : n;
      syncRating();
    });
  });

  main.querySelector('#no-rating').addEventListener('click', () => {
    rating = null;
    syncRating();
  });

  function showToast(message, isError) {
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

  main.querySelectorAll('#status-chips [data-status]').forEach((chip) => {
    chip.addEventListener('click', async () => {
      const next = chip.dataset.status;
      if (next === currentStatus) return;
      const prev = currentStatus;
      currentStatus = next;
      syncStatusUi(true);
      if (next === 'selesai' && prev !== 'selesai') {
        celebrateDone(main.querySelector('#status-stamp'));
        playProjectorClick();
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
    });
  });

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
      if (field === 'season') {
        applyProgress({ current_season: stepValue(t.current_season, Number(delta)), current_episode: t.current_episode ?? null });
      } else {
        applyProgress({ current_season: t.current_season ?? null, current_episode: stepValue(t.current_episode, Number(delta)) });
      }
    });
  });
  main.querySelector('#plus-episode')?.addEventListener('click', () => {
    playProjectorClick();
    applyProgress(
      { current_season: t.current_season ?? null, current_episode: stepValue(t.current_episode, 1) },
      { toastUndo: true },
    );
  });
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
      const stampEl = main.querySelector('#status-stamp');
      if (stampEl) {
        const [label, cls] = STATUS_STAMP[t.status] ?? [t.status, ''];
        stampEl.textContent = label;
        stampEl.className = `stamp ${cls}`;
      }
      showToast('Tersimpan', false);
      if (t.status === 'selesai' && prevSavedStatus !== 'selesai') {
        celebrateDone(main.querySelector('#status-stamp'));
        playProjectorClick();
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
      location.href = 'koleksi.html';
    } catch (err) {
      delBtn.disabled = false;
      if (redirect && handleAuthError(err, redirect)) return;
      showToast('Gagal menghapus', true);
    }
  });

  // Backdrop hero dari TMDB details; gagal/manual = ambient poster tetap tampil.
  if (t.tmdb_id != null) {
    fetchMetadata((name, body) => supabase.functions.invoke(name, { body }), t.tmdb_id, t.type)
      .then((meta) => {
        if (!meta?.backdrop_url) return;
        const hero = main.querySelector('#detail-hero');
        const ambient = hero?.querySelector('.detail-hero__ambient img');
        if (ambient) {
          ambient.src = meta.backdrop_url;
          hero.classList.add('has-backdrop');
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
