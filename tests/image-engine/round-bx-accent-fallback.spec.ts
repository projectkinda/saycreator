// Round BX fix 2: a picture layout drawn without its picture (or phone-frame with a wide one) falls back to a text-only layout. The fallbacks to statement, statement-card and split-text did
// not pass the writer's accent on, so those layouts highlighted the headline's LAST word: "year" instead of "1,52,618 minutes" on a real deck's cover. Every such fallback now keeps the
// writer's accent, in all 15 built-in styles and both variants. (statement-card's second variant is an accent-coloured card with no highlight inside it: nothing is marked there.) No model call.
import { expect, test } from '@playwright/test';

test.setTimeout(6 * 60_000);
const STYLES = ['dark-quiet', 'editorial-collage', 'film-paper', 'glass-gradient', 'hot-flat', 'mono-poster', 'object-neon', 'style-1', 'style-2', 'style-3', 'style-4', 'style-5', 'style-6', 'style-7', 'style-8'];
const WIDE = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="#9FB3C8"/></svg>').toString('base64');
// each fallback with an accent that is NOT the headline's last word (the old pick)
const CASES = [
  { name: 'cover-art, no picture (statement-card)', layout: 'cover-art', fields: { headline: 'A hoodie that flips into a backpack', subtitle: 'One piece. Two jobs.' }, acc: 'hoodie', card: true },
  { name: 'photo-full-caption, no picture (statement)', layout: 'photo-full-caption', fields: { headline: 'The hoodie that becomes a backpack', line: 'Ten seconds, one zip.' }, acc: 'hoodie' },
  { name: 'split-half, no picture (split-text)', layout: 'split-half', fields: { headline: 'Why we built it', body: 'We sewed the bag into the hood, so one layer does both jobs.' }, acc: 'Why' },
  { name: 'title-over-photo, no picture (statement)', layout: 'title-over-photo', fields: { headline: 'I listened for 1,52,618 minutes this year.', line: "That's my 2026 in one number." }, acc: '1,52,618 minutes' },
  { name: 'twin-photos, no picture, no caption (statement)', layout: 'twin-photos', fields: { headline: 'Before and after the trip' }, acc: 'Before' },
  { name: 'photo-grid, no picture (statement-card)', layout: 'photo-grid', fields: { headline: 'What is in the box', line: 'A hoodie, a pouch and a guide.' }, acc: 'What', card: true },
  { name: 'phone-frame, no picture (split-text)', layout: 'phone-frame', fields: { headline: 'Change a headline and nothing reruns.', body: 'Switch the style and your words stay put.' }, acc: 'nothing reruns' },
  { name: 'phone-frame, no picture, no body (statement)', layout: 'phone-frame', fields: { headline: 'Open it and tap start' }, acc: 'Open' },
  { name: 'phone-frame, a wide picture (split-text)', layout: 'phone-frame', fields: { headline: 'Open it and tap start', body: 'The first screen takes ten seconds.', image: WIDE }, acc: 'Open' },
];

test('BX1 a text-only fallback keeps the writer\'s highlight (15 styles x 2 variants)', async ({ page }) => {
  await page.goto('/images/carousel');
  const rows: any[] = await page.evaluate(async ({ STYLES, CASES }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const out: any[] = [];
    for (const c of CASES) {
      for (const s of STYLES) {
        const { style } = DL.styleFromPack(structuredClone(PR.presetPackFor(s, false)));
        for (const v of [0, 1]) {
          const d = await DL.drawOne({ layout: c.layout, fields: c.fields, accents: [c.acc] }, v, style, { handle: '@saycreator', index: 2, total: 7, cut: 'plain', invert: false, density: 'normal' });
          const runs = d.built.layers.filter((l: any) => l.kind === 'text').flatMap((l: any) => (l.runs ?? l.style?.runs ?? []).map((r: any) => String(l.text).slice(r.start, r.end)));
          // a style whose accent device is the italic face marks the words with an italic tspan
          const italic = [...d.built.svg.matchAll(/<tspan[^>]*font-style="italic"[^>]*>([^<]*)<\/tspan>/g)].map((m: any) => m[1]);
          out.push({ name: c.name, style: s, v, marked: [...runs, ...italic].map((x: string) => x.toLowerCase().trim()).filter(Boolean), acc: c.acc.toLowerCase(), card: !!c.card });
        }
      }
    }
    return out;
  }, { STYLES, CASES });
  expect(rows.length).toBe(CASES.length * 30);
  for (const r of rows) {
    const where = `${r.name} / ${r.style} / variant ${r.v + 1}`;
    // the accent card (statement-card, second variant) marks nothing; every other drawing marks exactly the writer's words
    if (r.card && r.v === 1) expect(r.marked, where).toEqual([]);
    else expect(r.marked.join(' '), where).toBe(r.acc);
  }
});
