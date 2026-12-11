// Regenerasi file satu-file edge function untuk deploy lewat Supabase
// Dashboard: resilience + shared + wrapper index digabung, import/export
// dibuang. Tanpa argumen menulis supabase/functions/one-file/*.ts di repo;
// dengan folder argumen menulis *-satu-file.ts ke folder itu.
// Jalankan: node tools/generate-one-file.mjs [folder-output]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const stripModule = (code, path = '?') => {
  const stripped = code
    .replace(/^import[\s\S]*?from '\.\/resilience\.js';\n/m, '')
    .replace(/^import[\s\S]*?from '\.\.\/_shared\/(?:resilience|tmdb|scores|availability)\.js';\n/gm, '')
    .replace(/^export (async function|function|const|let|class)/gm, '$1')
    .replace(/^export \{[^}]*\};?\n/gm, '');
  // Gagal keras, jangan buang import tak dikenal diam-diam: one-file
  // hasil deploy bisa kehilangan dependensi tanpa ada yang sadar.
  const leftover = stripped.match(/^import .*$/m) ?? stripped.match(/^export .*$/m);
  if (leftover) {
    throw new Error(`import/export tidak dikenal di ${path}: ${leftover[0]} — perbarui generator dulu`);
  }
  return stripped;
};

export const ONE_FILE_JOBS = [
  ['search-titles', 'supabase/functions/_shared/tmdb.js', 'TMDB_TOKEN'],
  ['get-scores', 'supabase/functions/_shared/scores.js', 'MDBLIST_KEY + ZAPI_KEY'],
  ['get-availability', 'supabase/functions/_shared/availability.js', 'RAPIDAPI_KEY'],
];

/** Isi persis satu file deploy untuk fungsi `name`. */
export function buildOneFile(name) {
  const job = ONE_FILE_JOBS.find(([n]) => n === name);
  if (!job) throw new Error(`fungsi tidak dikenal: ${name}`);
  const [, sharedPath, secret] = job;
  const resilience = stripModule(read('supabase/functions/_shared/resilience.js'), '_shared/resilience.js');
  const shared = stripModule(read(sharedPath), sharedPath);
  const wrapper = stripModule(read(`supabase/functions/${name}/index.ts`), `${name}/index.ts`);
  return [
    `// ${name}, versi satu file untuk deploy lewat Supabase Dashboard.`,
    `// Sumber asli di repo: supabase/functions/${name}/index.ts + _shared/resilience.js + ${sharedPath.replace('supabase/functions/', '')}`,
    `// Secret: ${secret}. Timeout upstream 8 detik, cache TTL in-memory`,
    '// (parsial hanya menit), rate limit per IP sesudah cache hit,',
    '// 429 dibedakan dari data kosong, URL https saja.',
    resilience.trim(),
    '',
    shared.trim(),
    '',
    wrapper.trim(),
    '',
  ].join('\n');
}

function main() {
  const outArg = process.argv[2];
  const outDir = outArg ?? new URL('supabase/functions/one-file/', root).pathname;
  mkdirSync(outDir, { recursive: true });
  for (const [name] of ONE_FILE_JOBS) {
    const out = buildOneFile(name);
    const file = join(outDir, outArg ? `${name}-satu-file.ts` : `${name}.ts`);
    writeFileSync(file, out);
    console.log(`${file}: ${out.length} byte`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
