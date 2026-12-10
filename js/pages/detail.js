import { getTitle, updateTitle, deleteTitle } from '../titles.js';
import { getProfile } from '../profile.js';
import { supabase } from '../supabase.js';
import { ensureAvailability } from '../availability.js';
import { ensureScores } from '../scores.js';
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

function options(values, selected) {
  return values
    .map(([value, label]) =>
      `<option value="${value}"${value === selected ? ' selected' : ''}>${escapeHtml(label)}</option>`
    )
    .join('');
}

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

  main.innerHTML = '<div class="loading" role="status"><span class="spinner"></span>Memuat detail…</div>';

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
  const overview = t.overview
    ? `<p>${escapeHtml(t.overview)}</p>`
    : '<p class="muted">Tanpa sinopsis</p>';

  const [stampLabel, stampCls] = STATUS_STAMP[t.status] ?? [t.status, ''];
  main.innerHTML = `
    <div class="page-head">
      <div><p class="eyebrow">Detail arsip</p></div>
      <a class="btn btn--ghost" href="koleksi.html">← Koleksi</a>
    </div>
    <div class="detail ticket">
      <div class="detail__side">
        <span class="clip" style="display:block;width:100%">
          <img class="detail__poster" src="${escapeHtml(posterSrc(t))}" alt="${name}">
          <span class="clip__cap" style="display:block">${escapeHtml(TYPE_LABEL[t.type] ?? t.type)}${t.year == null ? '' : ` · ${t.year}`}</span>
        </span>
        <span class="stamp ${stampCls}" id="status-stamp">${escapeHtml(stampLabel)}</span>
        <div class="detail__rating-big">
          <span class="detail__rating-big-value" id="rating-big-value">${t.rating == null ? '–' : t.rating}</span>
          <span class="detail__rating-big-label">dari 10 · rating kamu</span>
        </div>
        <section id="scores" class="scores" hidden></section>
        <section id="availability" class="detail__avail"></section>
      </div>
      <div class="stack">
        <h1>${name}</h1>
        <div class="detail__meta">${year}${type}${genres}</div>
        ${overview}

        <div class="field">
          <label for="status">Status</label>
          <select class="select" id="status">${options(STATUS_OPTIONS, t.status)}</select>
        </div>

        <div class="field">
          <span>Rating</span>
          <div class="rating-pills" role="group" aria-label="Rating">
            ${RATINGS.map(
              (n) =>
                `<button class="rating-pill" type="button" data-rating="${n}" aria-pressed="${
                  t.rating === n
                }">${n}</button>`
            ).join('')}
            <button class="btn btn--ghost btn--pill" type="button" id="no-rating" aria-pressed="${
              t.rating == null
            }">Tanpa rating</button>
          </div>
        </div>

        <div class="field">
          <label for="notes">Catatan</label>
          <textarea class="textarea" id="notes">${escapeHtml(t.notes ?? '')}</textarea>
        </div>

        ${
          t.type === 'series'
            ? `<div class="row detail__progress">
                <div class="field">
                  <label for="season">Season</label>
                  <input class="input" id="season" type="number" min="0" value="${t.current_season ?? ''}">
                </div>
                <div class="field">
                  <label for="episode">Episode</label>
                  <input class="input" id="episode" type="number" min="0" value="${t.current_episode ?? ''}">
                </div>
                ${t.total_seasons == null ? '' : `<span class="muted">dari ${t.total_seasons} season</span>`}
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

  const statusEl = main.querySelector('#status');
  const notesEl = main.querySelector('#notes');
  const seasonEl = main.querySelector('#season');
  const episodeEl = main.querySelector('#episode');
  const toast = main.querySelector('#toast');

  let rating = t.rating;

  function syncRating() {
    main.querySelectorAll('[data-rating]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.rating) === rating));
    });
    main.querySelector('#no-rating').setAttribute('aria-pressed', String(rating == null));
    const big = main.querySelector('#rating-big-value');
    if (big) big.textContent = rating == null ? '–' : String(rating);
  }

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

  main.querySelector('#save').addEventListener('click', async (e) => {
    const saveBtn = e.currentTarget;
    if (saveBtn.disabled) return;
    const nextStatus = statusEl.value;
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

    saveBtn.disabled = true;
    try {
      t = await updateTitle(t.id, patch);
      const stampEl = main.querySelector('#status-stamp');
      if (stampEl) {
        const [label, cls] = STATUS_STAMP[t.status] ?? [t.status, ''];
        stampEl.textContent = label;
        stampEl.className = `stamp ${cls}`;
      }
      showToast('Tersimpan', false);
    } catch (err) {
      if (redirect && handleAuthError(err, redirect)) return;
      showToast('Gagal menyimpan', true);
    } finally {
      saveBtn.disabled = false;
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

  // Panel skor jalan paralel dengan ketersediaan; gagal = sembunyi diam-diam.
  const scoresEl = main.querySelector('#scores');
  const scoresPromise = (async () => {
    try {
      if (hasAnyScore(t.scores) && !isScoresStale(t, new Date())) {
        renderScores(scoresEl, t.scores);
        return;
      }
      scoresEl.hidden = false;
      scoresEl.innerHTML = `
        <p class="eyebrow">Penilaian dunia luar</p>
        <h2>Skor lengkap</h2>
        <div class="loading" role="status"><span class="spinner"></span>Mengumpulkan skor…</div>`;
      const scores = await ensureScores(
        t,
        (functionName, body) => supabase.functions.invoke(functionName, { body }),
        new Date(),
        (titleId, patch) => updateTitle(titleId, patch)
      );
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
      <div class="loading" role="status"><span class="spinner"></span>Memeriksa ketersediaan…</div>`;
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
