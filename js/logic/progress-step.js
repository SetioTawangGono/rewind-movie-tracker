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

/** Nilai input season/episode ketikan manual: kosong null, negatif/desimal dijepit. */
export function parseProgressValue(value) {
  if (value == null || String(value).trim() === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.trunc(n));
}

/**
 * Penyimpan optimistic ber-debounce dan serial: UI berubah seketika oleh
 * pemanggil, hanya nilai terbaru yang dikirim, dan simpan berikutnya tidak
 * pernah jalan paralel dengan simpan sebelumnya.
 *
 * Rollback hanya terjadi bila tidak ada perubahan lebih baru sesudah nilai
 * yang gagal. Contoh audit: episode 5, +1 dua kali sampai UI 7, simpan
 * pertama gagal tetapi simpan 7 sukses, UI tetap 7 (bukan ditimpa ke 5).
 * @template T
 * @param {{save: (value: T) => Promise<any>, rollback: (value: T) => void,
 *   onError?: (err: any) => void, onSaved?: (value: T) => void, delay?: number}} opts
 */
export function createOptimisticSaver({ save, rollback, onError, onSaved, delay = 350 }) {
  let timer = null;
  let pending = null; // {value, seq}
  let chainBase = null;
  let hasChainBase = false;
  // Nilai terakhir yang TERKONFIRMASI server. Rollback selalu ke sini,
  // bukan awal rangkaian: simpan 6 sukses lalu 7 gagal -> UI 6 (DB 6),
  // bukan 5. Undo 7 sukses lalu undo 6 gagal -> UI 7.
  let confirmed;
  let hasConfirmed = false;
  let saving = null;
  let seqCounter = 0;
  const waiters = new Map();

  function settleWaiter(seq, ok) {
    const resolve = waiters.get(seq);
    if (resolve) {
      waiters.delete(seq);
      resolve(ok);
    }
  }

  function scheduleFlush() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { flush().catch(() => {}); }, delay);
  }

  async function runLoop() {
    while (pending) {
      const current = pending;
      pending = null;
      if (timer) { clearTimeout(timer); timer = null; }
      try {
        await save(current.value);
        confirmed = current.value;
        hasConfirmed = true;
        settleWaiter(current.seq, true);
        if (!pending) {
          hasChainBase = false;
          chainBase = null;
          onSaved?.(current.value);
        }
      } catch (err) {
        settleWaiter(current.seq, false);
        if (pending && pending.seq > current.seq) {
          // Ada nilai lebih baru menunggu: jangan rollback menimpa UI,
          // lanjut simpan nilai terbaru itu secara serial.
          continue;
        }
        const rollbackTo = hasConfirmed ? confirmed : chainBase;
        hasChainBase = false;
        chainBase = null;
        rollback(rollbackTo);
        onError?.(err);
      }
    }
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!saving) {
      saving = runLoop().finally(() => { saving = null; });
    }
    return saving;
  }

  function schedule(value, prev) {
    seqCounter += 1;
    if (!hasConfirmed && !saving && !pending) { confirmed = prev; hasConfirmed = true; }
    if (!pending && !saving) {
      chainBase = prev;
      hasChainBase = true;
    } else if (!hasChainBase) {
      chainBase = prev;
      hasChainBase = true;
    }
    if (pending) settleWaiter(pending.seq, true); // tergantikan nilai lebih baru
    pending = { value, seq: seqCounter };
    scheduleFlush();
    return seqCounter;
  }

  /** Simpan segera lewat antrean serial yang sama; resolve true bila sukses. */
  function enqueue(value, prev) {
    const seq = schedule(value, prev);
    const done = new Promise((resolve) => waiters.set(seq, resolve));
    flush();
    return done;
  }

  return {
    schedule,
    enqueue,
    /**
     * Urungkan ke `value`: batalkan yang belum terkirim, atau antrekan
     * sesudah request yang sedang jalan (tidak pernah paralel).
     * @param {T} value nilai tujuan undo
     * @param {T} prev nilai UI sebelum undo, untuk rollback bila undo gagal
     * @returns {Promise<boolean>}
     */
    async undoTo(value, prev) {
      if (pending && !saving) {
        if (timer) clearTimeout(timer);
        timer = null;
        settleWaiter(pending.seq, true);
        pending = null;
        const base = chainBase;
        const hadBase = hasChainBase;
        hasChainBase = false;
        chainBase = null;
        // Undo hanya membatalkan bila tujuannya nilai awal rangkaian yang
        // belum terkirim. Tujuan di tengah (5 -> +1 -> +1 = 7, undo ke 6)
        // harus tetap disimpan, kalau tidak UI 6 tetapi database 5.
        if (!hadBase || JSON.stringify(value) === JSON.stringify(base)) return true;
        return enqueue(value, base);
      }
      return enqueue(value, prev);
    },
    /**
     * Batalkan simpanan tertunda. Mengembalikan snapshot {value, prev}
     * untuk dipulihkan (mis. hapus gagal), atau null bila tidak ada.
     * Kompatibel lama: snapshot truthy seperti true sebelumnya.
     */
    cancelPending() {
      if (timer) clearTimeout(timer);
      timer = null;
      const snapshot = pending
        ? { value: pending.value, prev: hasConfirmed ? confirmed : chainBase }
        : null;
      if (pending) settleWaiter(pending.seq, true);
      pending = null;
      if (!saving) {
        hasChainBase = false;
        chainBase = null;
      }
      return snapshot;
    },
    /** Pulihkan snapshot cancelPending (hapus gagal): jadwalkan ulang. */
    restorePending(snapshot) {
      if (!snapshot) return false;
      schedule(snapshot.value, snapshot.prev);
      return true;
    },
    get confirmed() { return hasConfirmed ? confirmed : undefined; },
    flush,
    async settle() {
      await flush();
    },
    get pending() { return pending != null || saving != null; },
    get sequence() { return seqCounter; },
  };
}
