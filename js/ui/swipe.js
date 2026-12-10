import { swipeAction, swipeProgress, SWIPE_THRESHOLD } from '../logic/polish2.js';
import { playSwipeTick } from './sound.js';

/**
 * Geser kartu rel dashboard (HP): kanan = +1 episode, kiri = tandai tamat.
 * Kunci arah setelah gerak dominan horizontal; scroll vertikal dan geser
 * rel tidak diganggu (touch-action: pan-y di CSS). Klik biasa tetap jalan,
 * klik setelah geser ditelan.
 *
 * Struktur kartu: .rail-card > .swipe-bg + .swipe-inner
 * @param {HTMLElement} card
 * @param {{onPlus: Function, onDone: Function}} handlers
 */
export function attachSwipe(card, { onPlus, onDone }) {
  const inner = card.querySelector('.swipe-inner');
  const bg = card.querySelector('.swipe-bg');
  if (!inner || !bg) return;
  const labelPlus = bg.querySelector('.swipe-bg__plus');
  const labelDone = bg.querySelector('.swipe-bg__done');

  let startX = 0;
  let startY = 0;
  let dx = 0;
  let locked = null; // 'h' | 'v' | null
  let dragging = false;
  let suppressClick = false;
  let crossedThreshold = false;

  function paint() {
    inner.style.transform = dx ? `translateX(${dx}px)` : '';
    const p = swipeProgress(dx);
    bg.style.opacity = String(p);
    bg.classList.toggle('is-plus', dx > 0);
    bg.classList.toggle('is-done', dx < 0);
    if (labelPlus) labelPlus.style.opacity = dx > 0 ? String(p) : '0';
    if (labelDone) labelDone.style.opacity = dx < 0 ? String(p) : '0';
  }

  function reset(animate = true) {
    dx = 0;
    locked = null;
    dragging = false;
    crossedThreshold = false;
    inner.classList.toggle('swipe-inner--settle', animate);
    paint();
    if (animate) {
      setTimeout(() => inner.classList.remove('swipe-inner--settle'), 260);
    }
  }

  card.addEventListener('pointerdown', (e) => {
    // Mouse dipakai drag rel desktop (js/rail.js); geser kartu khusus sentuh/pen.
    if (e.pointerType === 'mouse') return;
    if (e.target.closest('button')) return;
    startX = e.clientX;
    startY = e.clientY;
    dx = 0;
    locked = null;
    dragging = true;
    inner.classList.remove('swipe-inner--settle');
  });

  card.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const mx = e.clientX - startX;
    const my = e.clientY - startY;
    if (!locked) {
      if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
      locked = Math.abs(mx) > Math.abs(my) * 1.4 ? 'h' : 'v';
      if (locked === 'h') {
        try { card.setPointerCapture(e.pointerId); } catch { /* abaikan */ }
      }
    }
    if (locked !== 'h') return;
    // Redaman lembut melewati ambang supaya terasa ada ujungnya.
    const over = Math.abs(mx) - SWIPE_THRESHOLD;
    dx = over > 0 ? Math.sign(mx) * (SWIPE_THRESHOLD + over * 0.35) : mx;
    // Klik taktil sekali saat melewati ambang, reset bila mundur lagi.
    const crossed = Math.abs(mx) >= SWIPE_THRESHOLD;
    if (crossed && !crossedThreshold) playSwipeTick();
    crossedThreshold = crossed;
    paint();
  });

  function finish() {
    if (!dragging) return;
    const action = locked === 'h' ? swipeAction(dx) : null;
    if (locked === 'h' && Math.abs(dx) > 6) suppressClick = true;
    reset(true);
    if (action === 'plus') onPlus();
    else if (action === 'done') onDone();
  }

  card.addEventListener('pointerup', finish);
  card.addEventListener('pointercancel', () => reset(true));
  card.addEventListener('click', (e) => {
    if (suppressClick) {
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}
