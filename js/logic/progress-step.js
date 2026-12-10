/**
 * Langkah progres season/episode tanpa batas atas (ratusan aman).
 * @param {number|null} current
 * @param {number} delta
 * @returns {number}
 */
export function stepValue(current, delta) {
  const base = current == null || !Number.isFinite(current) ? 0 : current;
  return Math.max(0, Math.trunc(base) + Math.trunc(delta));
}

/**
 * Penyimpan optimistic ber-debounce: UI berubah seketika oleh pemanggil,
 * simpan terbaru dikirim setelah jeda singkat. Gagal = rollback ke nilai
 * sebelum rangkaian perubahan ini dimulai.
 * @template T
 * @param {{save: (value: T) => Promise<any>, rollback: (value: T) => void,
 *   onError?: (err: any) => void, delay?: number}} opts
 */
export function createOptimisticSaver({ save, rollback, onError, delay = 350 }) {
  let timer = null;
  let pending = null;
  let base = null;
  let saving = null;

  async function flush() {
    timer = null;
    if (pending == null) return;
    const value = pending;
    const rollbackTo = base;
    pending = null;
    base = null;
    saving = (async () => {
      try {
        await save(value);
      } catch (err) {
        rollback(rollbackTo);
        onError?.(err);
      }
    })();
    await saving;
    saving = null;
    if (pending != null) scheduleFlush();
  }

  function scheduleFlush() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }

  return {
    /** @param {T} value nilai terbaru @param {T} prev nilai sebelum perubahan ini */
    schedule(value, prev) {
      if (pending == null && !saving) base = prev;
      else if (base == null) base = prev;
      pending = value;
      scheduleFlush();
    },
    /** Batalkan simpanan tertunda; kembalikan true bila ada yang dibatalkan. */
    cancelPending() {
      if (timer) clearTimeout(timer);
      timer = null;
      const had = pending != null;
      pending = null;
      base = null;
      return had;
    },
    flush,
    get pending() { return pending != null || saving != null; },
  };
}
