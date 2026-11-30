// Round AZ: the photo variety rule measures the deck again after every move. A move can shift the deck's look rotation and so flip other slides' photos to the other side; the rule now runs in
// passes (each measures every photo slide as drawn in its current look, then the neighbour rule and the deck-wide rule), until a pass moves nothing, at most 4; a candidate whose knock-on look
// changes would make a new neighbouring pair with the same arrangement is refused and the next one tried; when the cap is reached the best deck seen is kept and a row says so.
// The deck is built like a real one (a travel post, style-3, 9 slides) where the deck-wide move of slide 2 used to flip slide 5 to "photo right" next to slide 4. FAKE data: zero model calls.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(6 * 60_000);

const S = (layout: string, fields: Record<string, unknown>, accents: string[], more: Record<string, unknown> = {}) => ({ layout, fields, accents, ...more });
const img = (k: number, w = 1600, h = 2400) => `picture:p${k}#w=${w}&h=${h}&fx=0.5&fy=0.5&z=1&k=p`;
/** The real deck's plan before the variety rule: slide 2 is the writer's split-half (the rule moved it to photo-card, which shifted the look rotation). */
const PLAN = [
  S('title-over-photo', { headline: '5 things Portugal taught me', line: 'about travelling slow' }, ['Portugal']),
  S('split-half', { headline: '1. Look up in Sintra', body: 'The yellow palace walls are loud, but the best moment is the small orange cone standing in the pool of light under the arch.', image: img(1) }, ['Look up'], { hint: 5, named: 'p1' }),
  S('statement', { headline: 'Details beat landmarks.' }, ['landmarks']),
  S('headline-body-image', { headline: 'Say yes to the strange ride', body: "We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan, and it's the story everyone asks about.", num: '2', image: img(3) }, ['Say yes'], { hint: 1, named: 'p3' }),
  S('split-half', { headline: '3. See the coast from the water', body: 'From a small boat the Algarve cliffs look twice as tall. Go early, when the golden rock glows against a soft blue sky.', image: img(4) }, ['coast'], { hint: 2, named: 'p4' }),
  S('photo-cover', { headline: '4. Chase the last light in Porto', intro: 'At sunset the narrow street frames the river and the hills across it.', image: img(5, 2400, 1600) }, ['last light'], { hint: 3, named: 'p5' }),
  S('statement-card', { headline: 'Walk down to the water slowly and let the evening do the work.' }, ['evening']),
  S('headline-body-image', { headline: 'Peek into the hidden cave', body: 'Looking down into the cave at the green water and three little boats, I finally understood how big the coast really is.', num: '5', image: img(7) }, ['hidden cave'], { hint: 4, named: 'p7' }),
  S('statement-card', { headline: 'Save this for your next trip', caption: "Then tell me which stop you'd pick first." }, ['Save this']),
];

/** Runs the rule (applyPhotoVariety) on a plan with stand-in photos (sky, ground and a detailed subject) and returns the layouts, the arrangement of every slide as drawn after it, and the rows. */
const run = (page: Page, plan: unknown[]) => page.evaluate(async (plan: any[]) => {
  const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts'); const FA: any = await import('/src/reference/faithful.ts'); const PV: any = await import('/src/carousel/photoVariety.ts');
  const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
  const scene = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = '#9cc3e0'; g.fillRect(0, 0, w, h * 0.55); g.fillStyle = '#5d7f95'; g.fillRect(0, h * 0.55, w, h * 0.45); g.fillStyle = '#c8362b'; g.fillRect(w * 0.35, h * 0.5, w * 0.3, h * 0.22); let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); for (let i = 0; i < 3000; i++) { g.fillStyle = `hsla(${Math.floor(rnd() * 360)}, 40%, ${30 + rnd() * 40}%, 0.3)`; const z = 3 + rnd() * 12; g.fillRect(w * 0.35 + rnd() * w * 0.3, h * 0.5 + rnd() * h * 0.22, z, z); } return c.toDataURL('image/jpeg', 0.9); };
  const PICS: Record<string, string> = {}; const imgs: any[] = [];
  for (const s of plan) { const m = /^picture:([^#]+)#w=(\d+)&h=(\d+)/.exec(String(s.fields.image ?? '')); if (m) { PICS[m[1]] = scene(+m[2], +m[3]); imgs.push({ id: m[1], width: +m[2], height: +m[3], content: 'photo' }); } }
  // (the design code loads the photo library, which sets its own resolver: the stand-ins are set after it)
  FA.setPictureResolver(async (ref: string) => PICS[ref.slice(8).split('#')[0]] ?? null);
  const pack = PR.presetPackFor('style-3', false, null); const { style } = DL.styleFromPack(pack);
  const look = { pack, hasPhoto: true, images: imgs, site: '' };
  const arrangements = async (specs: any[]) => {
    const rot = DL.deckRotation(specs, look, style); const out: string[] = [];
    for (const [i, sp] of specs.entries()) {
      if (!sp.fields.image) { out.push('no photo'); continue; }
      const d = await DL.drawOne(sp, sp.pin?.variant ?? rot.variants[i], style, { handle: '@saycreator', index: i, total: specs.length, cut: rot.cuts[i].cut, invert: rot.cuts[i].invert, density: 'normal', ground: rot.cuts[i].ground });
      out.push(d.built ? PV.arrangementOf(sp.layout, d.built.images) : 'not drawn');
    }
    return out;
  };
  const v = await DL.applyPhotoVariety(plan, look, style, '@saycreator');
  return { layouts: v.specs.map((s: any) => s.layout), specs: v.specs, arr: await arrangements(v.specs), rows: v.rows, swaps: v.swaps, passes: v.passes, settled: v.settled, cap: PV.VARIETY_PASSES };
}, plan as any[]);
const pairs = (arr: string[]) => arr.map((a, k) => (k > 0 && a !== 'no photo' && a === arr[k - 1] ? k + 1 : 0)).filter(Boolean);

test('AZ1 the real deck: the move that shifted the look rotation (slide 5 flipped to "photo right" next to slide 4) is refused; the deck ends with no neighbouring pair on the same side, every word kept', async ({ page }) => {
  await page.goto('/tests/image-engine/harness/index.html');
  const r: any = await run(page, PLAN);
  expect(pairs(r.arr), r.arr.join(' | ')).toEqual([]);
  expect(r.arr[3] === 'photo right' && r.arr[4] === 'photo right', 'slides 4 and 5 are not both "photo right"').toBe(false);
  // the deck-wide rule still holds: at most 3 of the 5 photo slides in one family
  const side = r.arr.filter((a: string) => a === 'photo left' || a === 'photo right').length;
  expect(side).toBeLessThanOrEqual(3);
  expect(r.settled).toBe(true);
  expect(r.passes).toBeGreaterThanOrEqual(2);
  expect(r.passes).toBeLessThanOrEqual(r.cap);
  // every word of every moved slide is kept (a list number in its own field goes in front of the headline)
  const words = (f: any) => Object.entries(f).filter(([k]) => k !== 'image').flatMap(([, v]) => String(v).toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []);
  for (const [k, s] of r.specs.entries()) { const have = new Set(words(s.fields)); for (const w of words(PLAN[k].fields)) expect(have.has(w), `slide ${k + 1}: "${w}"`).toBe(true); }
});

test('AZ2 a deck that is already settled is unchanged, in one pass', async ({ page }) => {
  await page.goto('/tests/image-engine/harness/index.html');
  const plan = [PLAN[0], PLAN[1], PLAN[2], { ...PLAN[5] }, PLAN[6], { ...PLAN[7], pin: { variant: 1 } }, PLAN[8]];
  const r: any = await run(page, plan);
  expect(r.passes).toBe(1);
  expect(r.settled).toBe(true);
  expect(r.swaps).toEqual([]);
  expect(r.layouts).toEqual(plan.map((s: any) => s.layout));
  expect(pairs(r.arr)).toEqual([]);
});

test('AZ3 a layout the person picked is never moved, also when the rule measures again after a move', async ({ page }) => {
  await page.goto('/tests/image-engine/harness/index.html');
  const plan = PLAN.map((s: any, k: number) => (k === 3 || k === 4 ? { ...s, pin: { layout: true } } : s));
  const r: any = await run(page, plan);
  expect(r.layouts[3]).toBe('headline-body-image');
  expect(r.layouts[4]).toBe('split-half');
  expect(r.swaps.some((w: any) => w.slide === 4 || w.slide === 5)).toBe(false);
  expect(r.passes).toBeLessThanOrEqual(r.cap);
});

test('AZ4 the cap: a deck that never settles stops after 4 passes, keeps the best deck it found and says so', async ({ page }) => {
  await page.goto('/tests/image-engine/harness/index.html');
  const r: any = await page.evaluate(async () => {
    const PV: any = await import('/src/carousel/photoVariety.ts');
    PV.familyCapRule.on = false;
    try {
      const ref = (k: number) => `picture:p${k}#w=1600&h=2400&fx=0.5&fy=0.5&z=1&k=p`;
      const sp = (k: number, pin?: unknown) => ({ layout: 'split-half', fields: { headline: `Tip ${k}`, body: 'A small figure on a long path feels bigger.', image: ref(k) }, accents: [], ...(pin ? { pin } : {}) });
      // slide 1 is the person's (never moved); its photo changes side every time the deck is measured: the rule can never settle
      // (slide 2 follows it by moving to the other side, and is on the same side again at the next measure)
      const specs = [sp(0, { layout: true, variant: 0 }), sp(1)];
      const look = { hasPhoto: true, images: [0, 1].map((k) => ({ id: `p${k}`, width: 1600, height: 2400, content: 'photo' })) };
      let epoch = 0;
      const box = (right: boolean, k: number) => ({ images: [{ src: ref(k), x: right ? 425 : 0, y: 116, w: 655, h: 1114, rx: 0 }] });
      const draw = async (s: any, i: number, v: 0 | 1) => { if (i === 0) epoch++; return box(i === 0 ? epoch % 2 === 0 : v === 1, i) as any; };
      const rotate = (deck: any[]) => ({ variants: deck.map(() => 0 as 0 | 1), repeats: new Map<number, string>() });
      const out = await PV.varietyPass(specs, look, draw, rotate);
      return { passes: out.passes, settled: out.settled, rows: out.rows.map((x: any) => x.why), cap: PV.VARIETY_PASSES };
    } finally { PV.familyCapRule.on = true; }
  });
  expect(r.cap).toBe(4);
  expect(r.passes).toBe(4);
  expect(r.settled).toBe(false);
  expect(r.rows).toContain('the photo variety rule did not settle in 4 passes: the best deck it found is kept');
});
