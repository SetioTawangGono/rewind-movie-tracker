import { escapeHtml } from '../logic/escape.js';
import { posterSrc } from '../logic/poster.js';
import { playPalette } from './sound.js';
import { ownedByTmdb, ownedKey, previewAction } from '../logic/preview.js';

const STATUS_LABEL = {
  mau_ditonton: 'Mau ditonton',
  sedang_ditonton: 'Sedang ditonton',
  selesai: 'Selesai',
  dihentikan: 'Dihentikan',
};

/**
 * Pencarian global Ctrl+K / Cmd+K: popup kaca, hasil koleksi sendiri
 * (klik ke detail arsip) + hasil TMDB (sudah arsip ke detail, belum
 * membuka pratinjau tanpa rating/catatan).
 * Data dimuat lazy saat popup pertama dibuka.
 * @param {HTMLElement} root elemen .app dari shell
 * @returns {{open: () => void}}
 */
export function initSearchPalette(root) {
  root.insertAdjacentHTML('beforeend', `
    <div class="palette-backdrop" id="palette-backdrop" hidden></div>
    <div class="palette" id="palette" role="dialog" aria-modal="true" aria-label="Pencarian global" hidden>
      <div class="palette__box">
        <svg class="palette__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input class="palette__input" id="palette-input" type="search" placeholder="Cari di arsipmu atau TMDB…"
          aria-label="Cari di arsipmu atau TMDB" role="combobox" aria-expanded="true"
          aria-controls="palette-list" aria-activedescendant="">
        <kbd class="palette__kbd">Esc</kbd>
      </div>
      <div class="palette__list" id="palette-list" role="listbox" aria-label="Hasil pencarian"></div>
      <p class="palette__hint">↑↓ pilih · Enter buka · hasil TMDB membuka pratinjau</p>
    </div>
  `);

  const backdrop = root.querySelector('#palette-backdrop');
  const palette = root.querySelector('#palette');
  const input = root.querySelector('#palette-input');
  const list = root.querySelector('#palette-list');

  let titles = null;
  let items = [];
  let activeIndex = 0;
  let seq = 0;
  let timer = null;
  let lastFocus = null;

  async function loadTitles() {
    if (titles) return titles;
    try {
      const { listTitles } = await import('../titles.js');
      titles = await listTitles();
    } catch {
      titles = [];
    }
    return titles;
  }

  function itemHtml(item, i) {
    const meta = item.kind === 'own'
      ? `${STATUS_LABEL[item.status] ?? item.status}${item.year ? ` · ${item.year}` : ''}`
      : `TMDB · ${item.type === 'series' ? 'Series' : 'Film'}${item.year ? ` · ${item.year}` : ''}`;
    return `<button class="palette__item${i === activeIndex ? ' is-active' : ''}" type="button"
      role="option" id="palette-item-${i}" aria-selected="${i === activeIndex}" data-index="${i}">
      <img src="${escapeHtml(posterSrc(item))}" alt="" loading="lazy">
      <span class="palette__item-body">
        <span class="palette__item-title">${escapeHtml(item.title)}</span>
        <span class="palette__item-meta">${escapeHtml(meta)}</span>
      </span>
      <span class="palette__item-tag">${item.kind === 'own' ? 'Arsip' : 'TMDB'}</span>
    </button>`;
  }

  function render(message = '') {
    if (!items.length) {
      list.innerHTML = `<p class="palette__empty">${escapeHtml(message || 'Ketik untuk mencari judul di arsipmu dan TMDB.')}</p>`;
      input.setAttribute('aria-activedescendant', '');
      return;
    }
    let lastKind = '';
    list.innerHTML = items.map((item, i) => {
      const head = item.kind !== lastKind
        ? `<p class="palette__group">${item.kind === 'own' ? 'Di arsipmu' : 'Dari TMDB'}</p>`
        : '';
      lastKind = item.kind;
      return head + itemHtml(item, i);
    }).join('');
    input.setAttribute('aria-activedescendant', `palette-item-${activeIndex}`);
    list.querySelector(`#palette-item-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
    list.querySelectorAll('.palette__item').forEach((el) => {
      el.addEventListener('click', () => choose(Number(el.dataset.index)));
      el.addEventListener('pointermove', () => {
        const i = Number(el.dataset.index);
        if (i !== activeIndex) { activeIndex = i; render(); }
      });
    });
  }

  async function choose(i) {
    const item = items[i];
    if (!item) return;
    const action = previewAction(item, ownedByTmdb(titles ?? []));
    close();
    if (action.kind === 'archive') {
      location.href = `detail.html?id=${encodeURIComponent(action.id)}`;
    } else if (action.kind === 'preview') {
      const { openTitlePreview } = await import('./title-preview.js');
      openTitlePreview(item, {
        onArchived: (t) => { if (t?.id) titles = [...(titles ?? []), { ...item, id: t.id }]; },
      });
    }
  }

  async function search(raw) {
    const query = raw.trim();
    const mine = ++seq;
    if (!query) {
      items = [];
      activeIndex = 0;
      render();
      return;
    }
    const own = (await loadTitles())
      .filter((t) => t.title.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 6)
      .map((t) => ({ ...t, kind: 'own' }));
    if (mine !== seq) return;
    items = own;
    activeIndex = 0;
    render('Mencari di TMDB…');

    try {
      const [{ supabase }, { runSearch }] = await Promise.all([
        import('../supabase.js'),
        import('../search.js'),
      ]);
      const { results, error } = await runSearch(
        (name, body) => supabase.functions.invoke(name, { body }),
        query,
      );
      if (mine !== seq) return;
      if (error === 'unauthorized') {
        location.href = 'login.html';
        return;
      }
      const ownedTmdb = ownedByTmdb(titles ?? []);
      const tmdb = results
        .filter((r) => !ownedTmdb.has(ownedKey(r.type, r.tmdb_id)))
        .slice(0, 6)
        .map((r) => ({ ...r, kind: 'tmdb' }));
      items = [...own, ...tmdb];
      activeIndex = 0;
      render(items.length ? '' : `Tidak ada hasil untuk “${query}”.`);
    } catch {
      if (mine === seq) render(items.length ? '' : 'Pencarian TMDB sedang bermasalah.');
    }
  }

  function open() {
    if (!palette.hidden) return;
    // Jangan membuka di atas pratinjau judul: dua modal berebut fokus/scroll.
    if (document.querySelector('.preview-backdrop')) return;
    playPalette(true);
    lastFocus = document.activeElement;
    backdrop.hidden = false;
    palette.hidden = false;
    document.body.style.overflow = 'hidden';
    input.value = '';
    items = [];
    activeIndex = 0;
    render();
    input.focus();
    loadTitles();
  }

  function close() {
    if (palette.hidden) return;
    playPalette(false);
    backdrop.hidden = true;
    palette.hidden = true;
    document.body.style.overflow = '';
    lastFocus?.focus?.();
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => search(input.value), 280);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      activeIndex = (activeIndex + delta + items.length) % items.length;
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(activeIndex);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });

  // Focus trap: Tab berputar di dalam palette, tidak lolos ke halaman belakang.
  palette.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const focusables = [input, ...list.querySelectorAll('.palette__item')];
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (palette.hidden) open();
      else close();
    } else if (e.key === 'Escape' && !palette.hidden) {
      close();
    }
  });

  return { open };
}
