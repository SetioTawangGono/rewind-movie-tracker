import { listTitles } from '../titles.js';
import { filterTitles } from '../logic/filters.js';
import { genreLabel } from '../logic/genres.js';
import { gridHtml } from '../ui/grid.js';
import { escapeHtml } from '../logic/escape.js';
import { handleAuthError } from '../guard.js';

const STATUS_OPTIONS = [
  ['mau_ditonton', 'Mau ditonton'],
  ['sedang_ditonton', 'Sedang ditonton'],
  ['selesai', 'Selesai'],
  ['dihentikan', 'Dihentikan'],
];

function options(values) {
  return values.map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`).join('');
}

/** Tab filter (garis bawah amber saat aktif). */
function tabGroup(items, attr) {
  return items
    .map(
      ([value, label]) =>
        `<button class="filter-tab" type="button" data-${attr}="${value}" aria-pressed="${value === ''}">${escapeHtml(label)}</button>`
    )
    .join('');
}

/**
 * Isi halaman Koleksi: filter, muat data, render grid.
 * @param {HTMLElement} main
 * @param {(url: string) => void} redirect
 */
export async function initKoleksi(main, redirect) {
  main.innerHTML = `
    <div class="page-head">
      <h1>Koleksi</h1>
      <a class="btn" href="tambah.html">+ Tambah judul</a>
    </div>
    <div class="stack">
      <input class="input koleksi-search" id="q" type="search" placeholder="Cari judul…" aria-label="Cari judul">
      <div class="filter-tabs" id="type" role="group" aria-label="Tipe">
        ${tabGroup([['', 'Semua'], ['film', 'Film'], ['series', 'Series']], 'type')}
      </div>
      <div class="filter-tabs" id="status" role="group" aria-label="Status">
        ${tabGroup([['', 'Semua']], 'status')}
        ${STATUS_OPTIONS.map(([v, l]) => `<button class="filter-tab" type="button" data-status="${v}" aria-pressed="false">${escapeHtml(l)}</button>`).join('')}
      </div>
      <div class="filter-selects">
        <select class="select" id="genre" aria-label="Genre"><option value="">Genre</option></select>
        <select class="select" id="tahun" aria-label="Tahun"><option value="">Tahun</option></select>
        <select class="select" id="rating-min" aria-label="Rating minimum">
          <option value="">Rating minimum</option>
          ${options(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].map((n) => [n, `${n}+`]))}
        </select>
      </div>
      <div id="grid"></div>
    </div>
  `;

  const grid = main.querySelector('#grid');
  grid.innerHTML = '<div class="loading" role="status"><span class="spinner"></span>Memuat koleksi…</div>';
  const q = main.querySelector('#q');
  const statusChips = main.querySelector('#status');
  const genre = main.querySelector('#genre');
  const tahun = main.querySelector('#tahun');
  const ratingMin = main.querySelector('#rating-min');

  let titles;
  try {
    titles = await listTitles();
  } catch (err) {
    if (handleAuthError(err, redirect)) return;
    grid.innerHTML = '<p class="empty">Gagal memuat koleksi.</p>';
    return;
  }

  const genres = [...new Set(titles.flatMap((t) => t.genres ?? []))].sort();
  const years = [...new Set(titles.map((t) => t.year).filter((y) => y != null))].sort((a, b) => b - a);
  genre.insertAdjacentHTML('beforeend', genres.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(genreLabel(g))}</option>`).join(''));
  tahun.insertAdjacentHTML('beforeend', years.map((y) => `<option value="${y}">${y}</option>`).join(''));

  function readFilters() {
    const type = main.querySelector('#type .filter-tab[aria-pressed="true"]').dataset.type;
    const status = statusChips.querySelector('.filter-tab[aria-pressed="true"]').dataset.status;
    return {
      query: q.value.trim(),
      type: type || undefined,
      status: status || undefined,
      genre: genre.value || undefined,
      year: tahun.value ? Number(tahun.value) : undefined,
      minRating: ratingMin.value ? Number(ratingMin.value) : undefined,
    };
  }

  function render() {
    grid.innerHTML = gridHtml(filterTitles(titles, readFilters()));
  }

  main.querySelectorAll('#type .filter-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      main.querySelectorAll('#type .filter-tab').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      render();
    });
  });

  statusChips.querySelectorAll('.filter-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      statusChips.querySelectorAll('.filter-tab').forEach((c) => {
        c.setAttribute('aria-pressed', String(c === tab));
      });
      render();
    });
  });

  [q, genre, tahun, ratingMin].forEach((el) => {
    el.addEventListener(el === q ? 'input' : 'change', render);
  });

  render();
}
