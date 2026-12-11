/** Preferensi perangkat: volume suara dan kurangi animasi. */

/** Volume slider 0..100, bawaan 75 = level suara saat ini. */
export function resolveVolume(raw) {
  const n = Number(raw);
  if (raw == null || raw === '' || !Number.isFinite(n)) return 75;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/** Gain master dari volume slider; 75 -> 1 (level sekarang). */
export function volumeGain(volume) {
  return resolveVolume(volume) / 75;
}

/**
 * Kurangi animasi: pilihan tersimpan menang, belum memilih ikut
 * prefers-reduced-motion sistem.
 */
export function resolveReduceMotion(raw, systemPrefers) {
  if (raw === '1') return true;
  if (raw === '0') return false;
  return Boolean(systemPrefers);
}
