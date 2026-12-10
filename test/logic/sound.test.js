import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveSoundPreference,
  starFrequency,
  jitter,
  pickVariant,
  shouldPlay,
  stepperRhythm,
  extraLayer,
  LEVEL_BOOST,
  MAX_CONCURRENT_SOUNDS,
  MAX_PER_KIND,
  voiceScale,
  canStartSound,
  pruneVoices,
} from '../../js/logic/sound.js';

test('preferensi: tersimpan dihormati, belum memilih = ON', () => {
  assert.equal(resolveSoundPreference('1'), true);
  assert.equal(resolveSoundPreference('0'), false);
  assert.equal(resolveSoundPreference(null), true);
  assert.equal(resolveSoundPreference(undefined), true);
  assert.equal(resolveSoundPreference('aneh'), true);
});

test('nada bintang naik monoton mengikuti nilai', () => {
  let prev = 0;
  for (let rating = 1; rating <= 10; rating++) {
    const f = starFrequency(rating);
    assert.ok(f > prev, `rating ${rating} harus lebih tinggi`);
    prev = f;
  }
  assert.equal(starFrequency(0), starFrequency(1));
  assert.equal(starFrequency(99), starFrequency(10));
});

test('jitter pitch selalu dalam rentang ±spread', () => {
  for (const spread of [0.03, 0.05, 0.06]) {
    for (const r of [0, 0.25, 0.5, 0.75, 1]) {
      const v = jitter(spread, () => r);
      assert.ok(v >= 1 - spread && v <= 1 + spread, `${v} di luar ±${spread}`);
    }
  }
  assert.equal(jitter(0.05, () => 0.5), 1);
});

test('varian tidak mengulang yang sama dua kali berturut-turut', () => {
  let last = -1;
  // Random yang selalu menunjuk indeks yang sama persis.
  for (let i = 0; i < 50; i++) {
    const idx = pickVariant(3, last, () => 0.1);
    assert.notEqual(idx, last);
    assert.ok(idx >= 0 && idx < 3);
    last = idx;
  }
  // Random acak semu berurutan.
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  last = -1;
  for (let i = 0; i < 200; i++) {
    const idx = pickVariant(3, last, rand);
    assert.notEqual(idx, last);
    last = idx;
  }
  assert.equal(pickVariant(1, 0, () => 0.9), 0);
});

test('throttle menahan bunyi yang terlalu rapat', () => {
  assert.equal(shouldPlay(1000, 1050, 120), false);
  assert.equal(shouldPlay(1000, 1120, 120), true);
  assert.equal(shouldPlay(0, 5000, 120), true);
});

test('stepper beruntun membentuk ritme, jeda mengulang', () => {
  let s = { streak: 0, lastAt: 0 };
  s = stepperRhythm(s, 1000);
  assert.equal(s.streak, 1);
  assert.equal(s.accent, false);
  s = stepperRhythm(s, 1200);
  s = stepperRhythm(s, 1400);
  s = stepperRhythm(s, 1600);
  assert.equal(s.streak, 4);
  assert.equal(s.accent, true);
  assert.ok(s.pitchMul > 1);
  const capped = stepperRhythm({ streak: 30, lastAt: 1600 }, 1700);
  assert.ok(capped.pitchMul <= 1 + 7 * 0.012);
  s = stepperRhythm(s, 5000);
  assert.equal(s.streak, 1);
  assert.equal(s.pitchMul, 1);
});

test('lapisan ekstra hanya sesekali', () => {
  assert.equal(extraLayer(() => 0.1), true);
  assert.equal(extraLayer(() => 0.9), false);
});

test('level dasar: klik tunggal jelas terdengar, tidak keras', () => {
  // Puncak klik kayu = nada 0,045 + noise 0,012 sebelum pengali.
  const clickPeak = (0.045 + 0.012) * LEVEL_BOOST;
  assert.ok(clickPeak >= 0.12, `puncak klik ${clickPeak} terlalu kecil`);
  assert.ok(clickPeak <= 0.25, `puncak klik ${clickPeak} terlalu keras`);
  // Bunyi terkeras (thud stempel) tetap di bawah ambang kompresor.
  assert.ok(0.075 * LEVEL_BOOST < 0.3);
});

test('normalisasi daya: bunyi pertama penuh, spam tidak membesar', () => {
  assert.equal(voiceScale(0), 1);
  assert.ok(Math.abs(voiceScale(1) - 1 / 2 ** 0.75) < 1e-9);
  assert.ok(voiceScale(2) < voiceScale(1));
  assert.ok(voiceScale(5) < voiceScale(2));
  // Jumlah puncak semua voice bersamaan jauh di bawah penjumlahan
  // linear (yang bikin spam lama-lama jadi besar).
  let sum = 0;
  for (let active = 0; active < MAX_CONCURRENT_SOUNDS; active++) {
    sum += voiceScale(active);
  }
  assert.ok(sum < MAX_CONCURRENT_SOUNDS * 0.55, `total spam ${sum} masih membesar`);
});

test('batas voice bersamaan dan sejenis', () => {
  assert.equal(canStartSound(0, 0), true);
  assert.equal(canStartSound(MAX_CONCURRENT_SOUNDS - 1, 0), true);
  assert.equal(canStartSound(MAX_CONCURRENT_SOUNDS, 0), false);
  assert.equal(canStartSound(0, MAX_PER_KIND - 1), true);
  assert.equal(canStartSound(0, MAX_PER_KIND), false);
});

test('voice yang ekornya lewat dibuang dari hitungan', () => {
  const voices = [
    { kind: 'click', endsAt: 900 },
    { kind: 'star', endsAt: 1500 },
    { kind: 'done', endsAt: 1000 },
  ];
  assert.deepEqual(pruneVoices(voices, 1000).map((v) => v.kind), ['star']);
  assert.equal(pruneVoices(voices, 2000).length, 0);
  assert.equal(pruneVoices([], 1000).length, 0);
});
