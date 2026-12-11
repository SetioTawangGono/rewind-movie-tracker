import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveVolume, volumeGain, resolveReduceMotion } from '../../js/logic/prefs.js';
import { titlesToCsv, titlesToJson } from '../../js/logic/export.js';

test('volume: bawaan 75, dijepit 0..100, gain 75 = 1', () => {
  assert.equal(resolveVolume(null), 75);
  assert.equal(resolveVolume('abc'), 75);
  assert.equal(resolveVolume('150'), 100);
  assert.equal(resolveVolume('-5'), 0);
  assert.equal(volumeGain(75), 1);
  assert.equal(volumeGain(0), 0);
});

test('kurangi animasi: tersimpan menang, bawaan ikut sistem', () => {
  assert.equal(resolveReduceMotion('1', false), true);
  assert.equal(resolveReduceMotion('0', true), false);
  assert.equal(resolveReduceMotion(null, true), true);
  assert.equal(resolveReduceMotion(null, false), false);
});

test('ekspor CSV dan JSON dari koleksi', () => {
  const titles = [{ title: 'Parasite, "keluarga"', type: 'film', year: 2019, status: 'selesai', rating: 9, genres: ['Drama', 'Thriller'], notes: 'Bagus' }];
  const csv = titlesToCsv(titles);
  assert.match(csv, /^Judul,Tipe,Tahun,Status,Rating \/10/);
  assert.match(csv, /"Parasite, ""keluarga""",film,2019,selesai,9/);
  assert.match(csv, /Drama; Thriller/);
  const json = JSON.parse(titlesToJson(titles, '2026-12-11T00:00:00Z'));
  assert.equal(json.jumlah_judul, 1);
  assert.equal(json.judul[0].rating, 9);
  assert.equal(titlesToCsv([]).split('\n').length, 1);
});

test('CSV formula injection dinetralkan untuk semua awalan berbahaya', () => {
  const csv = titlesToCsv([
    { title: '=2+5', type: 'film', notes: '+SUM(A1:A2)' },
    { title: '-2+5', type: 'film', notes: '@SUM(A1:A2)' },
    { title: '\t=2+5', type: 'film', notes: '\r=2+5' },
    { title: 'Normal', type: 'film', notes: 'biasa saja' },
  ]);
  assert.match(csv, /'=2\+5/);
  assert.match(csv, /'\+SUM/);
  assert.match(csv, /'-2\+5/);
  assert.match(csv, /'@SUM/);
  assert.match(csv, /'\t=2\+5/);
  assert.ok(!csv.split('\n').some((line) => line.startsWith('=2+5')));
  assert.match(csv, /Normal,film/);
});
