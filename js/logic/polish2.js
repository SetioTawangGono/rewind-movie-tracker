/**
 * Logic murni poles ronde 2: ambang geser kartu, model kartu bagikan,
 * state koleksi (filter + scroll), nama view-transition poster.
 */

export const SWIPE_THRESHOLD = 72;

/**
 * Arah aksi geser kartu dari perpindahan horizontal.
 * Kanan = +1 episode, kiri = tandai tamat, di bawah ambang = batal.
 * @param {number} dx
 * @param {number} [threshold]
 * @returns {'plus'|'done'|null}
 */
export function swipeAction(dx, threshold = SWIPE_THRESHOLD) {
  if (!Number.isFinite(dx)) return null;
  if (dx >= threshold) return 'plus';
  if (dx <= -threshold) return 'done';
  return null;
}

/** Progres geseran 0..1 menuju ambang, untuk opasitas latar/label. */
export function swipeProgress(dx, threshold = SWIPE_THRESHOLD) {
  if (!Number.isFinite(dx) || threshold <= 0) return 0;
  return Math.min(1, Math.abs(dx) / threshold);
}

/** Nama view-transition unik per judul, aman untuk id apa pun. */
export function posterTransitionName(id) {
  const safe = String(id ?? '').replace(/[^a-zA-Z0-9_-]/g, '-');
  return safe ? `poster-${safe}` : '';
}

const fmt1 = (n) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(1).replace('.', ',') : null);
const fmt0 = (n) => (typeof n === 'number' && Number.isFinite(n) ? String(Math.round(n)) : null);

/**
 * Model teks kartu arsip yang dibagikan (PNG 1080x1350).
 * Skor yang tidak ada dibuang, catatan dipotong rapi.
 * @param {import('../types.js').Title} t
 * @param {import('../types.js').Scores|null} [scores]
 */
export function shareCardModel(t, scores) {
  const rows = [];
  if (t?.rating != null) rows.push({ label: 'Rating kamu', value: `${t.rating}/10` });
  const imdb = fmt1(scores?.imdb?.rating);
  if (imdb) rows.push({ label: 'IMDb', value: `${imdb}/10` });
  const rt = fmt0(scores?.rottenTomatoes?.tomatometer ?? scores?.rottenTomatoes?.audienceScore);
  if (rt) rows.push({ label: 'Rotten Tomatoes', value: `${rt}%` });
  const mc = fmt0(scores?.metacritic?.metascore);
  if (mc) rows.push({ label: 'Metacritic', value: `${mc}/100` });
  const lb = fmt1(scores?.letterboxd?.rating);
  if (lb) rows.push({ label: 'Letterboxd', value: `${lb}/5` });

  const notes = String(t?.notes ?? '').trim().replace(/\s+/g, ' ');
  return {
    title: String(t?.title ?? 'Tanpa judul'),
    meta: [t?.type === 'series' ? 'Series' : 'Film', t?.year ?? null].filter(Boolean).join(' · '),
    rows,
    notes: notes.length > 180 ? `${notes.slice(0, 177).trimEnd()}…` : notes,
  };
}

export const KOLEKSI_STATE_KEY = 'rewind:koleksi-state';

/** Serialisasi state filter + scroll koleksi untuk sessionStorage. */
export function serializeKoleksiState(state) {
  return JSON.stringify({
    q: String(state?.q ?? ''),
    status: String(state?.status ?? ''),
    type: String(state?.type ?? ''),
    genre: String(state?.genre ?? ''),
    year: String(state?.year ?? ''),
    ratingMin: String(state?.ratingMin ?? ''),
    scrollY: Math.max(0, Math.round(Number(state?.scrollY) || 0)),
  });
}

/** Baca state koleksi; rusak/kosong = null. */
export function parseKoleksiState(raw) {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object') return null;
    // Validasi nilai basi/rusak: status/tipe di luar daftar dibuang,
    // tahun/rating harus angka masuk akal, genre string wajar.
    const status = ['', 'mau_ditonton', 'sedang_ditonton', 'selesai', 'dihentikan'].includes(s.status) ? s.status : '';
    const type = ['', 'film', 'series'].includes(s.type) ? s.type : '';
    const year = /^\d{4}$/.test(String(s.year ?? '')) ? String(s.year) : '';
    const ratingNum = Number(s.ratingMin);
    const ratingMin = Number.isInteger(ratingNum) && ratingNum >= 1 && ratingNum <= 10 ? String(ratingNum) : '';
    const genre = typeof s.genre === 'string' && s.genre.length <= 80 ? s.genre : '';
    return {
      q: typeof s.q === 'string' ? s.q.slice(0, 200) : '',
      status,
      type,
      genre,
      year,
      ratingMin,
      scrollY: Math.max(0, Math.round(Number(s.scrollY) || 0)),
    };
  } catch {
    return null;
  }
}
