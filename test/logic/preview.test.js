import test from 'node:test';
import assert from 'node:assert/strict';
import { ownedByTmdb, previewAction, isPreviewStatus } from '../../js/logic/preview.js';

const owned = ownedByTmdb([
  { id: 'arsip-1', tmdb_id: 496243 },
  { id: 'manual-1', tmdb_id: null },
  { id: 'arsip-2', tmdb_id: 1396 },
]);

test('ownedByTmdb hanya memetakan judul TMDB ber-id arsip', () => {
  assert.equal(owned.get(496243), 'arsip-1');
  assert.equal(owned.size, 2);
  assert.equal(ownedByTmdb(null).size, 0);
});

test('poster belum arsip membuka pratinjau, tanpa rating/catatan', () => {
  assert.deepEqual(
    previewAction({ tmdb_id: 693134, type: 'film', title: 'Dune: Part Two' }, owned),
    { kind: 'preview', tmdb_id: 693134, type: 'film' },
  );
  assert.deepEqual(
    previewAction({ tmdb_id: 70523, type: 'series' }, owned),
    { kind: 'preview', tmdb_id: 70523, type: 'series' },
  );
});

test('poster sudah arsip ke detail arsip dari permukaan mana pun', () => {
  assert.deepEqual(
    previewAction({ tmdb_id: 496243, type: 'film' }, owned),
    { kind: 'archive', id: 'arsip-1' },
  );
  assert.deepEqual(
    previewAction({ kind: 'own', id: 'arsip-2', tmdb_id: 1396, type: 'series' }, owned),
    { kind: 'archive', id: 'arsip-2' },
  );
});

test('judul manual tanpa TMDB tidak membuka pratinjau TMDB', () => {
  assert.deepEqual(previewAction({ title: 'Manual', type: 'film' }, owned), { kind: 'none' });
  assert.deepEqual(
    previewAction({ id: 'manual-1', tmdb_id: null, status: 'selesai', type: 'film' }, owned),
    { kind: 'archive', id: 'manual-1' },
  );
  assert.deepEqual(previewAction(null, owned), { kind: 'none' });
  assert.deepEqual(previewAction({ tmdb_id: 0, type: 'film' }, owned), { kind: 'none' });
  assert.deepEqual(previewAction({ tmdb_id: 123, type: 'lain' }, owned), { kind: 'none' });
});

test('status awal pratinjau terbatas tiga pilihan masuk akal', () => {
  assert.equal(isPreviewStatus('mau_ditonton'), true);
  assert.equal(isPreviewStatus('sedang_ditonton'), true);
  assert.equal(isPreviewStatus('selesai'), true);
  assert.equal(isPreviewStatus('dihentikan'), false);
  assert.equal(isPreviewStatus('ngawur'), false);
});
