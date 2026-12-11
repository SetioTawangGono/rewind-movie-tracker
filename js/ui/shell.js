import { initTheme } from './theme.js';
import { escapeHtml } from '../logic/escape.js';
import { initSearchPalette } from './search-palette.js';
import { attachGlobalSounds } from './sound.js';
import { applyMotionPref } from './motion.js';
import { watchSession } from '../session-watch.js';

const NAV = [
  ['dashboard', 'Dashboard', 'dashboard.html'],
  ['koleksi', 'Koleksi', 'koleksi.html'],
  ['tambah', 'Tambah judul', 'tambah.html'],
  ['pengaturan', 'Pengaturan', 'pengaturan.html'],
];

const BOTTOM_NAV = [
  ['dashboard', 'Arsip', 'dashboard.html', '<path d="M4 11.5 12 4l8 7.5"/><path d="M6 10v10h12V10"/>'],
  ['koleksi', 'Koleksi', 'koleksi.html', '<rect x="4" y="4" width="7" height="16" rx="1"/><rect x="13" y="4" width="7" height="16" rx="1"/>'],
  ['tambah', 'Tambah', 'tambah.html', '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'],
  ['pengaturan', 'Profil', 'pengaturan.html', '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/>'],
];

const BRAND = 'Rewind<b>.</b>';
const SEARCH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

function bottomNav(active) {
  const items = BOTTOM_NAV.map(([key, label, href, icon]) =>
    `<a class="bottom-nav__item" href="${href}"${key === active ? ' aria-current="page"' : ''}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${icon}</svg>
      <span>${escapeHtml(label)}</span>
    </a>`
  ).join('');
  return `<nav class="bottom-nav" aria-label="Utama (bawah)">
    ${items}
    <button class="bottom-nav__item" id="bottom-search" type="button" aria-label="Cari judul">
      ${SEARCH_ICON}<span>Cari</span>
    </button>
  </nav>`;
}

function navLinks(active) {
  return NAV.map(([key, label, href]) =>
    `<a class="nav-link" href="${href}"${key === active ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`
  ).join('');
}

export function renderShell(active) {
  initTheme();
  applyMotionPref();
  attachGlobalSounds();
  watchSession();

  const root = document.getElementById('app');
  root.className = 'app';
  root.innerHTML = `
    <header class="topbar" id="topbar">
      <div class="topbar__inner">
        <a class="brand" href="dashboard.html" aria-label="Rewind, ke dashboard">${BRAND}</a>
        <nav class="topbar__nav" aria-label="Utama">
          ${navLinks(active)}
          <button class="topbar__search" id="palette-open" type="button" aria-label="Cari judul (Ctrl+K)">
            ${SEARCH_ICON}<span>Cari</span><kbd>Ctrl K</kbd>
          </button>
          <button class="topbar__logout" id="logout" type="button">Keluar</button>
        </nav>
        <button class="menu-btn" id="menu-toggle" type="button" aria-expanded="false" aria-controls="drawer" aria-label="Menu">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
        </button>
      </div>
    </header>
    <aside class="drawer" id="drawer" aria-label="Menu">
      <div class="drawer__head">
        <span class="brand">${BRAND}</span>
        <button class="drawer__close" id="nav-close" type="button" aria-label="Tutup menu">✕</button>
      </div>
      <nav aria-label="Utama (mobile)" style="display:flex;flex-direction:column">
        ${navLinks(active)}
      </nav>
      <button class="topbar__logout" id="logout-mobile" type="button">Keluar</button>
    </aside>
    <div class="backdrop" id="backdrop"></div>
    <main class="app__main"></main>
    ${bottomNav(active)}
  `;

  const menu = root.querySelector('#menu-toggle');
  const setNav = (open) => {
    root.classList.toggle('nav-open', open);
    menu.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
  };
  menu.addEventListener('click', () => setNav(!root.classList.contains('nav-open')));
  root.querySelector('#nav-close').addEventListener('click', () => setNav(false));
  root.querySelector('#backdrop').addEventListener('click', () => setNav(false));
  root.querySelector('#drawer').addEventListener('click', (e) => {
    if (e.target.closest('a')) setNav(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setNav(false);
  });

  // Navbar menyusut saat scroll: passive + rAF, hanya toggle class.
  const topbar = root.querySelector('#topbar');
  let ticking = false;
  const syncTopbar = () => {
    ticking = false;
    topbar.classList.toggle('is-scrolled', window.scrollY > 24);
  };
  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(syncTopbar);
    }
  }, { passive: true });
  syncTopbar();

  // Pencarian global Ctrl+K.
  const palette = initSearchPalette(root);
  root.querySelector('#palette-open').addEventListener('click', palette.open);
  root.querySelector('#bottom-search').addEventListener('click', palette.open);

  // Halaman memasang handler ke #logout; tombol mobile meneruskan klik ke sana.
  root.querySelector('#logout-mobile').addEventListener('click', () => {
    root.querySelector('#logout')?.click();
  });

  return root.querySelector('main');
}
