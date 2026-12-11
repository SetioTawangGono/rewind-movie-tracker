import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  mapAvailability,
  handleAvailabilityRequest,
} from '../../supabase/functions/_shared/availability.js';

const fixture = JSON.parse(
  readFileSync(new URL('../fixtures/availability.json', import.meta.url), 'utf8'),
);

const BODY = { tmdb_id: 27205, type: 'film', country: 'ID' };
const VALID_KINDS = ['subscription', 'rent', 'buy', 'free'];

const okFetch = (data) => async () => ({ status: 200, json: async () => data });

test('mapAvailability memetakan opsi negara', () => {
  const a = mapAvailability(fixture, 'ID');
  assert.equal(a.country, 'ID');
  assert.deepEqual(a.platforms, [
    { name: 'Netflix', kind: 'subscription', link: 'https://netflix.com/x' },
    { name: 'Prime Video', kind: 'rent', link: 'https://primevideo.com/y' },
  ]);
  assert.ok(a.platforms.every((p) => VALID_KINDS.includes(p.kind)));
});

test('mapAvailability input kosong', () => {
  assert.deepEqual(mapAvailability({}, 'ID'), { country: 'ID', platforms: [] });
});

test('mapAvailability negara tanpa opsi', () => {
  assert.deepEqual(mapAvailability(fixture, 'JP'), { country: 'JP', platforms: [] });
});

test('mapAvailability dedup nama+kind, simpan yang pertama', () => {
  const dup = {
    streamingOptions: {
      ID: [
        { service: { name: 'Netflix' }, type: 'subscription', link: 'https://a.example' },
        { service: { name: 'Netflix' }, type: 'subscription', link: 'https://b.example' },
      ],
    },
  };
  assert.deepEqual(mapAvailability(dup, 'ID').platforms, [
    { name: 'Netflix', kind: 'subscription', link: 'https://a.example' },
  ]);
});

test('mapAvailability menerima kode negara huruf kecil', () => {
  const raw = { streamingOptions: { ID: [{ service: { name: 'Netflix' }, type: 'subscription', link: 'https://a.example' }] } };
  const a = mapAvailability(raw, 'id');
  assert.equal(a.country, 'ID');
  assert.equal(a.platforms.length, 1);
});

test('mapAvailability membaca kunci negara huruf kecil dari API', () => {
  const raw = { streamingOptions: { id: [{ service: { name: 'Netflix' }, type: 'subscription', link: 'https://a.example' }] } };
  assert.equal(mapAvailability(raw, 'ID').platforms.length, 1);
});

test('mapAvailability menormalkan link kosong jadi null', () => {
  const raw = { streamingOptions: { ID: [{ service: { name: 'N' }, type: 'rent', link: '   ' }] } };
  assert.equal(mapAvailability(raw, 'ID').platforms[0].link, null);
});

test('mapAvailability membuang kind tidak valid', () => {
  const raw = {
    streamingOptions: {
      ID: [
        { service: { name: 'X' }, type: 'addon', link: 'https://a.example' },
        { service: { name: 'Y' }, type: 'subscription', link: 'https://b.example' },
      ],
    },
  };
  assert.deepEqual(mapAvailability(raw, 'ID').platforms, [
    { name: 'Y', kind: 'subscription', link: 'https://b.example' },
  ]);
});

test('mapAvailability membuang opsi tanpa nama service', () => {
  const raw = {
    streamingOptions: {
      ID: [
        { service: {}, type: 'subscription', link: 'https://a.example' },
        { type: 'subscription', link: 'https://b.example' },
        { service: { name: 'Z' }, type: 'free' },
      ],
    },
  };
  assert.deepEqual(mapAvailability(raw, 'ID').platforms, [
    { name: 'Z', kind: 'free', link: null },
  ]);
});

test('handleAvailabilityRequest sukses memakai path movie dan header benar', async () => {
  let called;
  const fetchFn = async (url, init) => {
    called = { url, init };
    return { status: 200, json: async () => fixture };
  };
  const res = await handleAvailabilityRequest(BODY, fetchFn, 'SECRET-KEY');

  assert.equal(res.status, 200);
  assert.deepEqual(res.json.availability.platforms, mapAvailability(fixture, 'ID').platforms);
  assert.ok(res.json.availability.updated_at);
  assert.equal(
    called.url,
    'https://streaming-availability.p.rapidapi.com/shows/movie/27205?country=ID',
  );
  assert.equal(called.init.headers['X-RapidAPI-Key'], 'SECRET-KEY');
  assert.equal(called.init.headers['X-RapidAPI-Host'], 'streaming-availability.p.rapidapi.com');
  assert.ok(!JSON.stringify(res).includes('SECRET-KEY'));
});

test('handleAvailabilityRequest series memakai path tv', async () => {
  let url;
  const fetchFn = async (u) => {
    url = u;
    return { status: 200, json: async () => ({}) };
  };
  const res = await handleAvailabilityRequest(
    { ...BODY, type: 'series' },
    fetchFn,
    'k',
  );
  assert.equal(res.status, 200);
  assert.ok(url.includes('/shows/tv/27205?country=ID'));
});

test('handleAvailabilityRequest 429 jadi rate_limited', async () => {
  const res = await handleAvailabilityRequest(
    BODY,
    async () => ({ status: 429, json: async () => ({}) }),
    'SECRET-KEY',
  );
  assert.equal(res.status, 429);
  assert.deepEqual(res.json, { error: 'rate_limited', retry_after_seconds: 60 });
  assert.ok(!JSON.stringify(res).includes('SECRET-KEY'));
});

test('handleAvailabilityRequest kunci motn-key memakai API v4 dan X-API-Key', async () => {
  let called;
  const fetchFn = async (url, init) => {
    called = { url, init };
    return { status: 200, json: async () => ({ streamingOptions: { id: [] } }) };
  };
  const res = await handleAvailabilityRequest(BODY, fetchFn, 'motn-key-abc');
  assert.equal(res.status, 200);
  assert.equal(called.url, 'https://api.movieofthenight.com/v4/shows/movie/27205?country=id');
  assert.equal(called.init.headers['X-API-Key'], 'motn-key-abc');
  assert.equal(called.init.headers['X-RapidAPI-Key'], undefined);
});

test('handleAvailabilityRequest status >=400 jadi upstream', async () => {
  const res = await handleAvailabilityRequest(
    BODY,
    async () => ({ status: 500, json: async () => ({}) }),
    'k',
  );
  assert.equal(res.status, 502);
  assert.deepEqual(res.json, { error: 'upstream' });
});

test('handleAvailabilityRequest fetch melempar jadi upstream', async () => {
  const res = await handleAvailabilityRequest(
    BODY,
    async () => {
      throw new Error('network');
    },
    'k',
  );
  assert.equal(res.status, 502);
  assert.deepEqual(res.json, { error: 'upstream' });
});

test('handleAvailabilityRequest validasi body', async () => {
  const never = async () => {
    throw new Error('fetch tidak boleh dipanggil');
  };
  const bad = [
    null,
    {},
    { ...BODY, tmdb_id: '27205' },
    { ...BODY, tmdb_id: 0 },
    { ...BODY, tmdb_id: -5 },
    { ...BODY, type: 'novel' },
    { ...BODY, country: 'IDN' },
    { ...BODY, country: 42 },
  ];
  for (const body of bad) {
    const res = await handleAvailabilityRequest(body, never, 'k');
    assert.equal(res.status, 400);
    assert.deepEqual(res.json, { error: 'bad_request' });
  }
});

test('audit: array kosong kunci besar tidak menutupi data kunci kecil, dedup case-insensitive', () => {
  const raw = { streamingOptions: {
    ID: [],
    id: [
      { service: { name: 'Netflix' }, type: 'Subscription', link: ' https://netflix.com/x ' },
      { service: { name: 'netflix' }, type: 'subscription', link: 'https://netflix.com/y' },
      { service: { name: 'Jahat' }, type: 'free', link: 'javascript:alert(1)' },
    ],
  } };
  assert.deepEqual(mapAvailability(raw, 'ID').platforms, [
    { name: 'Netflix', kind: 'subscription', link: 'https://netflix.com/x' },
    { name: 'Jahat', kind: 'free', link: null },
  ]);
});

test('audit: kode negara bukan huruf ditolak', async () => {
  const res = await handleAvailabilityRequest(
    { tmdb_id: 1, type: 'film', country: '12' }, okFetch({}), 'k');
  assert.equal(res.status, 400);
});
