// Round BL: the accent used as a FILL (buttons, step and checklist dots, markers, bars, chips, outlines) is made visible in one place, at the end of styleFromPack, which every way of building a
// style reaches (a preset, a pack from uploaded files, a style spec, the person's colours and brand). An accent under 3:1 against its ground (every stop) or its card moves along its lightness,
// hue kept, to the nearest colour that clears 3:1; the ink on it is re-derived at 4.5:1; each change is a plain note in the style notes (and so in the deck report). A built-in style's own
// accents are checked against the ground only (hand-designed: their card pairing is kept). FAKE writer: ZERO real model calls.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test.setTimeout(4 * 60_000);
const UPLOADS = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'tests', 'image-engine', 'certify', 'uploads.json'), 'utf8'));
const BUILT_IN = ['dark-quiet', 'editorial-collage', 'film-paper', 'glass-gradient', 'hot-flat', 'mono-poster', 'object-neon', 'style-1', 'style-2', 'style-3', 'style-4', 'style-5', 'style-6', 'style-7', 'style-8'];

test('BL1 the accent-fill guard: an uploaded style is fixed with a plain note, a passing style is untouched, hue is kept, a brand colour is fixed through the app path, the ink on the accent reads', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async ({ UPLOADS, BUILT_IN }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const PK: any = await import('/src/reference/pack.ts');
    const CU: any = await import('/src/carousel/layouts/cuts.ts');
    const DR: any = await import('/src/carousel/layouts/draw.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const c = DR.contrast;
    // (a) the uploaded text-poster style (accent #111111 on #141311)
    const up = DL.styleFromPack(PK.packFromStyle(UPLOADS['upload-text-poster']));
    const pal = up.style.palette;
    // (b) every built-in style and the uploaded flat-card style: the guard returns the very same style, no note
    const untouched = [...BUILT_IN, 'upload-flat-card'].map((id) => {
      const pack = UPLOADS[id] ? PK.packFromStyle(UPLOADS[id]) : PR.presetPackFor(id, false, null);
      const { style, notes } = DL.styleFromPack(pack);
      const again = DL.guardAccentFills(style, pack.builtInAccents);
      return { id, same: again.style === style && JSON.stringify(again.style) === JSON.stringify(style), guardNotes: notes.filter((n: string) => /for buttons and dots|Text on the accent/.test(n)) };
    });
    // (c) hue kept on a lightness nudge (the three uploaded styles that fail)
    const hues = ['upload-text-poster', 'upload-whatsapp-photo', 'upload-gradient'].map((id) => {
      const before = UPLOADS[id].palettes[Object.keys(UPLOADS[id].palettes)[0]].accent;
      const s = DL.styleFromPack(PK.packFromStyle(UPLOADS[id])).style.palette;
      return { id, before, after: s.accent, hueBefore: CU.toHsl(before)[0], hueAfter: CU.toHsl(s.accent)[0], satBefore: CU.toHsl(before)[1], ground: s.bg, card: s.surface, onAccent: s.onAccent };
    });
    // (d) the person's brand colours through the app path (a colour scheme on a preset: presetPackFor -> applyBrand -> styleFromPack): a second colour as pale as the ground
    const brandPack = PR.presetPackFor('style-3', false, { name: 'Mine', colours: ['#2D6CDF', '#FAF6F0'] });
    const brand = DL.styleFromPack(brandPack);
    const grounds = [brand.style.palette, ...(brand.style.rhythm ?? [])];
    // the deck report carries the notes (the library's styleNotes): a deck made with the uploaded style
    const plan = { title: 'T', slides: [{ layout: 'statement', fields: { headline: 'Travelling slow' }, accents: [] }, { layout: 'stepper', fields: { title: 'Three habits', steps: ['Walk more', 'Eat local', 'Stay longer'] }, accents: [] }, { layout: 'cta-button', fields: { headline: 'Save this for your trip', button: 'Save this post' }, accents: [] }] };
    let calls = 0;
    const out = await DL.designLibraryDeck({ text: 'Travelling slow. Walk more. Eat local. Stay longer. Save this for your trip.', slides: 3, tone: 'clear', format: 'carousel', keepEverySentence: true }, { pack: PK.packFromStyle(UPLOADS['upload-text-poster']), hasPhoto: false, site: '' }, '@saycreator', { id: 'fake', write: async () => { calls++; return { text: JSON.stringify(plan), ms: 5 }; } }, new AbortController().signal);
    return {
      a: { accent: pal.accent, onAccent: pal.onAccent, bg: pal.bg, card: pal.surface, toGround: c(pal.accent, pal.bg), toCard: c(pal.accent, pal.surface), ink: c(pal.onAccent, pal.accent), notes: up.notes.filter((n: string) => /for buttons and dots|Text on the accent/.test(n)) },
      untouched, hues,
      d: { notes: brand.notes.filter((n: string) => /for buttons and dots/.test(n)), seconds: grounds.filter((g: any) => g.accent2).map((g: any) => ({ a2: g.accent2, min: Math.min(c(g.accent2, g.bg), c(g.accent2, g.surface)) })) },
      deckNotes: (out.designed.library.styleNotes ?? []).filter((n: string) => /for buttons and dots/.test(n)), calls,
    };
  }, { UPLOADS, BUILT_IN });
  // (a) the uploaded style's accent is fixed, with the plain note
  expect(r.a.notes[0]).toBe(`Accent #111111 was too close to the ground #141311 for buttons and dots (1.02:1), so fills use ${r.a.accent} (same hue) (${Math.min(r.a.toGround, r.a.toCard).toFixed(1)}:1).`);
  expect(r.a.toGround).toBeGreaterThanOrEqual(3);
  expect(r.a.toCard).toBeGreaterThanOrEqual(3);
  // (b) a passing style (every built-in one, the uploaded flat card) is left exactly as it was, and says nothing
  for (const u of r.untouched) {
    expect(u.same, `${u.id} unchanged`).toBe(true);
    expect(u.guardNotes, `${u.id}: no guard note`).toEqual([]);
  }
  // (c) the hue is kept on a lightness nudge (within a rounding degree), and the fill reads on the ground and the card
  for (const h of r.hues) {
    // Round BW (approved): only text-poster's accent cannot be seen and is nudged; whatsapp-photo and upload-gradient show (Round J's rule) and keep their accent as a fill
    if (h.id === 'upload-text-poster') expect(h.after, h.id).not.toBe(h.before);
    else expect(h.after, h.id).toBe(h.before);
    if (h.satBefore > 0.05) expect(Math.min(Math.abs(h.hueAfter - h.hueBefore), 360 - Math.abs(h.hueAfter - h.hueBefore)), `${h.id}: hue ${h.hueBefore} -> ${h.hueAfter}`).toBeLessThanOrEqual(3);
  }
  // (d) a brand colour that fails is fixed through the app path, with a note; every second colour now clears 3:1
  expect(r.d.notes.length).toBeGreaterThan(0);
  expect(r.d.notes[0]).toMatch(/^Second colour #FAF6F0 was too close to (the ground|the card) #[0-9A-F]{6} for buttons and dots \(\d\.\d\d:1\), so fills use #[0-9A-F]{6}/);
  for (const s of r.d.seconds) expect(s.min, s.a2).toBeGreaterThanOrEqual(3);
  // (e) the ink on the accent is re-derived and reads at 4.5:1
  expect(r.a.ink).toBeGreaterThanOrEqual(4.5);
  expect(r.a.notes[1]).toMatch(/^Text on the accent #[0-9A-F]{6}: #FFFFFF read \d\.\d:1, so it uses #000000 \(\d+\.\d:1\)\.$/);
  // the deck report says it too (the library's style notes); the fake writer answers the deck (and the retry it may ask for): no real model call
  expect(r.deckNotes).toContain(r.a.notes[0]);
  expect(r.calls).toBeGreaterThanOrEqual(1);
  expect(r.calls).toBeLessThanOrEqual(2);
});
