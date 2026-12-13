import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { buildOneFile, ONE_FILE_JOBS } from '../../tools/generate-one-file.mjs';

// Mock modul jaringan detail: titles/profile/supabase diganti stub,
// sisanya modul asli. Loader data-URL, tanpa jaringan.
const loader = `
export async function resolve(specifier, context, next) {
  if (specifier.endsWith('/titles.js') || specifier === '../titles.js') {
    return { url: 'mock:titles', shortCircuit: true };
  }
  if (specifier.endsWith('/profile.js') || specifier === '../profile.js') {
    return { url: 'mock:profile', shortCircuit: true };
  }
  if (specifier.endsWith('/supabase.js') || specifier === '../supabase.js') {
    return { url: 'mock:supabase', shortCircuit: true };
  }
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (url === 'mock:titles') return { format: 'module', shortCircuit: true, source: \`
    export async function getTitle(id) {
      return globalThis.__smokeTitle ?? null;
    }
    export async function updateTitle(id, patch) { return { id, ...patch }; }
    export async function deleteTitle() {}
    export async function listTitles() { return []; }
    export async function addTitle() { return { title: null, error: 'unknown' }; }
  \` };
  if (url === 'mock:profile') return { format: 'module', shortCircuit: true, source: \`
    export async function getProfile() { return { display_name: 'Kim', country: 'ID' }; }
    export async function updateProfile() {}
  \` };
  if (url === 'mock:supabase') return { format: 'module', shortCircuit: true, source: \`
    export const supabase = { functions: { invoke: async () => ({ data: null, error: new Error('offline') }) } };
  \` };
  return next(url, context);
}`;
register(`data:text/javascript,${encodeURIComponent(loader)}`);

class FakeEl {
  constructor() {
    this.innerHTML = '';
    this.textContent = '';
    this.value = '';
    this.hidden = false;
    this.disabled = false;
    this.dataset = {};
    this.style = { setProperty() {} };
    this.classList = { add() {}, remove() {}, toggle: () => false, contains: () => false };
    this.children = new Map();
  }
  querySelector(sel) {
    if (!this.children.has(sel)) this.children.set(sel, new FakeEl());
    return this.children.get(sel);
  }
  querySelectorAll() { return []; }
  addEventListener() {}
  setAttribute() {}
  focus() {}
  closest() { return null; }
}

test('smoke detail: judul tidak ditemukan tampil empty state', async () => {
  globalThis.__smokeTitle = null;
  globalThis.location = { search: '?id=tidak-ada' };
  globalThis.document = { body: new FakeEl(), addEventListener() {} };
  const { initDetail } = await import('../../js/pages/detail.js');
  const main = new FakeEl();
  await initDetail(main, () => {});
  assert.match(main.innerHTML, /Judul tidak ditemukan/);
});

test('smoke detail: film ditemukan merender panel Arsipku dan rating', async () => {
  globalThis.__smokeTitle = {
    id: 't1', type: 'film', title: 'Parasite', year: 2019, poster_url: null,
    overview: 'Sinopsis', genres: ['Drama'], tmdb_id: null, status: 'selesai',
    rating: 9, notes: 'catatan', finished_on: '2026-01-01',
    current_season: null, current_episode: null, total_seasons: null,
    total_episodes: null, availability: null, scores: null, created_at: '2026-01-01',
  };
  globalThis.location = { search: '?id=t1' };
  globalThis.document = { body: new FakeEl(), addEventListener() {} };
  const { initDetail } = await import('../../js/pages/detail.js');
  const main = new FakeEl();
  await initDetail(main, () => {});
  assert.match(main.innerHTML, /Parasite/);
  assert.match(main.innerHTML, /Arsipku/);
  assert.match(main.innerHTML, /Rating kamu/);
  assert.match(main.innerHTML, /Bagikan kartu/);
});

test('smoke login: wiring reset jujur, tab terkunci, hash dibersihkan', () => {
  const html = readFileSync(new URL('../../login.html', import.meta.url), 'utf8');
  assert.match(html, /parseAuthHash\(location\.hash\)/);
  assert.match(html, /resetRequestOutcome\(result\)/);
  assert.match(html, /canLeaveResetMode\(mode, 'masuk'\)/);
  assert.match(html, /tabMasuk\.disabled = m === 'reset'/);
  assert.match(html, /history\.replaceState/);
  assert.match(html, /Batalkan reset, kembali masuk/);
  assert.ok(!html.includes("result.code === 'over_request_rate_limit'"));
});

test('smoke login: poster asli TMDB w185, fallback ubin tipografi', () => {
  const html = readFileSync(new URL('../../login.html', import.meta.url), 'utf8');
  const posters = html.match(/<img class="auth-collage__poster"[^>]*>/g) ?? [];
  assert.equal(posters.length, 10);
  for (const img of posters) {
    assert.match(img, /src="https:\/\/image\.tmdb\.org\/t\/p\/w185\/[\w-]+\.jpg"/);
    assert.match(img, /alt=""/);
    assert.match(img, /loading="(eager|lazy)"/);
    // Gambar gagal: img dibuang, ubin tipografi di belakangnya tampil.
    assert.match(img, /onerror="this\.remove\(\)"/);
  }
  // Poster tidak boleh kembali lewat bundle data-URI 360KB.
  assert.ok(!html.includes('poster-assets'));
});

test('one-file repo persis hasil generator, tanpa drift', () => {
  for (const [name] of ONE_FILE_JOBS) {
    const onDisk = readFileSync(
      new URL(`../../supabase/functions/one-file/${name}.ts`, import.meta.url), 'utf8',
    );
    assert.equal(onDisk, buildOneFile(name), name);
    assert.ok(!/^import /m.test(onDisk), `${name} tanpa import`);
    assert.ok(!/^export /m.test(onDisk), `${name} tanpa export`);
  }
});

test('smoke pratinjau mobile: chip platform wrap, konten modal tidak meluber', () => {
  const css = readFileSync(new URL('../../css/components.css', import.meta.url), 'utf8');
  // Akar overflow 13 Des: .row flex nowrap + empat chip platform
  // min-content 415px membuat konten modal 464px di viewport 410px.
  assert.match(css, /\.detail__platforms \{ flex-wrap: wrap; min-width: 0; max-width: 100%; \}/);
  assert.match(css, /\.detail__platforms \.chip \{ max-width: 100%; overflow-wrap: anywhere; \}/);
  assert.match(css, /\.preview__scroll \{ overflow-y: auto; overflow-x: clip;/);
  assert.match(css, /\.preview__layout > \*, \.preview__panels > \*, \.preview__panel-stack > \* \{ min-width: 0; \}/);
  assert.match(css, /\.preview__panels \{ grid-template-columns: minmax\(0, 1fr\); \}/);
});
