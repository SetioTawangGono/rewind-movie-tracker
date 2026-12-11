import { listTitles } from '../titles.js';
import { filterTitles, resultCountLabel, hasActiveFilters } from '../logic/filters.js';
import { genreLabel } from '../logic/genres.js';
import { gridHtml } from '../ui/grid.js';
import { escapeHtml } from '../logic/escape.js';
import { handleAuthError } from '../guard.js';
import { collectGenres } from '../logic/polish.js';
import { mountEmptyPosters } from '../ui/empty.js';
import { attachPosterGlow } from '../ui/poster-glow.js';
import { enhanceRail } from '../rail.js';
import { attachPosterMorph } from '../ui/poster-morph.js';
import { KOLEKSI_STATE_KEY, serializeKoleksiState, parseKoleksiState } from '../logic/polish2.js';
import { playChip } from '../ui/sound.js';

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
    <div class="page-head page-head--title">
      <div><p class="eyebrow">Arsipmu</p><h1>Koleksi <em>poster</em></h1></div>
      <a class="btn" href="tambah.html">+ Tambah judul</a>
    </div>
    <div class="stack">
      <section class="filter-panel" aria-label="Filter koleksi">
        <div class="filter-panel__top">
          <div class="filter-search">
            <svg class="filter-search__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>
            <input class="input" id="q" type="search" placeholder="Cari judul..." aria-label="Cari judul">
          </div>
          <select class="select" id="tahun" aria-label="Tahun"><option value="">Tahun</option></select>
          <select class="select" id="rating-min" aria-label="Rating minimum">
            <option value="">Rating min.</option>
            ${options(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].map((n) => [n, `${n}+`]))}
          </select>
          <button class="btn btn--ghost filter-reset" id="reset-filter" type="button" disabled>Reset filter</button>
        </div>
        <div class="filter-panel__row">
          <div class="filter-group">
            <span class="filter-group__label" aria-hidden="true">Status</span>
            <div class="chip-rail" id="status" role="group" aria-label="Status">
              <button class="filter-chip" type="button" data-status="" aria-pressed="true">Semua</button>
              ${STATUS_OPTIONS.map(
                ([value, label]) =>
                  `<button class="filter-chip" type="button" data-status="${value}" aria-pressed="false">${escapeHtml(label)}</button>`
              ).join('')}
            </div>
          </div>
          <span class="filter-divider" aria-hidden="true"></span>
          <div class="filter-group">
            <span class="filter-group__label" aria-hidden="true">Tipe</span>
            <div class="chip-rail" id="type" role="group" aria-label="Tipe">
              <button class="filter-chip" type="button" data-type="" aria-pressed="true">Semua</button>
              <button class="filter-chip" type="button" data-type="film" aria-pressed="false">Film</button>
              <button class="filter-chip" type="button" data-type="series" aria-pressed="false">Series</button>
            </div>
          </div>
          <p class="filter-count" id="result-count" aria-live="polite"></p>
        </div>
        <div class="filter-group filter-group--genre" id="genre-wrap" hidden>
          <span class="filter-group__label" aria-hidden="true">Genre</span>
          <div class="chip-rail chip-rail--genre" id="genre" role="group" aria-label="Genre">
            <button class="filter-chip" type="button" data-genre="" aria-pressed="true">Semua genre</button>
          </div>
        </div>
      </section>
      <div id="grid"></div>
    </div>
  `;

  const grid = main.querySelector('#grid');
  grid.innerHTML = '<div class="skel-grid" role="status" aria-label="Memuat koleksi">'
    + '<div class="skel-card"><div class="skeleton skel-poster"></div><div class="skeleton skel-line"></div><div class="skeleton skel-line skel-line--short"></div></div>'.repeat(10)
    + '</div>';
  const q = main.querySelector('#q');
  const statusChips = main.querySelector('#status');
  const genreChips = main.querySelector('#genre');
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

  const genres = collectGenres(titles);
  const years = [...new Set(titles.map((t) => t.year).filter((y) => y != null))].sort((a, b) => b - a);
  if (genres.length) {
    main.querySelector('#genre-wrap').hidden = false;
    genreChips.insertAdjacentHTML('beforeend', genres.map(({ genre: g, count }) =>
      `<button class="filter-chip" type="button" data-genre="${escapeHtml(g)}" aria-pressed="false">${escapeHtml(genreLabel(g))} <small>${count}</small></button>`
    ).join(''));
  }
  tahun.insertAdjacentHTML('beforeend', years.map((y) => `<option value="${y}">${y}</option>`).join(''));

  function readFilters() {
    const type = main.querySelector('#type .filter-chip[aria-pressed="true"]')?.dataset.type;
    const status = statusChips.querySelector('.filter-chip[aria-pressed="true"]')?.dataset.status;
    const genre = genreChips.querySelector('.filter-chip[aria-pressed="true"]')?.dataset.genre;
    return {
      query: q.value.trim(),
      type: type || undefined,
      status: status || undefined,
      genre: genre || undefined,
      year: tahun.value ? Number(tahun.value) : undefined,
      minRating: ratingMin.value ? Number(ratingMin.value) : undefined,
    };
  }

  function currentState() {
    const f = readFilters();
    return {
      q: q.value,
      status: f.status ?? '',
      type: f.type ?? '',
      genre: f.genre ?? '',
      year: tahun.value,
      ratingMin: ratingMin.value,
      scrollY: window.scrollY,
    };
  }
  function saveState() {
    try { sessionStorage.setItem(KOLEKSI_STATE_KEY, serializeKoleksiState(currentState())); } catch { /* abaikan */ }
  }

  function render() {
    const filters = readFilters();
    const found = filterTitles(titles, filters);
    const count = main.querySelector('#result-count');
    if (count) {
      const [head, ...rest] = resultCountLabel(found.length, titles.length).split(' ');
      count.innerHTML = `<b>${escapeHtml(head)}</b>${rest.length ? ` ${escapeHtml(rest.join(' '))}` : ''}`;
    }
    const reset = main.querySelector('#reset-filter');
    if (reset) reset.disabled = !hasActiveFilters(filters);
    grid.innerHTML = gridHtml(found, titles.length ? {
      title: 'Tidak ada yang cocok',
      text: 'Filter ini terlalu sempit buat arsipmu. Longgarkan satu chip, posternya balik lagi.',
      ctaHref: 'koleksi.html',
      ctaLabel: 'Reset filter',
      poster: 'se7en',
    } : undefined);
    mountEmptyPosters(grid);
    attachPosterGlow(grid);
    attachPosterMorph(grid);
    saveState();
    // CTA reset di empty state membersihkan state tersimpan dulu.
    grid.querySelector('.empty--poster .btn')?.addEventListener('click', () => {
      try { sessionStorage.removeItem(KOLEKSI_STATE_KEY); } catch { /* abaikan */ }
    });
  }

  function chipGroup(container, selector) {
    container.querySelectorAll(selector).forEach((chip) => {
      chip.addEventListener('click', () => {
        playChip();
        container.querySelectorAll(selector).forEach((c) => {
          c.setAttribute('aria-pressed', String(c === chip));
        });
        render();
      });
    });
  }

  main.querySelectorAll('.chip-rail').forEach((el) => enhanceRail(el, { arrows: false }));
  chipGroup(main.querySelector('#type'), '.filter-chip');
  chipGroup(statusChips, '.filter-chip');
  chipGroup(genreChips, '.filter-chip');

  [q, tahun, ratingMin].forEach((el) => {
    el.addEventListener(el === q ? 'input' : 'change', render);
  });

  main.querySelector('#reset-filter')?.addEventListener('click', () => {
    try { sessionStorage.removeItem(KOLEKSI_STATE_KEY); } catch { /* abaikan */ }
    q.value = '';
    tahun.value = '';
    ratingMin.value = '';
    main.querySelectorAll('.chip-rail').forEach((rail) => {
      rail.querySelectorAll('.filter-chip').forEach((chip, i) => {
        chip.setAttribute('aria-pressed', String(i === 0));
      });
    });
    render();
  });

  // Pulihkan filter + posisi scroll saat kembali dari detail.
  let restoredScroll = 0;
  try {
    const saved = parseKoleksiState(sessionStorage.getItem(KOLEKSI_STATE_KEY));
    if (saved) {
      q.value = saved.q;
      const applyChip = (container, attr, value) => {
        const chips = [...(container?.querySelectorAll('.filter-chip') ?? [])];
        // Nilai tersimpan tidak ada lagi (mis. genre hilang): jatuh ke
        // chip pertama (Semua), jangan tidak ada yang aktif.
        const target = chips.some((c) => (c.dataset[attr] ?? '') === value) ? value : (chips[0]?.dataset[attr] ?? '');
        chips.forEach((chip) => {
          chip.setAttribute('aria-pressed', String((chip.dataset[attr] ?? '') === target));
        });
      };
      applyChip(statusChips, 'status', saved.status);
      applyChip(main.querySelector('#type'), 'type', saved.type);
      applyChip(genreChips, 'genre', saved.genre);
      if ([...tahun.options].some((o) => o.value === saved.year)) tahun.value = saved.year;
      if ([...ratingMin.options].some((o) => o.value === saved.ratingMin)) ratingMin.value = saved.ratingMin;
      restoredScroll = saved.scrollY;
    }
  } catch { /* state rusak: mulai bersih */ }

  let scrollTimer;
  window.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(saveState, 150);
  }, { passive: true });
  window.addEventListener('pagehide', saveState);

  render();
  if (restoredScroll > 0) {
    requestAnimationFrame(() => window.scrollTo(0, restoredScroll));
  }
}
