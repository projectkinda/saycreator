// Round BK: the certification of every style. It DRAWS and MEASURES every style (the 15 built-in styles and 4 styles made from uploaded files) and lists every failure by name; it fixes
// nothing. The harness is tests/image-engine/certify/page.js (read its header for how the accent elements are found and measured).
//  - tier 1 (no photos): every library layout, both variants, with the deck's phone checks (size, edges, words, overlap, flat contrast) and the accent-fill measurement (an accent
//    element needs 3:1 against what is directly behind it; text on an accent fill needs 4.5:1);
//  - tier 2 (photos): text-over-photo layouts through the new-deck path on the hard photos of Round BI, the same ratios as Round BI.
// Two sizes: this spec in the normal list runs a deterministic SAMPLE (every style, every layout, both variants, plain, typical text; 3 photo decks per built-in style) in about
// 15 minutes; `npm run certify` runs the FULL matrix (plain and inverted, typical and maximum text, every photo layout on 6 photos) with CERTIFY_FULL=1 (about 3 hours on one
// worker, so it runs on several). Each mode has its known-gaps list (certify/known-sample.json, certify/known-full.json): a test FAILS when a failure that is not listed appears,
// and also when a listed one no longer fails (take it off the list): the lists can only shrink. The uploaded styles are frozen as the style specs the code-only intake made from
// 4 real files (certify/uploads.json; the files themselves are not in git). FAKE writer: ZERO real model calls.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const FULL = !!process.env.CERTIFY_FULL;
const WRITE = !!process.env.CERTIFY_WRITE;
const OUT = process.env.CERTIFY_OUT ?? '';
const HERE = path.join(process.cwd(), 'tests', 'image-engine', 'certify');
const UPLOADS = JSON.parse(fs.readFileSync(path.join(HERE, 'uploads.json'), 'utf8'));
const KNOWN: Record<string, string[]> = JSON.parse(fs.readFileSync(path.join(HERE, FULL ? 'known-full.json' : 'known-sample.json'), 'utf8'));
const BUILT_IN = ['dark-quiet', 'editorial-collage', 'film-paper', 'glass-gradient', 'hot-flat', 'mono-poster', 'object-neon', 'style-1', 'style-2', 'style-3', 'style-4', 'style-5', 'style-6', 'style-7', 'style-8'];
const STYLES = [...BUILT_IN, ...Object.keys(UPLOADS)];
// the sample's photo decks: three hard photos, three text-over-photo layouts
const SAMPLE_CASES = [['midgrey', 'title-over-photo'], ['split', 'photo-card'], ['brightspot', 'photo-full-caption']];

test.describe.configure({ mode: FULL ? 'parallel' : 'default' });
test.setTimeout((FULL ? 60 : 10) * 60_000);

for (const style of STYLES) {
  test(`BK ${FULL ? 'full' : 'sample'} ${style}: every failure is a known gap, and every known gap still fails`, async ({ page }) => {
    await page.goto('/images/carousel');
    await page.addScriptTag({ path: path.join(HERE, 'page.js') });
    const t1opts = FULL ? { uploads: UPLOADS, keepSvg: OUT ? 'fail' : false } : { uploads: UPLOADS, variants: [0, 1], inverts: [false], lens: ['typical'], keepSvg: OUT ? 'fail' : false };
    const t1: any[] = await page.evaluate(({ style, o }) => (window as any).CERT.tier1(style, o), { style, o: t1opts });
    let t2: any = { rows: [], calls: 0 };
    if (BUILT_IN.includes(style)) t2 = await page.evaluate(({ style, o }) => (window as any).CERT.tier2(style, o), { style, o: FULL ? { keepSvg: OUT ? 'fail' : false } : { cases: SAMPLE_CASES, keepSvg: OUT ? 'fail' : false } });
    const fails: any[] = await page.evaluate(({ t1, t2 }) => (window as any).CERT.failuresOf(t1, t2), { t1, t2: t2.rows });
    // every drawing that the layout accepts must at least be tried: the matrix is the one asked for
    expect(t1.length).toBe(55 * (FULL ? 8 : 2));
    if (BUILT_IN.includes(style)) expect(t2.rows.length).toBe(FULL ? 54 : SAMPLE_CASES.length);
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${style}.json`), JSON.stringify({ style, t1, t2: t2.rows, fails })); }
    const names = [...new Set(fails.map((f) => f.name))].sort();
    if (WRITE) return;
    const known = new Set(KNOWN[style] ?? []);
    const added = names.filter((n) => !known.has(n));
    const gone = [...known].filter((n) => !names.includes(n));
    console.log(`BK ${style}: ${t1.filter((r) => r.drawn).length}/${t1.length} drawn, ${t2.rows.length} photo decks, ${names.length} failures (${known.size} known)`);
    expect(added, `${style}: new failures (not on the known-gaps list)`).toEqual([]);
    expect(gone, `${style}: known gaps that now pass: take them off the list`).toEqual([]);
  });
}
