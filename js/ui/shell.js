import { initTheme } from './theme.js';
import { escapeHtml } from '../logic/escape.js';

const NAV = [
  ['dashboard', 'Dashboard', 'dashboard.html'],
  ['koleksi', 'Koleksi', 'koleksi.html'],
  ['tambah', 'Tambah judul', 'tambah.html'],
  ['pengaturan', 'Pengaturan', 'pengaturan.html'],
];

const BRAND = 'Rewind<b>.</b>';

function navLinks(active) {
  return NAV.map(([key, label, href]) =>
    `<a class="nav-link" href="${href}"${key === active ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`
  ).join('');
}

export function renderShell(active) {
  initTheme();

  const root = document.getElementById('app');
  root.className = 'app';
  root.innerHTML = `
    <header class="topbar">
      <div class="topbar__inner">
        <a class="brand" href="dashboard.html" aria-label="Rewind, ke dashboard">${BRAND}</a>
        <nav class="topbar__nav" aria-label="Utama">
          ${navLinks(active)}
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

  // Halaman memasang handler ke #logout; tombol mobile meneruskan klik ke sana.
  root.querySelector('#logout-mobile').addEventListener('click', () => {
    root.querySelector('#logout')?.click();
  });

  return root.querySelector('main');
}
