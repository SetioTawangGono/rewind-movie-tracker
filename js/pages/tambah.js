import { supabase } from '../supabase.js';
import { addTitle } from '../titles.js';
import { runSearch, fetchMetadata, errorMessage } from '../search.js';
import { escapeHtml } from '../logic/escape.js';
import { posterSrc } from '../logic/poster.js';

const invoke = (name, body) => supabase.functions.invoke(name, { body });

/**
 * Isi halaman Tambah judul: pencarian TMDB dan form manual.
 * @param {HTMLElement} main
 * @param {(url: string) => void} [redirect]
 */
export function initTambah(main, redirect) {
  main.innerHTML = `
    <div class="page-head"><div><p class="eyebrow">Judul baru</p><h1>Tambah judul</h1></div></div>
    <div class="stack">
      <input class="input" id="q" type="search" placeholder="Cari film atau series..." aria-label="Cari film atau series">
      <div id="msg" role="status" aria-live="polite"></div>
      <div class="tambah-grid">
        <section>
          <h2>Hasil pencarian</h2>
          <div id="results" class="stack"></div>
        </section>
        <div class="stack">
          <a class="tambah-manual-link" id="manual-link" href="#manual-form">Tidak ketemu? Isi manual</a>
          <section class="card ticket">
          <form id="manual-form" class="stack">
            <div class="segment" id="manual-type" role="group" aria-label="Tipe">
              <button class="segment__item" type="button" data-type="film" aria-pressed="true">Film</button>
              <button class="segment__item" type="button" data-type="series" aria-pressed="false">Series</button>
            </div>
            <div class="field">
              <label for="m-title">Judul</label>
              <input class="input" id="m-title" name="title" required>
            </div>
            <div class="field">
              <label for="m-year">Tahun</label>
              <input class="input" id="m-year" name="year" type="number" inputmode="numeric">
            </div>
            <div class="field">
              <label for="m-poster">Tautan poster</label>
              <input class="input" id="m-poster" name="poster_url" type="url">
            </div>
            <div class="field">
              <label for="m-overview">Sinopsis</label>
              <textarea class="textarea" id="m-overview" name="overview"></textarea>
            </div>
            <div class="field">
              <label for="m-genre">Genre</label>
              <input class="input" id="m-genre" name="genres" placeholder="Pisahkan dengan koma">
            </div>
            <button class="btn" type="submit">Simpan</button>
            <p class="form-error" id="manual-error" role="alert"></p>
          </form>
          </section>
        </div>
      </div>
      <p class="muted">Data dari TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    </div>
  `;

  const q = main.querySelector('#q');
  const msg = main.querySelector('#msg');
  const results = main.querySelector('#results');
  const form = main.querySelector('#manual-form');
  const manualError = main.querySelector('#manual-error');
  let manualType = 'film';
  let seq = 0;
  let timer;

  function showMessage(text, kind) {
    msg.innerHTML = `<div class="toast toast--${kind}">${escapeHtml(text)}</div>`;
  }

  function renderResults(found) {
    if (!found.length) {
      results.innerHTML = '<p class="muted">Tidak ada hasil.</p>';
      return;
    }
    results.innerHTML = found.map((r, i) => `
      <article class="card card--raised tambah-result">
        <img class="tambah-result__img" src="${escapeHtml(posterSrc(r))}" alt="" loading="lazy">
        <div class="tambah-result__body">
          <div class="tambah-result__title">${escapeHtml(r.title)}</div>
          <div class="tambah-result__meta">
            ${r.year != null ? `<span>${escapeHtml(r.year)}</span>` : ''}
            <span class="chip">${r.type === 'series' ? 'Series' : 'Film'}</span>
          </div>
        </div>
        <button class="btn btn--ghost" type="button" data-i="${i}">Tambah</button>
      </article>
    `).join('');

    results.querySelectorAll('button[data-i]').forEach((btn) => {
      btn.addEventListener('click', () => addFromSearch(found[Number(btn.dataset.i)], btn));
    });
  }

  async function addFromSearch(r, btn) {
    btn.disabled = true;
    const metadata = await fetchMetadata(invoke, r.tmdb_id, r.type);
    if (!metadata) {
      showMessage(errorMessage('upstream'), 'error');
      btn.disabled = false;
      return;
    }
    const { error } = await addTitle({ ...metadata, status: 'mau_ditonton' });
    if (error) {
      showMessage(errorMessage(error), error === 'duplicate' ? 'ok' : 'error');
      if (error !== 'duplicate') btn.disabled = false;
      return;
    }
    showMessage('Ditambahkan ke koleksi', 'ok');
  }

  async function doSearch(raw) {
    const query = raw.trim();
    const mine = ++seq;
    if (!query) {
      results.innerHTML = '';
      msg.innerHTML = '';
      return;
    }
    results.innerHTML = '<div class="loading" role="status"><span class="spinner"></span>Mencari…</div>';
    const { results: found, error } = await runSearch(invoke, query);
    if (mine !== seq) return;
    if (error === 'unauthorized') {
      if (redirect) redirect('login.html');
      return;
    }
    if (error) {
      results.innerHTML = '';
      showMessage(errorMessage(error), 'error');
      return;
    }
    msg.innerHTML = '';
    renderResults(found);
  }

  q.addEventListener('input', () => {
    seq += 1;
    clearTimeout(timer);
    timer = setTimeout(() => doSearch(q.value), 400);
  });

  main.querySelectorAll('#manual-type .segment__item').forEach((btn) => {
    btn.addEventListener('click', () => {
      manualType = btn.dataset.type;
      main.querySelectorAll('#manual-type .segment__item').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
    });
  });

  main.querySelector('#manual-link').addEventListener('click', (e) => {
    e.preventDefault();
    main.querySelector('#m-title').focus();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    const title = f.title.value.trim();
    if (!title) {
      f.title.focus();
      return;
    }
    manualError.textContent = '';
    const year = Number(f.year.value);
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    let result;
    try {
      result = await addTitle({
        type: manualType,
        title,
        year: Number.isInteger(year) && year > 0 ? year : null,
        poster_url: f.poster_url.value.trim() || null,
        overview: f.overview.value.trim() || null,
        genres: f.genres.value.split(',').map((g) => g.trim()).filter(Boolean),
        status: 'mau_ditonton',
      });
    } finally {
      submit.disabled = false;
    }
    const { error } = result;
    if (error) {
      manualError.textContent = errorMessage(error);
      return;
    }
    manualError.textContent = '';
    form.reset();
    manualType = 'film';
    main.querySelectorAll('#manual-type .segment__item').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.type === 'film'));
    });
    showMessage('Ditambahkan ke koleksi', 'ok');
  });
}
