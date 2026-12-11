/**
 * Antrean mutasi serial per judul: request tidak pernah jalan paralel,
 * jadi respons lama tidak bisa menimpa pilihan yang lebih baru.
 * Kegagalan satu tugas tidak menghentikan tugas berikutnya.
 * Tugas yang menggantung melewati timeout: AbortSignal-nya dibatalkan
 * (diteruskan pemanggil ke supabase query .abortSignal) dan generasinya
 * ditandai basi, jadi hasil yang mendarat terlambat tidak diterapkan
 * sesudah mutasi baru / delete. Barrier (hapus) menutup antrean dan
 * menaikkan generasi.
 */
export function createSerialQueue({ timeoutMs = 15_000 } = {}) {
  let tail = Promise.resolve();
  let seq = 0;
  let active = 0;
  let closed = false;
  let generation = 0;

  function withTimeout(task, myGeneration) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const ctx = {
      signal: controller?.signal,
      generation: myGeneration,
      isCurrent: () => myGeneration === generation && !controller?.signal?.aborted,
    };
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return task(ctx);
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        // Batalkan request aslinya dan tandai generasi basi supaya
        // penyelesaian terlambat tidak menimpa mutasi yang lebih baru.
        generation += 1;
        controller?.abort();
        const err = new Error('mutation_timeout');
        err.code = 'mutation_timeout';
        reject(err);
      }, timeoutMs);
    });
    return Promise.race([Promise.resolve().then(() => task(ctx)), timeout])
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
    const myGeneration = generation;
    active += 1;
    const run = tail.then(
      () => withTimeout(task, myGeneration),
      () => withTimeout(task, myGeneration),
    );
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
      generation += 1;
      return run;
    },
    close() { closed = true; generation += 1; },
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
    get generation() { return generation; },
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
