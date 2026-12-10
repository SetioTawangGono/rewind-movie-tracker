/**
 * Suara ketuk proyektor opsional: sintesis WebAudio, tanpa file.
 * Bawaan MATI, pilihan disimpan di localStorage.
 */

export const SOUND_KEY = 'rewind:suara-proyektor';

export function isSoundOn() {
  try {
    return localStorage.getItem(SOUND_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSoundOn(on) {
  try {
    localStorage.setItem(SOUND_KEY, on ? '1' : '0');
  } catch {
    // Penyimpanan tidak tersedia: abaikan, suara tetap mati.
  }
}

let ctx = null;

/** Klik proyektor sangat pelan: dua ketukan pendek berurutan. */
export function playProjectorClick() {
  if (!isSoundOn()) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    for (const offset of [0, 0.07]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1900, now + offset);
      osc.frequency.exponentialRampToValueAtTime(700, now + offset + 0.03);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.035, now + offset + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.045);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.06);
    }
  } catch {
    // Audio tidak tersedia: diam saja.
  }
}
