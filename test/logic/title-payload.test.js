import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeTitlePayload, TITLE_INSERT_COLUMNS } from '../../js/logic/title-payload.js';

test('sanitizeTitlePayload membuang backdrop_url dan field asing metadata TMDB', () => {
  const payload = sanitizeTitlePayload({
    tmdb_id: 85271,
    type: 'series',
    title: 'WandaVision',
    year: 2021,
    poster_url: 'https://image.tmdb.org/t/p/w342/p.jpg',
    overview: '...',
    genres: ['Drama'],
    total_seasons: 1,
    total_episodes: 9,
    backdrop_url: 'https://image.tmdb.org/t/p/w1280/b.jpg',
    rating: 8.4,
    extras: { cast: [] },
    status: 'mau_ditonton',
  });
  assert.equal('backdrop_url' in payload, false);
  assert.equal('extras' in payload, false);
  // rating pencarian TMDB ikut terbuang? Tidak: rating adalah kolom
  // titles yang sah (skala 1-10 milik user). Pemanggil tidak pernah
  // mengirim rating dari metadata, jadi nilai apa adanya diteruskan.
  assert.equal(payload.rating, 8.4);
  assert.equal(payload.tmdb_id, 85271);
  assert.equal(payload.status, 'mau_ditonton');
  assert.deepEqual(payload.genres, ['Drama']);
});

test('sanitizeTitlePayload membuang kolom server-managed', () => {
  const payload = sanitizeTitlePayload({
    type: 'film',
    title: 'Parasite',
    id: 'uuid-palsu',
    user_id: 'uuid-lain',
    created_at: '2026-01-01',
    availability: { country: 'ID', platforms: [] },
    availability_updated_at: '2026-01-01',
    scores: { imdb: null },
    scores_updated_at: '2026-01-01',
  });
  assert.deepEqual(Object.keys(payload).sort(), ['title', 'type']);
});

test('sanitizeTitlePayload payload manual/upload tetap utuh', () => {
  const manual = {
    type: 'film',
    title: 'Judul Manual',
    year: 2024,
    poster_url: 'https://example.com/poster.jpg',
    overview: 'Sinopsis',
    genres: ['Aksi'],
    status: 'mau_ditonton',
  };
  assert.deepEqual(sanitizeTitlePayload(manual), manual);
});

test('sanitizeTitlePayload tidak mengirim kunci undefined, null tetap dikirim', () => {
  const payload = sanitizeTitlePayload({ type: 'film', title: 'X', year: undefined, poster_url: null });
  assert.equal('year' in payload, false);
  assert.equal(payload.poster_url, null);
});

test('sanitizeTitlePayload input bukan objek jadi objek kosong', () => {
  assert.deepEqual(sanitizeTitlePayload(null), {});
  assert.deepEqual(sanitizeTitlePayload(undefined), {});
  assert.deepEqual(sanitizeTitlePayload('WandaVision'), {});
});

test('TITLE_INSERT_COLUMNS tidak memuat backdrop_url', () => {
  assert.equal(TITLE_INSERT_COLUMNS.includes('backdrop_url'), false);
});
