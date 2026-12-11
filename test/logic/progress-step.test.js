import test from 'node:test';
import assert from 'node:assert/strict';
import { stepValue, parseProgressValue, createOptimisticSaver } from '../../js/logic/progress-step.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('stepValue bebas ratusan, lantai 0, null jadi 0', () => {
  assert.equal(stepValue(112, 1), 113);
  assert.equal(stepValue(999, 1), 1000);
  assert.equal(stepValue(0, -1), 0);
  assert.equal(stepValue(null, 1), 1);
  assert.equal(stepValue(null, -1), 0);
});

test('optimistic saver debounce: klik beruntun jadi satu simpan nilai terakhir', async () => {
  const saved = [];
  const saver = createOptimisticSaver({ save: async (v) => saved.push(v), rollback: () => {}, delay: 10 });
  saver.schedule(11, 10);
  saver.schedule(12, 11);
  saver.schedule(13, 12);
  await wait(40);
  assert.deepEqual(saved, [13]);
});

test('optimistic saver gagal: rollback ke nilai awal rangkaian', async () => {
  let rolled = null;
  let errored = false;
  const saver = createOptimisticSaver({
    save: async () => { throw new Error('gagal'); },
    rollback: (v) => { rolled = v; },
    onError: () => { errored = true; },
    delay: 10,
  });
  saver.schedule(11, 10);
  saver.schedule(12, 11);
  await wait(40);
  assert.equal(rolled, 10);
  assert.equal(errored, true);
});

test('cancelPending membatalkan simpan tertunda (undo)', async () => {
  const saved = [];
  const saver = createOptimisticSaver({ save: async (v) => saved.push(v), rollback: () => {}, delay: 10 });
  saver.schedule(11, 10);
  assert.deepEqual(saver.cancelPending(), { value: 11, prev: 10 });
  await wait(30);
  assert.deepEqual(saved, []);
});

test('parseProgressValue menolak negatif dan desimal ketikan manual', () => {
  assert.equal(parseProgressValue(''), null);
  assert.equal(parseProgressValue('-3'), 0);
  assert.equal(parseProgressValue('2.9'), 2);
  assert.equal(parseProgressValue('120'), 120);
  assert.equal(parseProgressValue('abc'), null);
});
