import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
const headers = Object.fromEntries(vercel.headers[0].headers.map((h) => [h.key, h.value]));
const csp = headers['Content-Security-Policy'];

test('CSP mengizinkan origin yang benar-benar dipakai kode', () => {
  for (const origin of [
    'https://cdn.jsdelivr.net', // supabase-js
    'https://fonts.googleapis.com',
    'https://fonts.gstatic.com',
    'https://nekohqjnrczrnvdxblvm.supabase.co', // auth/rest/functions/storage
    'https://www.youtube-nocookie.com', // trailer embed
  ]) assert.ok(csp.includes(origin), origin);
  assert.match(csp, /img-src[^;]*data:[^;]*blob:[^;]*https:/); // poster data/blob/TMDB/ytimg/manual
  assert.match(csp, /media-src[^;]*blob:/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['X-Frame-Options'], 'DENY');
});

test('landing tanpa JS: reveal tidak opacity 0 dan strip scrollbar custom', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  assert.ok(!/^\s*\.reveal \{ opacity: 0/m.test(html));
  assert.match(html, /html\.js \.reveal \{ opacity: 0/);
  assert.match(html, /classList\.add\('js'\)/);
  assert.ok(!html.includes('.top10::-webkit-scrollbar { display: none; }'));
  assert.match(html, /\.top10::-webkit-scrollbar-thumb/);
});
