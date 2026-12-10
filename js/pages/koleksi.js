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

/**
 * Isi halaman Koleksi: filter, muat data, render grid.
 * @param {HTMLElement} main
 * @param {(url: string) => void} redirect
 */
export async function initKoleksi(main, redirect) {
  main.innerHTML = `
    <div class="page-head">
      <div><p class="eyebrow">Arsipmu</p><h1>Koleksi</h1></div>
      <a class="btn" href="tambah.html">+ Tambah judul</a>
    </div>
    <div class="stack">
      <input class="input" id="q" type="search" placeholder="Cari judul..." aria-label="Cari judul">
      <div class="row koleksi-filters">
        <div class="segment" id="type" role="group" aria-label="Tipe">
          <button class="segment__item" type="button" data-type="" aria-pressed="true">Semua</button>
          <button class="segment__item" type="button" data-type="film" aria-pressed="false">Film</button>
          <button class="segment__item" type="button" data-type="series" aria-pressed="false">Series</button>
        </div>
        <div class="filter-chips" id="status" role="group" aria-label="Status">
          <button class="filter-chip" type="button" data-status="" aria-pressed="true">Semua</button>
          ${STATUS_OPTIONS.map(
            ([value, label]) =>
              `<button class="filter-chip" type="button" data-status="${value}" aria-pressed="false">${escapeHtml(label)}</button>`
          ).join('')}
        </div>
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
  grid.innerHTML = '<div class="skel-grid" role="status" aria-label="Memuat koleksi">' + '<div class="skeleton skel-poster"></div>'.repeat(10) + '</div>';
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
    const type = main.querySelector('#type .segment__item[aria-pressed="true"]').dataset.type;
    const status = statusChips.querySelector('.filter-chip[aria-pressed="true"]').dataset.status;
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

  main.querySelectorAll('#type .segment__item').forEach((btn) => {
    btn.addEventListener('click', () => {
      main.querySelectorAll('#type .segment__item').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      render();
    });
  });

  statusChips.querySelectorAll('.filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      statusChips.querySelectorAll('.filter-chip').forEach((c) => {
        c.setAttribute('aria-pressed', String(c === chip));
      });
      render();
    });
  });

  [q, genre, tahun, ratingMin].forEach((el) => {
    el.addEventListener(el === q ? 'input' : 'change', render);
  });

  render();
}
