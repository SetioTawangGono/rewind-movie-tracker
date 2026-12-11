import test from 'node:test';
import assert from 'node:assert/strict';
import { createSerialQueue } from '../../js/logic/mutation.js';
import { createOptimisticSaver } from '../../js/logic/progress-step.js';
import { createDebouncedAutosave } from '../../js/logic/polish.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('antrean serial: tugas jalan berurutan walau yang pertama lambat', async () => {
  const order = [];
  const queue = createSerialQueue();
  const a = queue.enqueue(async () => { await wait(30); order.push('a'); });
  const b = queue.enqueue(async () => { order.push('b'); });
  await Promise.all([a, b]);
  assert.deepEqual(order, ['a', 'b']);
});

test('antrean serial: gagal tidak menghentikan tugas berikutnya', async () => {
  const queue = createSerialQueue();
  await assert.rejects(queue.enqueue(async () => { throw new Error('x'); }));
  assert.equal(await queue.enqueue(async () => 42), 42);
});

test('audit race: simpan pertama gagal, nilai lebih baru sukses, UI tidak di-rollback', async () => {
  let ui = 5;
  const saved = [];
  let first = true;
  const saver = createOptimisticSaver({
    delay: 5,
    save: async (v) => {
      await wait(first ? 25 : 1);
      if (first) { first = false; throw new Error('gagal pertama'); }
      saved.push(v);
    },
    rollback: (v) => { ui = v; },
  });
  ui = 6; saver.schedule(6, 5);
  await wait(12); // simpan 6 sedang jalan
  ui = 7; saver.schedule(7, 6);
  await saver.settle();
  assert.deepEqual(saved, [7]);
  assert.equal(ui, 7);
});

test('undo saat request jalan mengantre sesudahnya, hasil akhir nilai undo', async () => {
  const saved = [];
  const saver = createOptimisticSaver({
    delay: 5,
    save: async (v) => { await wait(20); saved.push(v); },
    rollback: () => {},
  });
  saver.schedule(6, 5);
  await wait(10); // sedang menyimpan 6
  const undone = saver.undoTo(5, 6);
  assert.equal(await undone, true);
  assert.deepEqual(saved, [6, 5]);
});

test('autosave catatan serial: save lambat tidak ditimpa save berikutnya', async () => {
  const order = [];
  const autosave = createDebouncedAutosave({
    delay: 5,
    save: async (v) => { await wait(v === 'a' ? 25 : 1); order.push(v); },
  });
  autosave.schedule('a');
  await wait(10);
  autosave.schedule('ab');
  await autosave.flush();
  assert.deepEqual(order, ['a', 'ab']);
});

test('audit undo beruntun: 5 +1 +1 lalu undo ke 6 tersimpan 6, bukan tertinggal 5', async () => {
  let ui = 5;
  let db = 5;
  const saver = createOptimisticSaver({
    delay: 20,
    save: async (v) => { db = v; },
    rollback: (v) => { ui = v; },
  });
  ui = 6; saver.schedule(6, 5);
  ui = 7; saver.schedule(7, 6);
  ui = 6;
  assert.equal(await saver.undoTo(6, 7), true);
  await saver.settle();
  assert.equal(ui, 6);
  assert.equal(db, 6);
});

test('undo ke nilai awal rangkaian cukup membatalkan, tanpa simpan', async () => {
  const saved = [];
  const saver = createOptimisticSaver({
    delay: 20,
    save: async (v) => saved.push(v),
    rollback: () => {},
  });
  saver.schedule(6, 5);
  saver.schedule(7, 6);
  assert.equal(await saver.undoTo(5, 7), true);
  await saver.settle();
  assert.deepEqual(saved, []);
});

test('barrier hapus: tugas sesudah barrier ditolak, tugas sebelum tetap jalan', async () => {
  const order = [];
  const queue = createSerialQueue();
  const before = queue.enqueue(async () => { order.push('sebelum'); });
  const barrier = queue.enqueueBarrier(async () => { order.push('hapus'); });
  await assert.rejects(queue.enqueue(async () => { order.push('sesudah'); }), /queue_closed/);
  await Promise.all([before, barrier]);
  assert.deepEqual(order, ['sebelum', 'hapus']);
});

test('antrean timeout: tugas menggantung ditolak dan tugas berikutnya jalan', async () => {
  const queue = createSerialQueue({ timeoutMs: 20 });
  await assert.rejects(queue.enqueue(() => new Promise(() => {})), /mutation_timeout/);
  assert.equal(await queue.enqueue(async () => 7), 7);
});

test('audit rollback rantai: simpan 6 sukses, 7 gagal, UI 6 bukan 5', async () => {
  let ui = 5; let db = 5;
  const saver = createOptimisticSaver({
    delay: 5,
    save: async (v) => { if (v === 7) throw new Error('gagal 7'); db = v; },
    rollback: (v) => { ui = v; },
  });
  ui = 6; saver.schedule(6, 5);
  await saver.settle();
  ui = 7; saver.schedule(7, 6);
  await saver.settle();
  assert.equal(db, 6);
  assert.equal(ui, 6);
});

test('audit undo gagal: simpan 7 sukses, undo 6 gagal, UI 7', async () => {
  let ui = 5; let db = 5;
  const saver = createOptimisticSaver({
    delay: 5,
    save: async (v) => { if (v === 6) throw new Error('undo gagal'); db = v; },
    rollback: (v) => { ui = v; },
  });
  ui = 7; saver.schedule(7, 5);
  await saver.settle();
  ui = 6;
  assert.equal(await saver.undoTo(6, 7), false);
  assert.equal(db, 7);
  assert.equal(ui, 7);
});

test('cancelPending snapshot dipulihkan sesudah hapus gagal', async () => {
  const saved = [];
  const saver = createOptimisticSaver({ delay: 5, save: async (v) => saved.push(v), rollback: () => {} });
  saver.schedule(9, 8);
  const snapshot = saver.cancelPending();
  assert.deepEqual(snapshot, { value: 9, prev: 8 });
  await wait(15);
  assert.deepEqual(saved, []);
  assert.equal(saver.restorePending(snapshot), true);
  await saver.settle();
  assert.deepEqual(saved, [9]);
});

test('antrean timeout membatalkan signal dan generasi basi', async () => {
  const queue = createSerialQueue({ timeoutMs: 20 });
  let ctx;
  await assert.rejects(queue.enqueue((c) => { ctx = c; return new Promise(() => {}); }), /mutation_timeout/);
  assert.equal(ctx.signal.aborted, true);
  assert.equal(ctx.isCurrent(), false);
  assert.equal(await queue.enqueue(async () => 3), 3);
});
