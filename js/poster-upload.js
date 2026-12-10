import { supabase } from './supabase.js';
import {
  resizeDimensions,
  compressionOutput,
  uploadPosterWith,
  POSTER_BUCKET,
} from './logic/poster-upload.js';

/**
 * Kompresi gambar di klien: lebar maks 800px via canvas.
 * Gambar kecil dibiarkan apa adanya. Kegagalan apa pun mengembalikan
 * file asli, upload tetap jalan selama di bawah batas ukuran.
 * @param {File} file
 * @returns {Promise<Blob>} blob siap upload (type menentukan ekstensi)
 */
export async function compressPoster(file) {
  try {
    const bitmap = await loadBitmap(file);
    const { width, height, resized } = resizeDimensions(bitmap.width, bitmap.height);
    if (!resized && file.size <= 1024 * 1024) {
      bitmap.close?.();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas tidak tersedia');
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const out = compressionOutput(file.type);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, out.type, out.quality));
    if (!blob || blob.size === 0) return file;
    // Hasil kompresi yang malah lebih besar dari aslinya tidak dipakai,
    // kecuali gambar memang di-resize (dimensi besar tetap perlu dikecilkan).
    if (!resized && blob.size >= file.size) return file;
    return blob;
  } catch {
    return file;
  }
}

async function loadBitmap(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      return createImageBitmap(file);
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Upload poster ke Supabase Storage bucket publik `posters`,
 * path `<user_id>/<uuid>.<ext>`. Dipanggil saat simpan, bukan saat
 * file dipilih, jadi tidak ada file yatim kalau pengguna batal.
 * @param {File} file
 * @returns {Promise<{url: string, path: string}>}
 */
export function uploadPoster(file) {
  return uploadPosterWith(file, { client: supabase, compress: compressPoster });
}

/** Hapus poster terunggah, mis. judul gagal tersimpan setelah upload. */
export async function removePoster(path) {
  try {
    await supabase.storage.from(POSTER_BUCKET).remove([path]);
  } catch {
    // Pembersihan gagal tidak boleh menutupi error aslinya.
  }
}
