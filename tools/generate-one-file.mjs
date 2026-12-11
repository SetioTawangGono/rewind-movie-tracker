// Regenerasi file satu-file edge function untuk deploy lewat Supabase
// Dashboard: resilience + shared + wrapper index digabung, import/export
// dibuang. Jalankan: node tools/generate-one-file.mjs [folder-output]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../', import.meta.url);
const outDir = process.argv[2] ?? join(process.env.HOME, 'workspace/your_files/rewind-panel-skor-aktivasi');
mkdirSync(outDir, { recursive: true });

const read = (path) => readFileSync(new URL(path, root), 'utf8');
const stripModule = (code) => code
  .replace(/^import[\s\S]*?from '\.\/resilience\.js';\n/m, '')
  .replace(/^import .*;\n/gm, '')
  .replace(/^export (async function|function|const|let|class)/gm, '$1')
  .replace(/^export \{[^}]*\};?\n/gm, '');

const resilience = stripModule(read('supabase/functions/_shared/resilience.js'));
const jobs = [
  ['search-titles', 'supabase/functions/_shared/tmdb.js', 'TMDB_TOKEN'],
  ['get-scores', 'supabase/functions/_shared/scores.js', 'MDBLIST_KEY + ZAPI_KEY'],
  ['get-availability', 'supabase/functions/_shared/availability.js', 'RAPIDAPI_KEY'],
];

for (const [name, sharedPath, secret] of jobs) {
  const shared = stripModule(read(sharedPath));
  const wrapper = stripModule(read(`supabase/functions/${name}/index.ts`));
  const out = [
    `// ${name}, versi satu file untuk deploy lewat Supabase Dashboard.`,
    `// Sumber asli di repo: supabase/functions/${name}/index.ts + _shared/resilience.js + ${sharedPath.replace('supabase/functions/', '')}`,
    `// Secret: ${secret}. Audit fix: timeout upstream 8 detik, cache TTL in-memory,`,
    '// rate limit per IP in-memory, 429 dibedakan dari data kosong, URL https saja.',
    resilience.trim(),
    '',
    shared.trim(),
    '',
    wrapper.trim(),
    '',
  ].join('\n');
  const file = join(outDir, `${name}-satu-file.ts`);
  writeFileSync(file, out);
  console.log(`${file}: ${out.length} byte`);
}
