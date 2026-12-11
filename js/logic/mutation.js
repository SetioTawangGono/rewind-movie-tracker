/**
 * Antrean mutasi serial per judul: request tidak pernah jalan paralel,
 * jadi respons lama tidak bisa menimpa pilihan yang lebih baru.
 * Kegagalan satu tugas tidak menghentikan tugas berikutnya.
 * Tugas yang menggantung melewati timeout ditolak supaya antrean tidak
 * terkunci selamanya (request aslinya mungkin tetap selesai di server).
 * Barrier (hapus judul) menutup antrean: tugas sesudahnya ditolak.
 */
export function createSerialQueue({ timeoutMs = 15_000 } = {}) {
  let tail = Promise.resolve();
  let seq = 0;
  let active = 0;
  let closed = false;

  function withTimeout(task) {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return task();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error('mutation_timeout');
        err.code = 'mutation_timeout';
        reject(err);
      }, timeoutMs);
    });
    return Promise.race([Promise.resolve().then(task), timeout])
      .finally(() => clearTimeout(timer));
  }

  function enqueue(task) {
    if (closed) {
      const err = new Error('queue_closed');
      err.code = 'queue_closed';
      return Promise.reject(err);
    }
    seq += 1;
    const mySeq = seq;
    active += 1;
    const run = tail.then(() => withTimeout(task), () => withTimeout(task));
    tail = run.then(
      () => { active -= 1; },
      () => { active -= 1; },
    );
    run.seq = mySeq;
    return run;
  }

  return {
    enqueue,
    /** Jalankan tugas terakhir lalu tutup antrean untuk tugas berikutnya. */
    enqueueBarrier(task) {
      const run = enqueue(task);
      closed = true;
      return run;
    },
    close() { closed = true; },
    reopen() { closed = false; },
    async settle() {
      let current;
      do {
        current = tail;
        await current;
      } while (current !== tail);
    },
    get pending() { return active > 0; },
    get sequence() { return seq; },
    get closed() { return closed; },
  };
}

/** Peta antrean per id judul untuk halaman berisi banyak kartu. */
export function createQueueById(opts) {
  const queues = new Map();
  return {
    for(id) {
      if (!queues.has(id)) queues.set(id, createSerialQueue(opts));
      return queues.get(id);
    },
  };
}
