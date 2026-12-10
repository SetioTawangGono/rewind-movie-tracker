// Regenerasi js/poster-assets.js dari file WebP lokal di img/posters/.
// Poster sumber: TMDB image CDN (image.tmdb.org/t/p/w342), diunduh sekali,
// dikonversi ke WebP, lalu ditanam sebagai data URI base64 supaya aset
// sendiri (nol API saat runtime) dan bisa ikut push snapshot UTF-8.
// Jalankan: node tools/generate-poster-assets.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const dir = new URL('../img/posters/', import.meta.url);
const names = readdirSync(dir).filter((f) => f.endsWith('.webp')).sort();
const entries = names.map((file) => {
  const name = basename(file, '.webp');
  const b64 = readFileSync(new URL(file, dir)).toString('base64');
  return `  '${name}': 'data:image/webp;base64,${b64}',`;
});
const out = `// GENERATED oleh tools/generate-poster-assets.mjs, jangan edit manual.
// 10 poster film sumber TMDB image CDN (w342), ditanam sebagai data URI
// base64: aset sendiri, nol panggilan API, dan aman untuk push snapshot
// UTF-8 (file WebP biner tidak bisa ikut). Regenerasi: taruh WebP di
// img/posters/ lalu jalankan node tools/generate-poster-assets.mjs.
export const POSTERS = {
${entries.join('\n')}
};

// Isi src semua <img data-poster="nama"> dari map di atas.
export function applyPosterAssets(root = document) {
  root.querySelectorAll('img[data-poster]').forEach((img) => {
    const uri = POSTERS[img.dataset.poster];
    if (uri && img.getAttribute('src') !== uri) img.src = uri;
  });
}
`;
writeFileSync(new URL('../js/poster-assets.js', import.meta.url), out);
console.log(`poster-assets.js: ${names.length} poster, ${out.length} byte`);
