/**
 * Antrean mutasi serial per judul: request tidak pernah jalan paralel,
 * jadi respons lama tidak bisa menimpa pilihan yang lebih baru.
 * Kegagalan satu tugas tidak menghentikan tugas berikutnya.
 */
export function createSerialQueue() {
  let tail = Promise.resolve();
  let seq = 0;
  let active = 0;

  return {
    /**
     * @template T
     * @param {() => Promise<T>} task
     * @returns {Promise<T>}
     */
    enqueue(task) {
      seq += 1;
      const mySeq = seq;
      active += 1;
      const run = tail.then(task, task);
      // Tail tidak pernah reject, supaya antrean tetap hidup sesudah gagal.
      tail = run.then(
        () => { active -= 1; },
        () => { active -= 1; },
      );
      run.seq = mySeq;
      return run;
    },
    /** Tunggu semua tugas yang sudah masuk antrean selesai. */
    async settle() {
      let current;
      do {
        current = tail;
        await current;
      } while (current !== tail);
    },
    get pending() { return active > 0; },
    get sequence() { return seq; },
  };
}

/** Peta antrean per id judul untuk halaman berisi banyak kartu. */
export function createQueueById() {
  const queues = new Map();
  return {
    for(id) {
      if (!queues.has(id)) queues.set(id, createSerialQueue());
      return queues.get(id);
    },
  };
}
