/**
 * Logic murni poles visual/UX: count-up statistik, daftar genre koleksi,
 * debounce auto-save catatan, dan warna glow poster.
 */

/**
 * Format angka Indonesia: ribuan pakai titik, desimal pakai koma.
 * @param {number} value
 * @param {number} [decimals]
 * @returns {string}
 */
export function formatNumberID(value, decimals = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '-';
  const fixed = Math.abs(n).toFixed(decimals);
  const [whole, frac] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = n < 0 ? '-' : '';
  return frac ? `${sign}${grouped},${frac}` : `${sign}${grouped}`;
}

/**
 * Nilai count-up pada progres 0..1 dengan ease-out kubik.
 * Progres 1 selalu mengembalikan target persis (angka asli tidak berubah).
 * @param {number} target
 * @param {number} progress 0..1
 * @returns {number}
 */
export function countUpValue(target, progress) {
  const t = Number(target);
  if (!Number.isFinite(t)) return 0;
  const p = Math.min(1, Math.max(0, Number(progress) || 0));
  if (p >= 1) return t;
  const eased = 1 - Math.pow(1 - p, 3);
  return t * eased;
}

/**
 * Genre unik dari koleksi, urut jumlah terbanyak lalu abjad.
 * @param {import('../types.js').Title[]} titles
 * @returns {{genre: string, count: number}[]}
 */
export function collectGenres(titles) {
  const counts = new Map();
  for (const t of titles ?? []) {
    for (const g of t.genres ?? []) {
      const name = typeof g === 'string' ? g.trim() : '';
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([genre, count]) => ({ genre, count }))
    .sort((a, b) => b.count - a.count || a.genre.localeCompare(b.genre, 'id'));
}

/**
 * Debounce auto-save: jadwalkan nilai terbaru, flush paksa, batalkan.
 * Timer bisa disuntik untuk tes.
 * @template T
 * @param {{save: (value: T) => Promise<any>, delay?: number,
 *   setTimer?: Function, clearTimer?: Function}} opts
 */
export function createDebouncedAutosave({ save, delay = 800, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let timer = null;
  let pending;
  let hasPending = false;
  let saving = null;

  async function runLoop() {
    while (hasPending) {
      const value = pending;
      pending = undefined;
      hasPending = false;
      // Serial: save berikutnya menunggu save ini selesai, jadi respons
      // tidak pernah selesai tidak berurutan dan menimpa ketikan baru.
      await save(value);
    }
  }

  function flush() {
    if (timer != null) clearTimer(timer);
    timer = null;
    if (!saving) {
      saving = runLoop().finally(() => {
        saving = null;
        if (hasPending) scheduleFlush();
      });
    }
    return saving;
  }

  function scheduleFlush() {
    if (timer != null) clearTimer(timer);
    timer = setTimer(() => { flush().catch(() => {}); }, delay);
  }

  return {
    /** @param {T} value */
    schedule(value) {
      pending = value;
      hasPending = true;
      scheduleFlush();
    },
    flush,
    /** Batalkan tertunda; kembalikan snapshot untuk dipulihkan, atau null. */
    cancel() {
      if (timer != null) clearTimer(timer);
      timer = null;
      const snapshot = hasPending ? { value: pending } : null;
      pending = undefined;
      hasPending = false;
      return snapshot;
    },
    restore(snapshot) {
      if (!snapshot) return false;
      pending = snapshot.value;
      hasPending = true;
      scheduleFlush();
      return true;
    },
    get pending() { return hasPending || saving != null; },
    get hasPending() { return hasPending; },
  };
}

/**
 * Warna rata-rata piksel RGBA (data canvas) jadi string glow rgba.
 * Piksel sangat gelap/terang dilewati supaya glow tetap berwarna;
 * tidak ada piksel layak = emas netral.
 * @param {ArrayLike<number>} data
 * @param {number} [alpha]
 * @returns {string}
 */
export function glowColorFromPixels(data, alpha = 0.45) {
  let r = 0; let g = 0; let b = 0; let n = 0;
  for (let i = 0; i + 2 < data.length; i += 4) {
    const pr = data[i]; const pg = data[i + 1]; const pb = data[i + 2];
    const lum = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;
    if (lum < 24 || lum > 242) continue;
    // Bobot saturasi: warna dominan menang atas abu-abu.
    const sat = Math.max(pr, pg, pb) - Math.min(pr, pg, pb);
    const w = 1 + sat / 64;
    r += pr * w; g += pg * w; b += pb * w; n += w;
  }
  if (!n) return `rgba(228, 192, 99, ${alpha})`;
  return `rgba(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)}, ${alpha})`;
}
