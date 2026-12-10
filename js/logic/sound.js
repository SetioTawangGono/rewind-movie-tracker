/**
 * Logic murni sistem suara ASMR Rewind: preferensi, pemetaan nada,
 * variasi hidup (pitch/timing/intensitas), pilihan varian anti-ulang,
 * throttle, dan pola ritme stepper. Tanpa WebAudio supaya bisa dites.
 */

/**
 * Preferensi suara: pilihan tersimpan selalu dihormati. Belum pernah
 * memilih (null) = ON, karena Kim eksplisit minta efek suara; bunyi
 * tetap hanya muncul sebagai respons gestur user.
 * @param {string|null|undefined} stored nilai localStorage
 * @returns {boolean}
 */
export function resolveSoundPreference(stored) {
  if (stored === '1') return true;
  if (stored === '0') return false;
  return true;
}

/**
 * Nada denting bintang: rating skala 10 (setengah bintang = 1 langkah)
 * dipetakan ke tangga pentatonik naik, jadi klik bintang berurutan
 * terdengar seperti melodi kecil, bukan sirene. 1 = C5, 10 = C7-ish.
 * @param {number} rating 1..10 (boleh .5 tidak, skala database utuh)
 * @returns {number} frekuensi Hz
 */
const STAR_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
export function starFrequency(rating) {
  const step = Math.min(10, Math.max(1, Math.round(rating))) - 1;
  return 523.25 * 2 ** (STAR_SEMITONES[step] / 12);
}

/**
 * Acak halus satu nilai di sekitar 1: pitch ±3-6%, intensitas, timing.
 * @param {number} spread mis. 0.05 = ±5%
 * @param {() => number} [random] 0..1
 * @returns {number} pengali dalam [1-spread, 1+spread]
 */
export function jitter(spread, random = Math.random) {
  const r = Math.min(1, Math.max(0, random()));
  return 1 - spread + r * spread * 2;
}

/**
 * Pilih varian karakter berikutnya tanpa mengulang varian yang sama
 * dua kali berturut-turut.
 * @param {number} count jumlah varian (>=1)
 * @param {number} lastIndex varian terakhir, -1 bila belum ada
 * @param {() => number} [random]
 * @returns {number} indeks varian
 */
export function pickVariant(count, lastIndex, random = Math.random) {
  if (count <= 1) return 0;
  let idx = Math.floor(Math.min(0.999999, Math.max(0, random())) * count);
  if (idx === lastIndex) idx = (idx + 1) % count;
  return idx;
}

/**
 * Throttle: bunyi yang sama (atau bunyi pendamping seperti toast)
 * tidak bertumpuk bila baru saja berbunyi.
 * @param {number} lastAt waktu bunyi terakhir (ms)
 * @param {number} now waktu sekarang (ms)
 * @param {number} minGapMs jarak minimum
 * @returns {boolean} true bila boleh berbunyi
 */
export function shouldPlay(lastAt, now, minGapMs) {
  return now - lastAt >= minGapMs;
}

/**
 * Pola ritme stepper: klik beruntun cepat membentuk rentetan; nada
 * naik halus tiap langkah rentetan dan langkah ke-4, ke-8, dst dapat
 * aksen kecil. Jeda lama mengulang rentetan dari awal.
 * @param {{streak: number, lastAt: number}} state
 * @param {number} now ms
 * @returns {{streak: number, lastAt: number, accent: boolean, pitchMul: number}}
 */
export function stepperRhythm(state, now) {
  const streak = now - state.lastAt <= 450 ? state.streak + 1 : 1;
  return {
    streak,
    lastAt: now,
    accent: streak > 1 && streak % 4 === 0,
    pitchMul: 1 + Math.min(streak - 1, 7) * 0.012,
  };
}

/**
 * Lapisan denting ekstra sesekali untuk arsipkan/tamat: kira-kira
 * 1 dari 3 kali, biar momennya terasa hidup tanpa bisa ditebak.
 * @param {() => number} [random]
 * @returns {boolean}
 */
export function extraLayer(random = Math.random) {
  return random() < 1 / 3;
}

/**
 * Pengali level dasar semua bunyi. Gain per nada di ui/sound.js
 * ditulis kecil (0,01-0,075) supaya perbandingan antar lapisan
 * gampang dibaca; tanpa pengali ini klik tunggal puncaknya cuma
 * ~0,05 dan nyaris tak terdengar, sementara spam klik menumpuk
 * banyak ekor bunyi sampai terdengar besar. Dengan pengali 3,
 * klik tunggal puncaknya ~0,15-0,18: jelas terdengar tapi tetap
 * lembut ASMR, jauh dari keras.
 */
export const LEVEL_BOOST = 3;

/** Batas bunyi komposit yang boleh hidup bersamaan (semua jenis). */
export const MAX_CONCURRENT_SOUNDS = 6;

/** Batas bunyi sejenis yang boleh hidup bersamaan. */
export const MAX_PER_KIND = 2;

/**
 * Normalisasi tumpukan: bunyi baru dilemahkan mengikuti jumlah
 * bunyi yang sedang hidup, jadi total volume saat spam klik
 * stabil dan tidak membesar progresif. Pangkat 0,75 lebih kuat
 * dari equal-power (0,5) karena yang dikeluhkan adalah puncak
 * tumpukan yang membesar. Bunyi pertama selalu skala penuh 1,
 * kedua ~0,59, ketiga ~0,44, dst.
 * @param {number} activeCount bunyi yang sedang hidup
 * @returns {number} pengali gain dalam (0, 1]
 */
export function voiceScale(activeCount) {
  return 1 / (1 + Math.max(0, activeCount)) ** 0.75;
}

/**
 * Bolehkan bunyi baru mulai, dilihat dari batas voice bersamaan?
 * @param {number} activeTotal bunyi hidup semua jenis
 * @param {number} activeKind bunyi hidup sejenis
 * @returns {boolean}
 */
export function canStartSound(activeTotal, activeKind) {
  return activeTotal < MAX_CONCURRENT_SOUNDS && activeKind < MAX_PER_KIND;
}

/**
 * Buang voice yang ekor bunyinya sudah lewat.
 * @template {{endsAt: number}} T
 * @param {T[]} voices
 * @param {number} now ms
 * @returns {T[]} voice yang masih hidup
 */
export function pruneVoices(voices, now) {
  return voices.filter((v) => v.endsAt > now);
}
