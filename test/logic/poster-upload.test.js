import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validatePosterFile,
  posterExt,
  posterPath,
  choosePosterSource,
  resizeDimensions,
  compressionOutput,
  formatFileSize,
  POSTER_MAX_BYTES,
} from '../../js/logic/poster-upload.js';
import { uploadPosterWith as uploadPoster } from '../../js/logic/poster-upload.js';

test('validasi poster: jpg/png/webp di bawah 5 MB lolos', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.deepEqual(validatePosterFile({ type, size: 1024 }), { ok: true });
  }
  assert.deepEqual(validatePosterFile({ type: 'image/png', size: POSTER_MAX_BYTES }), { ok: true });
});

test('validasi poster: bukan gambar dan terlalu besar ditolak bahasa Indonesia', () => {
  assert.match(validatePosterFile({ type: 'application/pdf', size: 10 }).error, /JPG, PNG, atau WebP/);
  assert.match(validatePosterFile({ type: 'image/gif', size: 10 }).error, /JPG, PNG, atau WebP/);
  assert.match(
    validatePosterFile({ type: 'image/jpeg', size: POSTER_MAX_BYTES + 1 }).error,
    /Maksimal 5 MB/,
  );
  assert.equal(validatePosterFile(null).ok, false);
  assert.equal(validatePosterFile({ type: 'image/png', size: 0 }).ok, false);
});

test('ekstensi dan path poster per folder pengguna', () => {
  assert.equal(posterExt('image/jpeg'), 'jpg');
  assert.equal(posterExt('image/png'), 'png');
  assert.equal(posterExt('image/webp'), 'webp');
  assert.equal(posterExt('image/gif'), null);
  assert.equal(posterPath('user-123', 'abc-def', 'webp'), 'user-123/abc-def.webp');
});

test('pilihan sumber poster: yang terakhir dipilih menang', () => {
  assert.equal(choosePosterSource({ source: 'file', hasFile: true, url: 'https://x' }), 'file');
  assert.equal(choosePosterSource({ source: 'url', hasFile: true, url: 'https://x' }), 'url');
  assert.equal(choosePosterSource({ source: 'url', hasFile: true, url: '  ' }), 'file');
  assert.equal(choosePosterSource({ source: 'file', hasFile: false, url: 'https://x' }), 'url');
  assert.equal(choosePosterSource({ source: null, hasFile: false, url: '' }), null);
});

test('resize kompresi: lebar maks 800, rasio dijaga, tidak memperbesar', () => {
  assert.deepEqual(resizeDimensions(1600, 2400), { width: 800, height: 1200, resized: true });
  assert.deepEqual(resizeDimensions(600, 900), { width: 600, height: 900, resized: false });
  assert.deepEqual(resizeDimensions(801, 100), { width: 800, height: 100, resized: true });
});

test('format keluaran kompresi: transparansi selamat lewat WebP', () => {
  assert.equal(compressionOutput('image/png').type, 'image/webp');
  assert.equal(compressionOutput('image/webp').ext, 'webp');
  assert.equal(compressionOutput('image/jpeg').type, 'image/jpeg');
  assert.equal(formatFileSize(1536), '2 KB');
  assert.equal(formatFileSize(1.5 * 1024 * 1024), '1,5 MB');
});

function mockClient({ user = { id: 'user-123' }, uploadError = null } = {}) {
  const calls = [];
  return {
    calls,
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    storage: {
      from(bucket) {
        return {
          upload: async (path, blob, opts) => {
            calls.push({ bucket, path, blob, opts });
            return { error: uploadError };
          },
          getPublicUrl: (path) => ({
            data: { publicUrl: `https://contoh.supabase.co/storage/v1/object/public/${bucket}/${path}` },
          }),
        };
      },
    },
  };
}

const file = { name: 'poster.png', type: 'image/png', size: 2048 };

test('uploadPoster sukses: path folder user, public URL kembali', async () => {
  const client = mockClient();
  const blob = { type: 'image/webp', size: 900 };
  const result = await uploadPoster(file, {
    client,
    compress: async () => blob,
    uuid: () => 'uuid-1',
  });
  assert.equal(result.path, 'user-123/uuid-1.webp');
  assert.match(result.url, /\/posters\/user-123\/uuid-1\.webp$/);
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].bucket, 'posters');
  assert.equal(client.calls[0].opts.contentType, 'image/webp');
  assert.equal(client.calls[0].opts.upsert, false);
});

test('uploadPoster gagal storage: error jelas, tidak ada URL', async () => {
  const client = mockClient({ uploadError: { message: 'Bucket not found' } });
  await assert.rejects(
    uploadPoster(file, { client, compress: async (f) => f, uuid: () => 'uuid-2' }),
    /Poster gagal diunggah.*Judul belum tersimpan/,
  );
});

test('uploadPoster tanpa sesi dan file tidak valid ditolak sebelum upload', async () => {
  const client = mockClient({ user: null });
  await assert.rejects(
    uploadPoster(file, { client, compress: async (f) => f }),
    /Sesi masukmu berakhir/,
  );
  assert.equal(client.calls.length, 0);
  await assert.rejects(
    uploadPoster({ name: 'x.pdf', type: 'application/pdf', size: 10 }, { client: mockClient() }),
    /JPG, PNG, atau WebP/,
  );
});
