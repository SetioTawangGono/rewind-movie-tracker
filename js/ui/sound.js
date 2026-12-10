/**
 * Sistem suara ASMR Rewind: sintesis WebAudio, tanpa file audio.
 *
 * Karakter: bioskop malam, kertas arsip, proyektor tua. Lembut,
 * volume rendah, sinematik, tidak norak. Setiap bunyi punya variasi
 * hidup: pitch diacak halus ±3-6%, timing dan intensitas ikut bergeser,
 * beberapa aksi punya varian karakter bergiliran tanpa mengulang
 * varian yang sama dua kali berturut-turut.
 *
 * Aturan main:
 * - Tidak ada bunyi saat halaman dimuat; semua bunyi respons gestur user
 *   (AudioContext baru dibuat/dilanjutkan di dalam gestur itu).
 * - Hover poster SENGAJA tanpa bunyi: hover terjadi puluhan kali saat
 *   menyapu grid, bunyi sekecil apa pun akan mengganggu dan terasa
 *   seperti notifikasi. Suara disimpan untuk aksi yang disengaja.
 * - Toggle "Efek suara" di Pengaturan mengendalikan semuanya.
 *   Belum pernah memilih = ON; pilihan tersimpan dihormati.
 * - Throttle per jenis bunyi + jendela global untuk bunyi pendamping
 *   (toast) supaya tidak bertumpuk dengan bunyi aksi utamanya.
 */

import {
  resolveSoundPreference,
  starFrequency,
  jitter,
  pickVariant,
  shouldPlay,
  stepperRhythm,
  extraLayer,
} from '../logic/sound.js';

export const SOUND_KEY = 'rewind:suara-proyektor';

export function isSoundOn() {
  try {
    return resolveSoundPreference(localStorage.getItem(SOUND_KEY));
  } catch {
    return false;
  }
}

export function setSoundOn(on) {
  try {
    localStorage.setItem(SOUND_KEY, on ? '1' : '0');
  } catch {
    // Penyimpanan tidak tersedia: abaikan.
  }
}

// --- Mesin dasar -----------------------------------------------------------

let ctx = null;
let master = null;
let noiseBuffer = null;
const lastPlayedAt = new Map();
let lastAnyAt = 0;
const lastVariant = new Map();
let stepperState = { streak: 0, lastAt: 0 };

function ensureCtx() {
  if (!isSoundOn()) return null;
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.9;
      // Kompresor lembut menjaga puncak tetap sopan di speaker HP.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.ratio.value = 6;
      master.connect(comp).connect(ctx.destination);
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/**
 * Gerbang throttle. Bunyi pendamping (companion) juga ditahan bila
 * bunyi apa pun baru saja berbunyi, supaya toast tidak menimpa aksi.
 */
function gate(kind, minGapMs, { companion = false } = {}) {
  const now = performance.now();
  if (!shouldPlay(lastPlayedAt.get(kind) ?? -Infinity, now, minGapMs)) return false;
  if (companion && !shouldPlay(lastAnyAt, now, 160)) return false;
  lastPlayedAt.set(kind, now);
  lastAnyAt = now;
  return true;
}

function variant(kind, count) {
  const idx = pickVariant(count, lastVariant.get(kind) ?? -1);
  lastVariant.set(kind, idx);
  return idx;
}

/** Nada osilator dengan amplop lembut. */
function tone({ at = 0, freq, freqEnd, type = 'sine', dur = 0.12, gain = 0.03, attack = 0.005 }) {
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Desis noise terfilter: kertas, film strip, whoosh. */
function noise({ at = 0, dur = 0.08, gain = 0.02, type = 'bandpass', freq = 1800, freqEnd, q = 0.8, attack = 0.004 }) {
  const t0 = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, t0);
  if (freqEnd) filter.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.02);
}

// --- Bunyi per aksi ----------------------------------------------------------

/** +1 episode: dua ketukan proyektor, seperti semula tapi hidup. */
export function playProjectorClick() {
  if (!gate('projector', 90) || !ensureCtx()) return;
  const pitch = jitter(0.05);
  const vol = jitter(0.18);
  const gap = 0.07 * jitter(0.15);
  for (const offset of [0, gap]) {
    tone({
      at: offset, type: 'square', dur: 0.045, gain: 0.03 * vol,
      freq: 1900 * pitch, freqEnd: 700 * pitch, attack: 0.004,
    });
  }
  noise({ dur: 0.03, gain: 0.008 * vol, freq: 3200 * pitch, q: 1.2 });
}

/**
 * Klik tombol utama: 3 varian karakter bergiliran acak.
 * 0 ketuk kayu, 1 klik proyektor tunggal, 2 sentuh kertas tebal.
 */
export function playClick() {
  if (!gate('click', 70) || !ensureCtx()) return;
  const pitch = jitter(0.05);
  const vol = jitter(0.2);
  const v = variant('click', 3);
  if (v === 0) {
    tone({ type: 'triangle', dur: 0.07, gain: 0.045 * vol, freq: 420 * pitch, freqEnd: 180 * pitch, attack: 0.003 });
    noise({ dur: 0.025, gain: 0.012 * vol, freq: 2400 * pitch });
  } else if (v === 1) {
    tone({ type: 'square', dur: 0.04, gain: 0.026 * vol, freq: 1700 * pitch, freqEnd: 650 * pitch, attack: 0.003 });
  } else {
    noise({ dur: 0.06, gain: 0.028 * vol, freq: 1400 * pitch, freqEnd: 900 * pitch, q: 0.6, attack: 0.006 });
    tone({ type: 'sine', dur: 0.05, gain: 0.018 * vol, freq: 300 * pitch, freqEnd: 170 * pitch });
  }
}

/** Chip status/filter/segment dipilih: klik kertas halus. */
export function playChip() {
  if (!gate('chip', 80) || !ensureCtx()) return;
  const pitch = jitter(0.06);
  const vol = jitter(0.2);
  noise({ dur: 0.045, gain: 0.02 * vol, freq: 2600 * pitch, freqEnd: 1700 * pitch, q: 0.7, attack: 0.003 });
  tone({ type: 'sine', dur: 0.05, gain: 0.014 * vol, freq: 880 * pitch, freqEnd: 660 * pitch });
}

/**
 * Bintang rating: denting kaca kecil, nada naik sesuai nilai
 * (tangga pentatonik), timbre bervariasi antar klik.
 * rating null (dihapus) = denting turun pelan.
 */
export function playStar(rating) {
  if (!gate('star', 70) || !ensureCtx()) return;
  const vol = jitter(0.15);
  const v = variant('star', 3);
  if (rating == null) {
    tone({ dur: 0.16, gain: 0.022 * vol, freq: 660 * jitter(0.03), freqEnd: 440, attack: 0.004 });
    return;
  }
  const base = starFrequency(rating) * jitter(0.03);
  // Harmonik kaca: fundamental + oktaf + duodesim, bobot beda per varian.
  const partials = [
    [[1, 0.032], [2, 0.012], [3, 0.005]],
    [[1, 0.028], [2.01, 0.016], [4, 0.004]],
    [[1, 0.03], [2, 0.008], [2.99, 0.009]],
  ][v];
  for (const [mul, g] of partials) {
    tone({ freq: base * mul, dur: 0.34, gain: g * vol, attack: 0.003 });
  }
  noise({ dur: 0.02, gain: 0.006 * vol, freq: 5200, q: 2 });
}

/**
 * Stepper +/-: klik mekanik pelan, naik lebih terang, turun lebih
 * tumpul. Klik beruntun membentuk ritme: nada merangkak naik halus
 * dan tiap langkah ke-4 ada aksen ketuk ekstra.
 */
export function playStepper(delta) {
  if (!gate('stepper', 55) || !ensureCtx()) return;
  stepperState = stepperRhythm(stepperState, performance.now());
  const { accent, pitchMul } = stepperState;
  const pitch = jitter(0.04) * pitchMul * (delta > 0 ? 1.12 : 0.9);
  const vol = jitter(0.18) * (accent ? 1.25 : 1);
  tone({
    type: 'triangle', dur: 0.055, gain: 0.04 * vol,
    freq: 980 * pitch, freqEnd: 520 * pitch, attack: 0.003,
  });
  noise({ dur: 0.03, gain: 0.014 * vol, freq: 3000 * pitch, q: 1 });
  if (accent) {
    tone({
      at: 0.045, type: 'triangle', dur: 0.05, gain: 0.026 * vol,
      freq: 1320 * pitch, freqEnd: 760 * pitch, attack: 0.003,
    });
  }
}

/** Cap stempel di atas kertas: thud rendah + desis kertas. */
function stampThud(vol) {
  const pitch = jitter(0.05);
  tone({ type: 'sine', dur: 0.14, gain: 0.075 * vol, freq: 150 * pitch, freqEnd: 62 * pitch, attack: 0.004 });
  noise({ dur: 0.07, gain: 0.03 * vol, freq: 900 * pitch, freqEnd: 420 * pitch, q: 0.5, attack: 0.003 });
  noise({ at: 0.012, dur: 0.05, gain: 0.014 * vol, freq: 2400 * pitch, q: 0.7 });
}

/** Denting emas kecil, lapisan perayaan. */
function goldDing(at, vol) {
  const base = 1567.98 * jitter(0.03); // G6
  tone({ at, freq: base, dur: 0.4, gain: 0.024 * vol, attack: 0.003 });
  tone({ at, freq: base * 2, dur: 0.26, gain: 0.008 * vol, attack: 0.003 });
  tone({ at: at + 0.09, freq: base * 1.335, dur: 0.36, gain: 0.016 * vol, attack: 0.003 });
}

/** Arsipkan berhasil: cap stempel, kadang denting ekstra. */
export function playArchive() {
  if (!gate('archive', 140) || !ensureCtx()) return;
  const vol = jitter(0.15);
  stampThud(vol);
  if (extraLayer()) goldDing(0.1, vol * 0.8);
}

/** Tamat: stempel menghantam + denting emas, kadang lapisan ekstra. */
export function playDone() {
  if (!gate('done', 200) || !ensureCtx()) return;
  const vol = jitter(0.12);
  stampThud(vol * 1.15);
  goldDing(0.08, vol);
  if (extraLayer()) {
    tone({ at: 0.24, freq: 2093 * jitter(0.03), dur: 0.42, gain: 0.014 * vol, attack: 0.003 });
  }
}

/** Toast sukses: dua not lembut naik. Pendamping, kalah dari aksi utama. */
export function playToastSuccess() {
  if (!gate('toast-ok', 250, { companion: true }) || !ensureCtx()) return;
  const vol = jitter(0.15);
  const base = 783.99 * jitter(0.03); // G5
  tone({ freq: base, dur: 0.18, gain: 0.02 * vol, attack: 0.006 });
  tone({ at: 0.09, freq: base * 1.335, dur: 0.26, gain: 0.018 * vol, attack: 0.006 });
}

/** Galat: bunyi tumpul rendah sekali, tidak menghukum. */
export function playError() {
  if (!gate('error', 300) || !ensureCtx()) return;
  const vol = jitter(0.12);
  tone({
    type: 'triangle', dur: 0.2, gain: 0.04 * vol,
    freq: 196 * jitter(0.03), freqEnd: 147, attack: 0.008,
  });
  noise({ dur: 0.06, gain: 0.01 * vol, freq: 500, freqEnd: 300, q: 0.5 });
}

/** Hapus: sobekan kertas sangat pelan lalu thud rendah. */
export function playDelete() {
  if (!gate('delete', 200) || !ensureCtx()) return;
  const vol = jitter(0.15);
  const pitch = jitter(0.06);
  noise({
    dur: 0.22, gain: 0.026 * vol, type: 'bandpass', q: 0.45, attack: 0.02,
    freq: 3400 * pitch, freqEnd: 1100 * pitch,
  });
  tone({ at: 0.1, type: 'sine', dur: 0.16, gain: 0.045 * vol, freq: 120 * pitch, freqEnd: 58 * pitch, attack: 0.006 });
}

/** Buka/tutup Ctrl+K: whoosh kertas sangat tipis. */
export function playPalette(opening) {
  if (!gate('palette', 150) || !ensureCtx()) return;
  const vol = jitter(0.15);
  const pitch = jitter(0.05);
  noise({
    dur: opening ? 0.18 : 0.14, gain: 0.016 * vol, type: 'bandpass', q: 0.6,
    attack: opening ? 0.05 : 0.03,
    freq: (opening ? 700 : 1900) * pitch,
    freqEnd: (opening ? 2100 : 650) * pitch,
  });
}

/** Panah rel: geser film strip pelan, arah menentukan sapuan. */
export function playRailArrow(dir) {
  if (!gate('rail', 120) || !ensureCtx()) return;
  const vol = jitter(0.18);
  const pitch = jitter(0.05);
  noise({
    dur: 0.16, gain: 0.018 * vol, type: 'bandpass', q: 0.7, attack: 0.04,
    freq: (dir > 0 ? 900 : 2400) * pitch,
    freqEnd: (dir > 0 ? 2600 : 850) * pitch,
  });
  // Lubang sprocket film: dua klik mikro di ujung geseran.
  for (const offset of [0.1, 0.145]) {
    tone({
      at: offset * jitter(0.1), type: 'square', dur: 0.025, gain: 0.012 * vol,
      freq: 2100 * pitch, freqEnd: 900 * pitch, attack: 0.002,
    });
  }
}

/** Geser kartu HP melewati ambang: klik taktil sekali. */
export function playSwipeTick() {
  if (!gate('swipe', 150) || !ensureCtx()) return;
  const pitch = jitter(0.05);
  const vol = jitter(0.15);
  tone({ type: 'triangle', dur: 0.045, gain: 0.038 * vol, freq: 1250 * pitch, freqEnd: 700 * pitch, attack: 0.002 });
  noise({ dur: 0.02, gain: 0.01 * vol, freq: 3600 * pitch, q: 1.4 });
}

/** Login berhasil: proyektor menyala, dengung hangat singkat + ketuk. */
export function playLogin() {
  if (!gate('login', 400) || !ensureCtx()) return;
  const vol = jitter(0.1);
  // Dengung motor proyektor naik pelan.
  tone({ type: 'sawtooth', dur: 0.55, gain: 0.012 * vol, freq: 82, freqEnd: 110, attack: 0.18 });
  tone({ type: 'sine', dur: 0.55, gain: 0.03 * vol, freq: 164, freqEnd: 220, attack: 0.15 });
  // Ketukan reel mulai berputar, lalu denting hangat.
  for (const offset of [0.16, 0.26, 0.34]) {
    tone({
      at: offset * jitter(0.08), type: 'square', dur: 0.035, gain: 0.018 * vol,
      freq: 1600 * jitter(0.05), freqEnd: 700, attack: 0.003,
    });
  }
  tone({ at: 0.38, freq: 1046.5 * jitter(0.02), dur: 0.4, gain: 0.02 * vol, attack: 0.008 });
  tone({ at: 0.47, freq: 1567.98 * jitter(0.02), dur: 0.44, gain: 0.014 * vol, attack: 0.008 });
}

// --- Delegasi klik tombol utama ----------------------------------------------

const SPECIFIC_SELECTOR = [
  '.filter-chip', '.star', '[data-step]', '.rail-arrow', '#delete',
  '[data-arsip]', '.saran-card__add', '.js-plus-episode', '[data-plus]',
  '#hero-done', '#no-rating', '.segment__item', '.tambah-owned',
  '#palette-open', '#bottom-search', '.stars__clear',
].join(',');

let globalAttached = false;

/**
 * Klik tombol utama (.btn emas) di seluruh aplikasi berbunyi ketuk.
 * Tombol dengan bunyi khususnya sendiri dilewati supaya tidak dobel.
 * Idempoten; dipasang shell dan halaman landing/login.
 */
export function attachGlobalSounds() {
  if (globalAttached || typeof document === 'undefined') return;
  globalAttached = true;
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('.btn');
    if (!btn || btn.disabled) return;
    if (btn.classList.contains('btn--ghost') || btn.classList.contains('btn--danger')) return;
    if (btn.closest(SPECIFIC_SELECTOR) || btn.matches(SPECIFIC_SELECTOR)) return;
    playClick();
  });
}
