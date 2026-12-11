import { isDragExceeded, railEdges, wheelScrollAmount } from './logic/rail.js';
import { playRailArrow } from './ui/sound.js';

/**
 * Rel horizontal yang enak di desktop, dipakai semua rel:
 * dashboard (sedang ditonton + rekomendasi), saran/trending Tambah,
 * strip Sedang Tayang landing, chip filter koleksi.
 *
 * - Drag mouse untuk geser, klik setelah drag ditelan.
 * - Panah kiri/kanan melayang, muncul saat hover/fokus dan hanya
 *   bila rel masih bisa digeser ke arah itu.
 * - Roda mouse vertikal diterjemahkan horizontal selama rel belum
 *   mentok; di mentok halaman scroll normal lagi.
 * - Trackpad horizontal dan sentuh tetap native (drag hanya mouse,
 *   jadi geser kartu HP +1/tamat tidak diganggu).
 * - Keyboard: panah kiri/kanan saat rel fokus.
 * - Tepi fade sebagai petunjuk masih ada isi.
 *
 * Idempoten: elemen yang sudah ditingkatkan dilewati.
 * @param {HTMLElement|null|undefined} el elemen rel (overflow-x: auto)
 * @param {{arrows?: boolean}} [opts] arrows=false untuk rel chip kecil
 * @returns {HTMLElement|null} elemen pembungkus .rail-wrap
 */
export function enhanceRail(el, { arrows = true } = {}) {
  if (!el || el.dataset.railEnhanced) return el?.parentElement ?? null;
  el.dataset.railEnhanced = '1';
  el.classList.add('rail-scroll');
  if (!el.hasAttribute('tabindex')) el.tabIndex = 0;

  const wrap = document.createElement('div');
  wrap.className = 'rail-wrap';
  el.parentNode.insertBefore(wrap, el);
  wrap.appendChild(el);

  const reduced = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const page = () => Math.max(160, el.clientWidth * 0.8);

  let prevBtn = null;
  let nextBtn = null;
  if (arrows) {
    const makeBtn = (dir, label, glyph) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `rail-arrow rail-arrow--${dir}`;
      btn.setAttribute('aria-label', label);
      btn.innerHTML = `<span aria-hidden="true">${glyph}</span>`;
      btn.addEventListener('click', () => {
        playRailArrow(dir === 'prev' ? -1 : 1);
        el.scrollBy({ left: (dir === 'prev' ? -1 : 1) * page(), behavior: reduced() ? 'auto' : 'smooth' });
      });
      wrap.appendChild(btn);
      return btn;
    };
    prevBtn = makeBtn('prev', 'Geser ke kiri', '‹');
    nextBtn = makeBtn('next', 'Geser ke kanan', '›');
  }

  function syncEdges() {
    const { canPrev, canNext } = railEdges(el);
    wrap.classList.toggle('can-prev', canPrev);
    wrap.classList.toggle('can-next', canNext);
    if (prevBtn) prevBtn.hidden = !canPrev;
    if (nextBtn) nextBtn.hidden = !canNext;
  }
  el.addEventListener('scroll', syncEdges, { passive: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(syncEdges).observe(el);
  requestAnimationFrame(syncEdges);

  // Roda mouse vertikal -> horizontal selama belum mentok.
  el.addEventListener('wheel', (e) => {
    const amount = wheelScrollAmount({
      deltaX: e.deltaX,
      deltaY: e.deltaY,
      deltaMode: e.deltaMode,
      scrollLeft: el.scrollLeft,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    });
    if (!amount) return;
    e.preventDefault();
    el.scrollLeft += amount;
  }, { passive: false });

  // Keyboard saat rel fokus (bukan saat fokus di tombol/kartu dalamnya).
  el.addEventListener('keydown', (e) => {
    if (e.target !== el) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    el.scrollBy({ left: (e.key === 'ArrowLeft' ? -1 : 1) * page(), behavior: reduced() ? 'auto' : 'smooth' });
  });

  // Drag mouse. Sentuh/pen dibiarkan native supaya swipe kartu HP utuh.
  let drag = null;
  let suppressClick = false;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    // Poster adalah button/link: drag harus bisa mulai dari permukaannya;
    // klik sesudah drag ditelan handler click di bawah.
    if (e.target.closest('input, textarea, select, [data-no-drag]')) return;
    drag = { startX: e.clientX, startScroll: el.scrollLeft, moved: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && !isDragExceeded(dx)) return;
    drag.moved = true;
    el.classList.add('is-dragging');
    el.scrollLeft = drag.startScroll - dx;
  }, { passive: true });
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    if (drag.moved) suppressClick = true;
    drag = null;
    el.classList.remove('is-dragging');
  });
  el.addEventListener('click', (e) => {
    if (!suppressClick) return;
    suppressClick = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  // Cegah gambar ikut ter-drag bawaan browser.
  el.addEventListener('dragstart', (e) => e.preventDefault());

  return wrap;
}

/**
 * Tingkatkan semua rel di dalam root yang cocok selector bawaan.
 * @param {ParentNode} [root]
 */
export function enhanceRails(root = document) {
  root.querySelectorAll('.rail, .saran-grid, .top10').forEach((el) => enhanceRail(el));
  root.querySelectorAll('.chip-rail').forEach((el) => enhanceRail(el, { arrows: false }));
}
