import { resolveReduceMotion } from '../logic/prefs.js';

export const MOTION_KEY = 'rewind:kurangi-animasi';

export function isReduceMotion() {
  try {
    return resolveReduceMotion(
      localStorage.getItem(MOTION_KEY),
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    );
  } catch {
    return false;
  }
}

export function applyMotionPref() {
  document.documentElement.classList.toggle('reduce-motion', isReduceMotion());
}

export function setReduceMotion(on) {
  try { localStorage.setItem(MOTION_KEY, on ? '1' : '0'); } catch { /* abaikan */ }
  applyMotionPref();
}
