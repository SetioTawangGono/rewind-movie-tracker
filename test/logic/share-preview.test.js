import test from 'node:test';
import assert from 'node:assert/strict';
import { createShareCardSession } from '../../js/logic/share-preview.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('race toggle catatan: render lama berisi catatan tidak jadi canvas aktif', async () => {
  const painted = [];
  const shared = [];
  const session = createShareCardSession({
    initialCanvas: 'tanpa-catatan-awal',
    draw: async (includeNotes) => {
      await wait(includeNotes ? 30 : 1);
      return includeNotes ? 'DENGAN-CATATAN' : 'tanpa-catatan';
    },
    share: async (canvas, includeNotes) => { shared.push([canvas, includeNotes]); return 'shared'; },
    onPaint: (canvas) => painted.push(canvas),
  });
  const on = session.setIncludeNotes(true);
  const off = session.setIncludeNotes(false);
  await Promise.all([on, off]);
  assert.equal(session.canvas, 'tanpa-catatan');
  assert.deepEqual(painted, ['tanpa-catatan']);
  assert.equal(await session.act(false), 'shared');
  assert.deepEqual(shared, [['tanpa-catatan', false]]);
});

test('aksi saat render toggle belum selesai menggambar ulang toggle terakhir', async () => {
  const shared = [];
  const session = createShareCardSession({
    initialCanvas: 'awal',
    draw: async (includeNotes) => { await wait(15); return includeNotes ? 'catatan' : 'bersih'; },
    share: async (canvas, includeNotes) => { shared.push([canvas, includeNotes]); return 'downloaded'; },
  });
  session.setIncludeNotes(true);
  session.setIncludeNotes(false);
  assert.equal(await session.act(true), 'downloaded');
  assert.deepEqual(shared, [['bersih', false]]);
});

test('double-click bagikan tidak berulang dan tombol ditandai sibuk', async () => {
  let calls = 0;
  const busyStates = [];
  const session = createShareCardSession({
    initialCanvas: 'awal',
    draw: async () => 'awal',
    share: async () => { calls += 1; await wait(20); return 'shared'; },
    onBusy: (b) => busyStates.push(b),
  });
  const first = session.act(false);
  assert.equal(await session.act(false), 'busy');
  assert.equal(await first, 'shared');
  assert.equal(calls, 1);
  assert.deepEqual(busyStates, [true, false]);
});
