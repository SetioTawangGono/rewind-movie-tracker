import { supabase } from '../supabase.js';
import { addTitle, listTitles, updateTitle } from '../titles.js';
import { runSearch, runTrending, runRecommendations, fetchMetadata, errorMessage } from '../search.js';
import { pickRecommendationSource, recommendationHeading } from '../logic/saran.js';
import { escapeHtml } from '../logic/escape.js';
import { posterSrc } from '../logic/poster.js';
import { manualPreviewModel } from '../logic/manual-preview.js';
import { validatePosterFile, choosePosterSource, formatFileSize } from '../logic/poster-upload.js';
import { uploadPoster, removePoster } from '../poster-upload.js';
import { emptyStateHtml, mountEmptyPosters } from '../ui/empty.js';
import { attachPosterGlow } from '../ui/poster-glow.js';
import { playArchive, playChip, playError } from '../ui/sound.js';
import { enhanceRail } from '../rail.js';
import { ownedByTmdb, ownedKey, previewAction } from '../logic/preview.js';
import { openTitlePreview } from '../ui/title-preview.js';
import { showUndoToast } from '../ui/toast.js';
import { safePosterUrl } from '../logic/poster.js';
import { localDateString } from '../logic/status.js';

const invoke = (name, body) => supabase.functions.invoke(name, { body });

/**
 * Isi halaman Tambah judul: meja arsip berisi pencarian TMDB besar,
 * saran trending + rekomendasi dari koleksi, dan form manual sekunder.
 * Saran gagal dimuat (mis. function live belum di-deploy ulang) berarti
 * barisnya sembunyi diam-diam; pencarian dan manual tetap jalan.
 * @param {HTMLElement} main
 * @param {(url: string) => void} [redirect]
 */
export function initTambah(main, redirect) {
  main.innerHTML = `
    <div class="page-head page-head--title"><div><p class="eyebrow">Judul baru</p><h1>Mau ngarsip apa <em>hari ini?</em></h1></div></div>
    <div class="stack stack--lg">
      <div class="tambah-search">
        <input class="input tambah-search__input" id="q" type="search" placeholder="Cari film atau series..." aria-label="Cari film atau series">
        <span class="tambah-search__tag" aria-hidden="true">TMDB</span>
      </div>
      <div id="msg" role="status" aria-live="polite"></div>

      <section id="results-wrap" hidden>
        <div class="saran-head"><h2>Hasil pencarian</h2><span class="mono">Dari TMDB</span></div>
        <div id="results" class="stack"></div>
      </section>

      <div id="saran" class="stack stack--lg">
        <section id="saran-trending">
          <div class="saran-head"><h2>Sedang ramai minggu ini</h2><span class="mono">Saran untukmu</span></div>
          <div class="skel-rail" role="status" aria-label="Mengumpulkan saran"><div class="skeleton skel-poster"></div><div class="skeleton skel-poster"></div><div class="skeleton skel-poster"></div><div class="skeleton skel-poster"></div><div class="skeleton skel-poster"></div></div>
        </section>
        <section id="saran-rekomendasi" hidden>
          <div class="saran-head"><h2 id="saran-rekomendasi-judul"></h2><span class="mono">Dari arsipmu</span></div>
          <div class="skel-rail" role="status" aria-label="Mengumpulkan saran"><div class="skeleton skel-poster"></div><div class="skeleton skel-poster"></div><div class="skeleton skel-poster"></div><div class="skeleton skel-poster"></div><div class="skeleton skel-poster"></div></div>
        </section>
      </div>

      <details class="card ticket tambah-manual" id="manual-details">
        <summary id="manual-link">
          <span class="tambah-manual__head">
            <span class="eyebrow">Jalan belakang</span>
            <span class="tambah-manual__title">Isi manual, tetap masuk arsip.</span>
            <span class="tambah-manual__sub">Buat judul yang tidak ketemu di TMDB. Isi sendiri, klipingnya tetap rapi.</span>
          </span>
          <span class="tambah-manual__toggle" aria-hidden="true"></span>
        </summary>
        <form id="manual-form" class="tambah-manual__form">
          <div class="tambah-manual__fields stack">
            <div class="field">
              <span>Tipe</span>
              <div class="segment tambah-manual__segment" id="manual-type" role="group" aria-label="Tipe">
                <button class="segment__item" type="button" data-type="film" aria-pressed="true">Film</button>
                <button class="segment__item" type="button" data-type="series" aria-pressed="false">Series</button>
              </div>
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
              <span id="m-poster-label">Poster</span>
              <div class="tambah-upload" id="poster-drop">
                <input class="tambah-upload__input" id="m-poster-file" type="file"
                  accept="image/jpeg,image/png,image/webp" aria-labelledby="m-poster-label">
                <label class="tambah-upload__zone" for="m-poster-file" id="poster-drop-zone">
                  <span class="tambah-upload__stamp" aria-hidden="true">Tempel poster</span>
                  <span class="tambah-upload__hint">Klik untuk pilih gambar, atau seret file ke sini.
                    JPG, PNG, atau WebP, maksimal 5 MB.</span>
                </label>
                <div class="tambah-upload__picked" id="poster-picked" hidden>
                  <span class="tambah-upload__name" id="poster-picked-name"></span>
                  <button class="btn btn--ghost tambah-upload__remove" type="button" id="poster-remove">Hapus gambar</button>
                </div>
              </div>
              <span class="tambah-upload__or" aria-hidden="true">atau pakai tautan</span>
              <label class="tambah-upload__url-label" for="m-poster">Tautan poster</label>
              <input class="input" id="m-poster" name="poster_url" type="url" placeholder="https://…">
              <span class="tambah-upload__note">Yang terakhir dipilih yang dipakai. File baru diunggah saat kamu menyimpan.</span>
            </div>
            <div class="field">
              <label for="m-overview">Sinopsis</label>
              <textarea class="textarea" id="m-overview" name="overview"></textarea>
              <span class="tambah-manual__count" id="m-overview-count">0 karakter</span>
            </div>
            <div class="field">
              <label for="m-genre">Genre</label>
              <input class="input" id="m-genre" name="genres" placeholder="Pisahkan dengan koma">
            </div>
            <div><button class="btn" type="submit">Arsipkan judul ini</button></div>
            <p class="form-error" id="manual-error" role="alert"></p>
          </div>
          <aside class="tambah-manual__preview" aria-label="Pratinjau kliping">
            <p class="eyebrow">Pratinjau kliping</p>
            <div class="clip tambah-manual__clip">
              <img id="manual-preview-poster" src="img/no-poster.svg" alt="Poster judul yang sedang diisi">
              <span class="stamp stamp--plan tambah-manual__stamp">MAU</span>
              <span class="clip__cap" id="manual-preview-cap">Film</span>
            </div>
            <p class="tambah-manual__preview-title" id="manual-preview-title">Judul arsipmu</p>
            <div class="tambah-manual__genres" id="manual-preview-genres"></div>
            <p class="tambah-manual__preview-overview" id="manual-preview-overview"></p>
          </aside>
        </form>
      </details>
      <p class="muted">Data dari TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    </div>
  `;

  const q = main.querySelector('#q');
  const msg = main.querySelector('#msg');
  const resultsWrap = main.querySelector('#results-wrap');
  const results = main.querySelector('#results');
  const saran = main.querySelector('#saran');
  const form = main.querySelector('#manual-form');
  const manualError = main.querySelector('#manual-error');
  attachPosterGlow(main);
  let manualType = 'film';
  let seq = 0;
  let timer;
  /** type:tmdb_id -> id arsip yang sudah ada di koleksi. */
  let owned = new Map();

  function showMessage(text, kind) {
    if (kind === 'error') playError();
    msg.innerHTML = `<div class="toast toast--${kind}">${escapeHtml(text)}</div>`;
  }

  function ownedButton() {
    return '<button class="btn btn--ghost tambah-owned" type="button" disabled>Sudah di arsip</button>';
  }

  // Klik poster/judul: sudah arsip -> detail arsip, belum -> pratinjau.
  function previewAttrs(r) {
    return `data-preview-tmdb="${r.tmdb_id}" data-preview-type="${r.type}"`;
  }
  function wirePreview(scope, found) {
    scope.querySelectorAll('[data-preview-tmdb]').forEach((el) => {
      el.addEventListener('click', () => {
        const r = found.find((x) => x.tmdb_id === Number(el.dataset.previewTmdb) && x.type === el.dataset.previewType);
        if (r) openTitlePreview(r, { onArchived: (t) => markOwned(r, t?.id) });
      });
    });
  }
  function markOwned(result, archiveId) {
    if (archiveId) owned.set(ownedKey(result.type, result.tmdb_id), archiveId);
    main.querySelectorAll(`[data-card-tmdb="${result.type}:${result.tmdb_id}"]`).forEach((card) => {
      card.querySelectorAll('button[data-i]').forEach((btn) => { btn.outerHTML = ownedButton(); });
      if (archiveId) {
        card.querySelectorAll('[data-preview-tmdb]').forEach((el) => {
          const link = document.createElement('a');
          link.className = el.className;
          link.href = `detail.html?id=${archiveId}`;
          link.innerHTML = el.innerHTML;
          el.replaceWith(link);
        });
      }
    });
  }

  function renderResults(found) {
    if (!found.length) {
      results.innerHTML = emptyStateHtml({
        title: 'Tidak ada hasil',
        text: 'TMDB belum kenal judul itu. Coba ejaan lain, atau isi manual di jalan belakang bawah.',
        poster: 'inception',
      });
      mountEmptyPosters(results);
      return;
    }
    results.innerHTML = found.map((r, i) => {
      const action = previewAction(r, owned);
      const img = `<img class="tambah-result__img" src="${escapeHtml(posterSrc(r))}" alt="" loading="lazy">`;
      const posterHtml = action.kind === 'archive'
        ? `<a class="tambah-result__poster" href="detail.html?id=${escapeHtml(action.id)}" aria-label="Buka detail arsip ${escapeHtml(r.title)}">${img}</a>`
        : `<button class="tambah-result__poster" type="button" ${previewAttrs(r)} aria-label="Pratinjau ${escapeHtml(r.title)}">${img}</button>`;
      const titleHtml = action.kind === 'archive'
        ? `<a class="tambah-result__title" href="detail.html?id=${escapeHtml(action.id)}">${escapeHtml(r.title)}</a>`
        : `<button class="tambah-result__title" type="button" ${previewAttrs(r)}>${escapeHtml(r.title)}</button>`;
      return `
      <article class="card card--raised tambah-result" data-card-tmdb="${r.type}:${r.tmdb_id}">
        ${posterHtml}
        <div class="tambah-result__body">
          <div>${titleHtml}</div>
          <div class="tambah-result__meta">
            ${r.year != null ? `<span>${escapeHtml(r.year)}</span>` : ''}
            <span class="chip">${r.type === 'series' ? 'Series' : 'Film'}</span>
          </div>
        </div>
        ${owned.has(ownedKey(r.type, r.tmdb_id))
          ? ownedButton()
          : `<button class="btn btn--ghost" type="button" data-i="${i}">Tambah</button>`}
      </article>`;
    }).join('');

    wirePreview(results, found);
    results.querySelectorAll('button[data-i]').forEach((btn) => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); addFromSearch(found[Number(btn.dataset.i)], btn); });
    });
  }

  function renderSaran(section, found) {
    if (!found.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    const head = section.querySelector('.saran-head').outerHTML;
    section.innerHTML = `${head}
      <div class="saran-grid">
        ${found.map((r, i) => {
          const action = previewAction(r, owned);
          const clip = `<span class="clip">
              <img src="${escapeHtml(posterSrc(r))}" alt="" loading="lazy" draggable="false">
              <span class="clip__cap">${r.type === 'series' ? 'Series' : 'Film'}${r.year != null ? ` · ${escapeHtml(r.year)}` : ''}</span>
            </span>`;
          const posterHtml = action.kind === 'archive'
            ? `<a class="saran-card__poster" href="detail.html?id=${escapeHtml(action.id)}" aria-label="Buka detail arsip ${escapeHtml(r.title)}">${clip}</a>`
            : `<button class="saran-card__poster" type="button" ${previewAttrs(r)} aria-label="Pratinjau ${escapeHtml(r.title)}">${clip}</button>`;
          const titleHtml = action.kind === 'archive'
            ? `<a class="saran-card__title" href="detail.html?id=${escapeHtml(action.id)}">${escapeHtml(r.title)}</a>`
            : `<button class="saran-card__title" type="button" ${previewAttrs(r)}>${escapeHtml(r.title)}</button>`;
          return `
          <article class="saran-card" data-card-tmdb="${r.type}:${r.tmdb_id}">
            ${posterHtml}
            <div>${titleHtml}</div>
            ${owned.has(ownedKey(r.type, r.tmdb_id))
              ? ownedButton()
              : `<button class="btn saran-card__add" type="button" data-i="${i}">+ Arsipkan</button>`}
          </article>`;
        }).join('')}
      </div>`;
    wirePreview(section, found);
    section.querySelectorAll('button[data-i]').forEach((btn) => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); addFromSearch(found[Number(btn.dataset.i)], btn); });
    });
    enhanceRail(section.querySelector('.saran-grid'));
  }

  async function addFromSearch(r, btn) {
    btn.disabled = true;
    try {
      const metadata = await fetchMetadata(invoke, r.tmdb_id, r.type);
      if (!metadata) {
        showMessage(errorMessage('upstream'), 'error');
        btn.disabled = false;
        return;
      }
      const { title, error } = await addTitle({ ...metadata, status: 'mau_ditonton' });
      if (error) {
        showMessage(errorMessage(error), error === 'duplicate' ? 'ok' : 'error');
        if (error === 'duplicate') {
          markOwned(r, owned.get(ownedKey(r.type, r.tmdb_id)));
          if (btn.isConnected) btn.outerHTML = ownedButton();
        } else {
          btn.disabled = false;
        }
        return;
      }
      playArchive();
      showMessage('Ditambahkan ke koleksi sebagai Mau ditonton', 'ok');
      markOwned(r, title?.id);
      if (btn.isConnected) btn.outerHTML = ownedButton();
      if (title?.id) {
        showUndoToast(`"${r.title}" masuk arsip. Statusnya?`, {
          duration: 7000,
          actions: [
            { label: 'Sedang ditonton', onClick: () => updateTitle(title.id, { status: 'sedang_ditonton' }).then(() => showMessage('Status diubah: Sedang ditonton', 'ok')).catch(() => showMessage('Gagal mengubah status', 'error')) },
            { label: 'Selesai', onClick: () => updateTitle(title.id, { status: 'selesai', finished_on: localDateString() }).then(() => showMessage('Status diubah: Selesai', 'ok')).catch(() => showMessage('Gagal mengubah status', 'error')) },
          ],
        });
      }
    } catch {
      showMessage(errorMessage('upstream'), 'error');
      if (btn.isConnected) btn.disabled = false;
    }
  }

  async function loadSaran() {
    const trendingSection = main.querySelector('#saran-trending');
    const recSection = main.querySelector('#saran-rekomendasi');

    let titles = [];
    try {
      titles = await listTitles();
    } catch {
      titles = [];
    }
    owned = ownedByTmdb(titles);

    const source = pickRecommendationSource(titles);
    const [trending, recommendations] = await Promise.all([
      runTrending(invoke),
      source ? runRecommendations(invoke, source.tmdb_id, source.type) : Promise.resolve(null),
    ]);

    if (trending.error === 'unauthorized' || recommendations?.error === 'unauthorized') {
      if (redirect) redirect('login.html');
      return;
    }

    renderSaran(trendingSection, trending.error ? [] : trending.results);
    if (source && recommendations && !recommendations.error) {
      main.querySelector('#saran-rekomendasi-judul').textContent = recommendationHeading(source);
      renderSaran(recSection, recommendations.results.filter((r) => r.tmdb_id !== source.tmdb_id));
    } else {
      recSection.hidden = true;
    }
  }

  async function doSearch(raw) {
    const query = raw.trim();
    const mine = ++seq;
    if (!query) {
      results.innerHTML = '';
      resultsWrap.hidden = true;
      saran.hidden = false;
      msg.innerHTML = '';
      return;
    }
    saran.hidden = true;
    resultsWrap.hidden = false;
    results.innerHTML = '<div class="skel-stack" role="status" aria-label="Mencari"><div class="skeleton skel-row"></div><div class="skeleton skel-row"></div><div class="skeleton skel-row"></div></div>';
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

  const previewPoster = main.querySelector('#manual-preview-poster');
  previewPoster.addEventListener('error', () => {
    if (!previewPoster.src.endsWith('img/no-poster.svg')) {
      previewPoster.src = 'img/no-poster.svg';
    }
  });

  // Sumber poster manual: file upload atau tautan, yang terakhir dipilih menang.
  const posterFileInput = main.querySelector('#m-poster-file');
  const posterDrop = main.querySelector('#poster-drop');
  const posterPicked = main.querySelector('#poster-picked');
  const posterPickedName = main.querySelector('#poster-picked-name');
  let posterFile = null;
  let posterObjectUrl = null;
  let posterSource = null;

  function clearPosterFile() {
    posterFile = null;
    if (posterObjectUrl) URL.revokeObjectURL(posterObjectUrl);
    posterObjectUrl = null;
    posterFileInput.value = '';
    posterPicked.hidden = true;
    posterPickedName.textContent = '';
    if (posterSource === 'file') posterSource = null;
  }

  function pickPosterFile(file) {
    const valid = validatePosterFile(file);
    if (!valid.ok) {
      manualError.textContent = valid.error;
      posterFileInput.value = '';
      return;
    }
    manualError.textContent = '';
    if (posterObjectUrl) URL.revokeObjectURL(posterObjectUrl);
    posterFile = file;
    posterObjectUrl = URL.createObjectURL(file);
    posterSource = 'file';
    posterPickedName.textContent = `${file.name} · ${formatFileSize(file.size)}`;
    posterPicked.hidden = false;
    updateManualPreview();
  }

  posterFileInput.addEventListener('change', () => {
    const file = posterFileInput.files?.[0];
    if (file) pickPosterFile(file);
  });

  main.querySelector('#poster-remove').addEventListener('click', () => {
    clearPosterFile();
    updateManualPreview();
  });

  for (const eventName of ['dragenter', 'dragover']) {
    posterDrop.addEventListener(eventName, (e) => {
      e.preventDefault();
      posterDrop.classList.add('is-dragover');
    });
  }
  for (const eventName of ['dragleave', 'drop']) {
    posterDrop.addEventListener(eventName, (e) => {
      e.preventDefault();
      posterDrop.classList.remove('is-dragover');
    });
  }
  posterDrop.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) pickPosterFile(file);
  });

  form.elements.poster_url.addEventListener('input', () => {
    if (form.elements.poster_url.value.trim()) posterSource = 'url';
    else if (posterSource === 'url') posterSource = null;
  });

  function updateManualPreview() {
    const f = form.elements;
    const model = manualPreviewModel({
      type: manualType,
      title: f.title.value,
      year: f.year.value,
      genres: f.genres.value,
    });
    main.querySelector('#manual-preview-cap').textContent = model.caption;
    main.querySelector('#manual-preview-title').textContent = model.title;
    main.querySelector('#manual-preview-genres').innerHTML = model.genres
      .map((g) => `<span class="chip">${escapeHtml(g)}</span>`)
      .join('');
    main.querySelector('#manual-preview-overview').textContent = f.overview.value.trim();
    main.querySelector('#m-overview-count').textContent = `${f.overview.value.length} karakter`;
    const source = choosePosterSource({
      source: posterSource,
      hasFile: posterFile != null,
      url: f.poster_url.value,
    });
    const nextSrc = source === 'file'
      ? posterObjectUrl
      : source === 'url'
        ? f.poster_url.value.trim()
        : 'img/no-poster.svg';
    if (previewPoster.getAttribute('src') !== nextSrc) previewPoster.src = nextSrc;
  }

  form.addEventListener('input', updateManualPreview);

  main.querySelectorAll('#manual-type .segment__item').forEach((btn) => {
    btn.addEventListener('click', () => {
      playChip();
      manualType = btn.dataset.type;
      main.querySelectorAll('#manual-type .segment__item').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      updateManualPreview();
    });
  });

  main.querySelector('#manual-details').addEventListener('toggle', (e) => {
    if (e.currentTarget.open) main.querySelector('#m-title').focus();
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
    const submitLabel = submit.textContent;
    submit.disabled = true;

    // Poster file diunggah sekarang, saat simpan. Gagal upload berarti
    // judul tidak tersimpan setengah dan form tidak di-reset.
    let posterUrl = f.poster_url.value.trim() || null;
    if (posterUrl && !safePosterUrl(posterUrl)) {
      playError();
      manualError.textContent = 'Tautan poster harus diawali https:// supaya aman dimuat.';
      submit.disabled = false;
      submit.textContent = submitLabel;
      return;
    }
    let uploadedPath = null;
    const source = choosePosterSource({
      source: posterSource,
      hasFile: posterFile != null,
      url: f.poster_url.value,
    });
    if (source === 'file') {
      submit.innerHTML = '<span class="spinner" aria-hidden="true"></span>Mengunggah poster…';
      try {
        const uploaded = await uploadPoster(posterFile);
        posterUrl = uploaded.url;
        uploadedPath = uploaded.path;
      } catch (err) {
        playError();
        manualError.textContent = err?.message || 'Poster gagal diunggah. Judul belum tersimpan.';
        submit.disabled = false;
        submit.textContent = submitLabel;
        return;
      }
    }

    submit.innerHTML = '<span class="spinner" aria-hidden="true"></span>Menyimpan…';
    let result;
    try {
      result = await addTitle({
        type: manualType,
        title,
        year: Number.isInteger(year) && year > 0 ? year : null,
        poster_url: posterUrl,
        overview: f.overview.value.trim() || null,
        genres: f.genres.value.split(',').map((g) => g.trim()).filter(Boolean),
        status: 'mau_ditonton',
      });
    } catch {
      result = { error: 'unknown' };
    } finally {
      submit.disabled = false;
      submit.textContent = submitLabel;
    }
    const { error } = result;
    if (error) {
      if (uploadedPath) await removePoster(uploadedPath);
      playError();
      manualError.textContent = errorMessage(error);
      return;
    }
    manualError.textContent = '';
    clearPosterFile();
    posterSource = null;
    form.reset();
    manualType = 'film';
    main.querySelectorAll('#manual-type .segment__item').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.type === 'film'));
    });
    updateManualPreview();
    playArchive();
    showMessage('Ditambahkan ke koleksi', 'ok');
  });

  const initialQuery = new URLSearchParams(location.search).get('q');
  if (initialQuery) {
    q.value = initialQuery;
    doSearch(initialQuery);
  }

  loadSaran().catch(() => {
    // Saran murni pengayaan; kegagalan apa pun tidak boleh mengganggu halaman.
    main.querySelector('#saran-trending').hidden = true;
    main.querySelector('#saran-rekomendasi').hidden = true;
  });
}
