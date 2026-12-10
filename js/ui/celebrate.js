/**
 * Momen tamat: stempel emas menghantam + confetti emas tipis sekali.
 * Reduced-motion: tanpa confetti, stempel langsung di tempat.
 */

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Animasi cap menghantam pada elemen stempel. */
export function stampSlam(el) {
  if (!el || reduced()) return;
  el.classList.remove('stamp--slam');
  void el.offsetWidth; // restart animasi
  el.classList.add('stamp--slam');
  el.addEventListener('animationend', () => el.classList.remove('stamp--slam'), { once: true });
}

/** Confetti emas tipis dari tengah elemen jangkar, sekali jalan lalu bersih. */
export function confettiGold(anchor) {
  if (!anchor || reduced()) return;
  const host = anchor.closest('.detail-hero, .rail-card, body') ?? document.body;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);

  const rect = host.getBoundingClientRect();
  const aRect = anchor.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, rect.width * dpr);
  canvas.height = Math.max(1, rect.height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return; }
  ctx.scale(dpr, dpr);

  const cx = aRect.left - rect.left + aRect.width / 2;
  const cy = aRect.top - rect.top + aRect.height / 2;
  const colors = ['#E4C063', '#F3EFE8', '#C9A44C', '#FFE9B0'];
  const parts = Array.from({ length: 70 }, (_, i) => {
    const angle = (i / 70) * Math.PI * 2 + Math.random() * 0.4;
    const speed = 90 + Math.random() * 240;
    return {
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 160,
      w: 4 + Math.random() * 5,
      h: 2 + Math.random() * 3,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 12,
      color: colors[i % colors.length],
    };
  });

  const t0 = performance.now();
  const DURATION = 1400;
  let last = t0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const elapsed = now - t0;
    ctx.clearRect(0, 0, rect.width, rect.height);
    for (const p of parts) {
      p.vy += 620 * dt;
      p.vx *= 0.99;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - elapsed / DURATION);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (elapsed < DURATION) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}

/** Paket momen tamat: cap menghantam + confetti dari stempelnya. */
export function celebrateDone(stampEl) {
  stampSlam(stampEl);
  confettiGold(stampEl);
}
