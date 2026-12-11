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
