import { getTitle, updateTitle, deleteTitle } from '../titles.js';
import { getProfile } from '../profile.js';
import { supabase } from '../supabase.js';
import { ensureAvailability } from '../availability.js';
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
const KIND_LABEL = { subscription: 'Langganan', rent: 'Sewa', buy: 'Beli', free: 'Gratis' };
const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function options(values, selected) {
  return values
    .map(
      ([value, label]) =>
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
 * Panel "Tersedia di {negara}": putih solid, teks hitam.
 * @param {HTMLElement} el
 * @param {import('../types.js').Availability|null} availability
 * @param {string} country
 * @param {string|null} updatedAt
 */
function renderAvailability(el, availability, country, updatedAt) {
  const heading = `<h2>Tersedia di ${escapeHtml(countryName(country))}</h2>`;
  const platforms = availability?.platforms ?? [];
  const body = platforms.length
    ? `<ul class="avail-list">${platforms
        .map(
          (p) =>
            `<li class="avail-item"><span class="avail-name">${escapeHtml(p.name)}</span><span class="mono avail-kind">${escapeHtml(
              KIND_LABEL[p.kind] ?? p.kind
            )}</span></li>`
        )
        .join('')}</ul>`
    : '<p class="muted">Belum ada info ketersediaan</p>';
  const updated = updatedAt ? '<p class="mono avail-updated">Diperbarui hari ini</p>' : '';

  el.innerHTML = heading + body + updated;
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
  const poster = escapeHtml(posterSrc(t));
  const year = t.year == null ? '' : `<span>${t.year}</span>`;
  const type = `<span class="meta-tag">${escapeHtml(TYPE_LABEL[t.type] ?? t.type)}</span>`;
  const genres = (t.genres ?? []).map((g) => `<span class="meta-tag">${escapeHtml(genreLabel(g))}</span>`).join('');
  const overview = t.overview
    ? `<p>${escapeHtml(t.overview)}</p>`
    : '<p class="muted">Tanpa sinopsis</p>';

  main.innerHTML = `
    <div class="scroll-progress" id="scroll-progress" aria-hidden="true"><span class="scroll-progress__fill" id="scroll-progress-fill"></span></div>
    <div class="backdrop" aria-hidden="true">
      <img class="backdrop__img" src="${poster}" alt="">
      <span class="backdrop__overlay"></span>
      <span class="backdrop__grain"></span>
    </div>
    <div class="page-head">
      <a class="btn btn--ghost" href="koleksi.html">← Koleksi</a>
    </div>
    <div class="detail">
      <div class="detail__side">
        <img class="detail__poster" src="${poster}" alt="${name}">
        <div class="detail__rating-big">
          <span class="detail__rating-big-value" id="rating-big-value">${t.rating == null ? '–' : t.rating}</span>
          <span class="detail__rating-big-label mono">dari 10 · rating kamu</span>
        </div>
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

        <div class="row">
          <button class="btn" id="save" type="button">Simpan</button>
          <button class="btn btn--ghost" id="delete" type="button">Hapus</button>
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

  // Garis progres scroll putih vertikal (kiri). Hormati reduced-motion.
  const bar = main.querySelector('#scroll-progress-fill');
  if (bar) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const update = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      const pct = max > 0 ? (doc.scrollTop / max) * 100 : 0;
      bar.style.height = `${pct}%`;
    };
    if (reduce) {
      bar.style.height = '0%';
    } else {
      update();
      window.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', update, { passive: true });
    }
  }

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
}
