// npm run certify [-- --sample] [-- --write-known] [-- --workers N] : Round BK. Runs tests/image-engine/round-bk-certify.spec.ts: the FULL matrix by default (CERTIFY_FULL=1,
// on N workers, default 4; not part of check:specs or the normal spec list), or the sample (--sample). Results go to out/round-bk/<full|sample>/<style>.json (never committed).
// --write-known records the failures of this run as the known-gaps list (tests/image-engine/certify/known-<full|sample>.json) instead of comparing with it: use it only to seed the
// list or after a fix, and read the diff. Zero model calls (the spec uses a fake writer).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const sample = args.includes('--sample');
const write = args.includes('--write-known');
const wi = args.indexOf('--workers');
const workers = wi >= 0 ? Number(args[wi + 1]) : sample ? 1 : 4;
const mode = sample ? 'sample' : 'full';
const out = path.join('out', 'round-bk', mode);
fs.rmSync(out, { recursive: true, force: true });
const env = { ...process.env, CERTIFY_OUT: out, ...(sample ? {} : { CERTIFY_FULL: '1' }), ...(write ? { CERTIFY_WRITE: '1' } : {}) };
const r = spawnSync('npx', ['playwright', 'test', '-c', 'tests/image-engine/playwright.config.ts', 'round-bk-certify', '--reporter=line', `--workers=${workers}`], { stdio: 'inherit', env, shell: true });
if (write) {
  const known = {};
  for (const f of fs.existsSync(out) ? fs.readdirSync(out).filter((x) => x.endsWith('.json')).sort() : []) {
    const j = JSON.parse(fs.readFileSync(path.join(out, f), 'utf8'));
    known[j.style] = [...new Set(j.fails.map((x) => x.name))].sort();
  }
  const file = path.join('tests', 'image-engine', 'certify', `known-${mode}.json`);
  fs.writeFileSync(file, JSON.stringify(known, null, 1) + '\n');
  console.log(`certify: wrote ${file} (${Object.values(known).reduce((a, l) => a + l.length, 0)} known gaps over ${Object.keys(known).length} styles)`);
}
process.exit(r.status ?? 1);
