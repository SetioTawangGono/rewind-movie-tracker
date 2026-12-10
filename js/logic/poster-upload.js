/**
 * Logika murni upload poster form manual: validasi file, nama path
 * Storage, pilihan sumber poster, dan ukuran hasil kompresi.
 * Tidak menyentuh DOM, jaringan, atau Supabase, jadi bisa dites langsung.
 */

export const POSTER_MAX_BYTES = 5 * 1024 * 1024;
export const POSTER_MAX_WIDTH = 800;
export const POSTER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const EXT_BY_TYPE = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * @param {{type?: string, size?: number}|null|undefined} file
 * @returns {{ok: true} | {ok: false, error: string}}
 */
export function validatePosterFile(file) {
  if (!file) return { ok: false, error: 'Pilih file gambar dulu.' };
  if (!POSTER_TYPES.includes(file.type)) {
    return { ok: false, error: 'File harus gambar JPG, PNG, atau WebP.' };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'File gambar kosong atau rusak. Pilih file lain.' };
  }
  if (file.size > POSTER_MAX_BYTES) {
    return { ok: false, error: 'Gambar terlalu besar. Maksimal 5 MB.' };
  }
  return { ok: true };
}

/** @param {string} type mime @returns {string|null} ekstensi tanpa titik */
export function posterExt(type) {
  return EXT_BY_TYPE[type] ?? null;
}

/**
 * Path di bucket posters: folder per pengguna, nama acak.
 * @param {string} userId @param {string} uuid @param {string} ext
 */
export function posterPath(userId, uuid, ext) {
  return `${userId}/${uuid}.${ext}`;
}

/**
 * Sumber poster yang dipakai: yang terakhir dipilih pengguna.
 * @param {{source: 'file'|'url'|null, hasFile: boolean, url: string}} state
 * @returns {'file'|'url'|null}
 */
export function choosePosterSource({ source, hasFile, url }) {
  const hasUrl = String(url ?? '').trim() !== '';
  if (source === 'file' && hasFile) return 'file';
  if (source === 'url' && hasUrl) return 'url';
  if (hasFile) return 'file';
  if (hasUrl) return 'url';
  return null;
}

/**
 * Ukuran canvas kompresi: lebar maks 800, rasio dipertahankan,
 * gambar yang sudah kecil tidak diperbesar.
 * @returns {{width: number, height: number, resized: boolean}}
 */
export function resizeDimensions(width, height, maxWidth = POSTER_MAX_WIDTH) {
  const w = Math.max(1, Math.round(width) || 1);
  const h = Math.max(1, Math.round(height) || 1);
  if (w <= maxWidth) return { width: w, height: h, resized: false };
  return { width: maxWidth, height: Math.max(1, Math.round((h * maxWidth) / w)), resized: true };
}

/**
 * Format keluaran kompresi: PNG/WebP jadi WebP supaya transparansi
 * selamat, JPEG tetap JPEG.
 * @param {string} type mime asal
 * @returns {{type: string, ext: string, quality: number}}
 */
export function compressionOutput(type) {
  if (type === 'image/png' || type === 'image/webp') {
    return { type: 'image/webp', ext: 'webp', quality: 0.85 };
  }
  return { type: 'image/jpeg', ext: 'jpg', quality: 0.85 };
}

/** Ukuran file ringkas buat label file terpilih, mis. "1,2 MB". */
export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export const POSTER_BUCKET = 'posters';

/**
 * Inti upload poster dengan client dan kompresi disuntikkan, jadi bisa
 * dites dengan mock. Dipanggil saat simpan, bukan saat file dipilih.
 * @param {{name?: string, type: string, size: number}} file
 * @param {{client: object, compress: (f: object) => Promise<{type: string}>, uuid?: () => string}} deps
 * @returns {Promise<{url: string, path: string}>}
 * @throws {Error} pesan Indonesia siap tampil ke pengguna
 */
export async function uploadPosterWith(file, { client, compress, uuid = () => crypto.randomUUID() }) {
  const valid = validatePosterFile(file);
  if (!valid.ok) throw new Error(valid.error);

  const { data: { user } = {}, error: authError } = await client.auth.getUser();
  if (authError || !user?.id) {
    throw new Error('Sesi masukmu berakhir. Masuk lagi, lalu coba simpan ulang.');
  }

  const blob = await compress(file);
  const ext = posterExt(blob.type) ?? posterExt(file.type) ?? 'jpg';
  const path = posterPath(user.id, uuid(), ext);

  const { error } = await client.storage
    .from(POSTER_BUCKET)
    .upload(path, blob, { contentType: blob.type || file.type, upsert: false });
  if (error) {
    throw new Error(
      'Poster gagal diunggah. Periksa koneksimu, atau pakai tautan poster saja. Judul belum tersimpan.',
    );
  }

  const { data } = client.storage.from(POSTER_BUCKET).getPublicUrl(path);
  if (!data?.publicUrl) {
    throw new Error('Poster terunggah tapi tautannya gagal dibuat. Judul belum tersimpan.');
  }
  return { url: data.publicUrl, path };
}
