import { glowColorFromPixels } from '../logic/polish.js';

/**
 * Glow poster berwarna saat hover/fokus: sampling warna dominan via
 * canvas kecil, sekali per URL lalu di-cache. Gagal (CORS/dll) jatuh
 * ke glow emas netral. Tidak memblokir render.
 */

const cache = new Map();
const GOLD = 'rgba(228, 192, 99, 0.45)';

function sampleGlow(src) {
  if (cache.has(src)) return cache.get(src);
  const promise = new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 12;
        canvas.height = 18;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 12, 18);
        resolve(glowColorFromPixels(ctx.getImageData(0, 0, 12, 18).data));
      } catch {
        resolve(GOLD);
      }
    };
    img.onerror = () => resolve(GOLD);
    img.src = src;
  });
  cache.set(src, promise);
  return promise;
}

const POSTER_SELECTOR = '.poster-card__poster, .rail-card__poster, .saran-card .clip, .detail-hero__poster';

/**
 * Pasang delegasi hover/fokus glow di root. Aman dipanggil ulang
 * setelah render ulang selama root-nya sama (ditandai dataset).
 * @param {HTMLElement} root
 */
export function attachPosterGlow(root) {
  if (!root || root.dataset.posterGlow) return;
  root.dataset.posterGlow = '1';

  const activate = (event) => {
    const frame = event.target.closest?.(POSTER_SELECTOR);
    if (!frame || frame.dataset.glowReady) return;
    const img = frame.querySelector('img');
    const src = img?.currentSrc || img?.src;
    if (!src) return;
    frame.dataset.glowReady = 'pending';
    sampleGlow(src).then((glow) => {
      frame.style.setProperty('--glow', glow);
      frame.dataset.glowReady = '1';
    });
  };

  root.addEventListener('pointerover', activate);
  root.addEventListener('focusin', activate);
}
