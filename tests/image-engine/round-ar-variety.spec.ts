// Round AR step 2: no two neighbouring slides with the same photo arrangement (photoVariety.ts). A deck of portrait photos came out as three slides in a row with the photo on the left and
// the words in a column on the right. Now the arrangement is measured on the slides as drawn and only the second slide of a pair changes: its mirror look first, then another layout that
// keeps every word (photo-card last), when the photo still has a good home there. The person's picture or layout and a screenshot are never changed; the same deck comes out the same; the
// notes say what changed. Pictures are made in the page; the writer and the face finder are stand-ins: ZERO model calls.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(5 * 60_000);

const TIPS: [string, string][] = [
  ['Leave room around your subject.', 'A small figure on a long path feels bigger than a close-up.'],
  ['Make eye contact.', 'A face looking straight at the viewer stops a thumb faster than any trick.'],
  ['Frame inside a frame.', 'Shoot through a doorway or a window to push the eye to the middle.'],
  ['Go close on one small thing.', 'One leaf on dark wood beats a whole forest when the light is right.'],
];
const TEXT = ['Four photo tips', ...TIPS.map(([h, b]) => `${h} ${b}`), 'Save this for your next shoot.'].join('\n\n');

/** Portrait photos (900 x 1350), each a figure on a plain wall, the figure high (so a card fits at the bottom). */
const makePics = (page: Page) => page.evaluate(() => {
  const out: Record<string, string> = {};
  ['#2471a3', '#e67e22', '#27ae60', '#8e44ad'].forEach((shirt, k) => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1350; const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 0, 0, 1350); gr.addColorStop(0, '#d9d4cc'); gr.addColorStop(1, '#bdb6aa'); g.fillStyle = gr; g.fillRect(0, 0, 900, 1350);
    const s = 80, cx = 450, cy = 230;
    g.fillStyle = shirt; g.beginPath(); g.ellipse(cx, cy + 2.2 * s, 1.2 * s, 1.8 * s, 0, 0, 7); g.fill();
    g.fillStyle = '#c68b62'; g.beginPath(); g.arc(cx, cy, 0.75 * s, 0, 7); g.fill();
    out[`p${k + 1}`] = c.toDataURL('image/jpeg', 0.92);
  });
  return out;
});

/** The deck: every tip on split-half (the writer's choice in the real run), the pictures placed by the code; `pin` pins slide 3's picture; `shot` makes picture 2 a screenshot. */
async function deck(page: Page, pics: Record<string, string>, o: { pin?: boolean; shot?: boolean; off?: boolean } = {}) {
  return page.evaluate(async ({ pics, TIPS, TEXT, o }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts'); const FA: any = await import('/src/reference/faithful.ts');
    const FF: any = await import('/src/carousel/faceFind.ts'); const PV: any = await import('/src/carousel/photoVariety.ts'); const SC: any = await import('/src/carousel/sourceCheck.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    FA.setPictureResolver(async (ref: string) => (pics as any)[ref.slice(8).split('#')[0]] ?? null);
    FF.setFaceFinder(async () => []);
    PV.photoVarietyRule.on = !o.off;
    const ref = (k: number) => `picture:p${k}#w=900&h=1350&fx=0.5&fy=0.5&z=1&k=p`;
    const plan = { title: 'x', slides: [
      { layout: 'statement', fields: { headline: 'Four photo tips' }, accents: [] },
      ...TIPS.map(([h, b], k) => ({ layout: 'split-half', fields: { headline: h, body: b, ...(o.pin && k === 1 ? { image: ref(2) } : {}) }, accents: [], ...(o.pin && k === 1 ? { pin: { picture: 'p2' } } : {}) })),
      { layout: 'statement', fields: { headline: 'Save this for your next shoot.' }, accents: [] },
    ] };
    const p = { id: 'fake', write: async () => ({ text: JSON.stringify(plan), ms: 5 }) };
    const images = [1, 2, 3, 4].map((k) => ({ id: `p${k}`, width: 900, height: 1350, content: o.shot && k === 2 ? 'screenshot' : 'photo' }));
    const out = await DL.designLibraryDeck({ text: TEXT, slides: 6, tone: 'clear', format: 'carousel', keepEverySentence: true }, { pack: PR.presetPackFor('editorial-collage', false, null), hasPhoto: true, images, site: '' }, '', p, new AbortController().signal);
    PV.photoVarietyRule.on = true;
    FF.setFaceFinder(null);
    const lib = out.designed.library;
    const slides = lib.plan.specs.map((s: any, i: number) => {
      const b = out.designed.slides[String(i)]?.built;
      return { layout: s.layout, arrangement: PV.arrangementOf(s.layout, b?.images), picture: String(s.fields.image ?? '').replace(/^picture:([^#]+).*/, '$1') };
    });
    const texts = lib.plan.specs.map((_: any, i: number) => SC.visibleTextOf(out.designed.slides[String(i)]?.built?.layers ?? []));
    return { slides, rows: lib.photoVariety ?? [], notes: out.designed.notes.filter((n: string) => /already had the/.test(n)), miss: SC.sourceNotOnSlidesOf(TEXT, texts).count, specs: JSON.stringify(lib.plan.specs) };
  }, { pics, TIPS, TEXT, o });
}

test('ARV1 four portrait tips in a row: no two neighbours with the same photo arrangement, every word kept, the notes say what changed; without the rule they all match', async ({ page }) => {
  await page.goto('/images/carousel');
  const pics = await makePics(page);
  const off: any = await deck(page, pics, { off: true });
  const on: any = await deck(page, pics);
  const arr = (r: any) => r.slides.slice(1, 5).map((s: any) => s.arrangement);
  // without the rule: the same arrangement on neighbours (the real run's problem)
  const offPairs = arr(off).filter((a: string, k: number, all: string[]) => k > 0 && a === all[k - 1]).length;
  expect(offPairs, JSON.stringify(off.slides)).toBeGreaterThan(0);
  // with the rule: none
  const a = arr(on);
  for (let k = 1; k < a.length; k++) expect(a[k], JSON.stringify(on.slides)).not.toBe(a[k - 1]);
  expect(on.miss).toBe(0);
  expect(on.notes.length).toBeGreaterThan(0);
  expect(on.notes[0]).toMatch(/^Pictures: slide \d \S+ -> \S+ \(the slide before already had the photo (left|right)[^)]*: now the [^,]+, every word kept\)$/);
  expect(on.rows.some((r: any) => r.to)).toBe(true);
});

test('ARV2 the same deck comes out the same', async ({ page }) => {
  await page.goto('/images/carousel');
  const pics = await makePics(page);
  const a: any = await deck(page, pics);
  const b: any = await deck(page, pics);
  expect(b.specs).toBe(a.specs);
});

test('ARV3 the pass: the mirror look comes first; the person\'s picture or layout is never changed; a screenshot is never moved', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const PV: any = await import('/src/carousel/photoVariety.ts');
    const spec = (k: number, extra: any = {}) => ({ layout: 'split-half', fields: { headline: 'A headline', body: 'A line of text.', image: `picture:p${k}#w=900&h=1350&fx=0.5&fy=0.5&z=1&k=p` }, accents: [], ...extra });
    const look = (shot = false) => ({ hasPhoto: true, images: [1, 2].map((k) => ({ id: `p${k}`, width: 900, height: 1350, content: shot && k === 2 ? 'screenshot' : 'photo' })) });
    // split-half: look 1 the photo on the left (half the slide), look 2 on the right: both fill their slot
    const draw = async (sp: any, _i: number, v: number) => (sp.layout === 'split-half' ? { images: [{ src: sp.fields.image, x: v === 0 ? 0 : 425, y: 116, w: 655, h: 1114, rx: 0 }] } : null);
    const rotate = (deck: any[]) => ({ variants: deck.map(() => 0), repeats: new Map() });
    const mirror = await PV.varietyPass([spec(1), spec(2)], look(), draw, rotate);
    const pinned = await PV.varietyPass([spec(1), spec(2, { pin: { picture: 'p2' } })], look(), draw, rotate);
    const chosen = await PV.varietyPass([spec(1), spec(2, { pin: { layout: true } })], look(), draw, rotate);
    const shot = await PV.varietyPass([spec(1), spec(2)], look(true), draw, rotate);
    // a picture the CODE placed (by its name, or the photo-shape step) is not the person's choice: the slide may still change its look
    const named = await PV.varietyPass([spec(1), spec(2, { named: 'p2', shaped: 'p2' })], look(), draw, rotate);
    return { mirror: mirror.rows, mirrorVariant: mirror.specs[1].pin?.variant, pinned: pinned.rows, chosen: chosen.rows, shot: shot.rows, named: named.rows };
  });
  expect(r.mirror).toEqual([{ slide: 2, from: { layout: 'split-half', arrangement: 'photo left' }, to: { layout: 'split-half', arrangement: 'photo right' }, why: 'the slide before already had the photo left: now the photo right, every word kept' }]);
  expect(r.mirrorVariant).toBe(1);
  expect(r.pinned[0].to).toBeNull();
  expect(r.pinned[0].why).toMatch(/kept: you chose this slide's picture or layout/);
  expect(r.chosen[0].to).toBeNull();
  expect(r.shot[0].to).toBeNull();
  expect(r.shot[0].why).toMatch(/kept: a screenshot is never moved by this rule/);
  expect(r.named[0].to).toEqual({ layout: 'split-half', arrangement: 'photo right' });
});

test('ARV4 the pass itself: the arrangement read from the picture boxes; with no good other look or layout the slide is kept and says why', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const PV: any = await import('/src/carousel/photoVariety.ts');
    const A = (layout: string, x: number, y: number, w: number, h: number) => PV.arrangementOf(layout, [{ x, y, w, h }]);
    const kinds = {
      left: A('split-half', 0, 116, 655, 1114), right: A('split-half', 425, 116, 655, 1114), top: A('split-half', 0, 116, 1080, 675), bottom: A('headline-body-image', 51, 700, 978, 520),
      whole: A('title-over-photo', 0, 116, 1080, 1134), card: A('photo-card', 0, 116, 1080, 1134), several: PV.arrangementOf('twin-photos', [{ x: 51, y: 300, w: 470, h: 590 }, { x: 559, y: 300, w: 470, h: 590 }]), none: PV.arrangementOf('statement', []),
    };
    // a stub deck: two slides drawn with the photo on the left whatever is asked: nothing else fits, so the second slide is kept
    const spec = (k: number) => ({ layout: 'split-half', fields: { headline: 'A headline', body: 'A line of text.', image: `picture:p${k}#w=900&h=1350&fx=0.5&fy=0.5&z=1&k=p` }, accents: [] });
    const look = { hasPhoto: true, images: [{ id: 'p1', width: 900, height: 1350, content: 'photo' }, { id: 'p2', width: 900, height: 1350, content: 'photo' }] };
    const draw = async (sp: any) => (sp.layout === 'split-half' ? { images: [{ src: sp.fields.image, x: 0, y: 116, w: 655, h: 1114, rx: 0 }] } : null);
    const rotate = (deck: any[]) => ({ variants: deck.map(() => 0), repeats: new Map() });
    const out = await PV.varietyPass([spec(1), spec(2)], look, draw, rotate);
    return { kinds, rows: out.rows, swaps: out.swaps };
  });
  expect(r.kinds).toEqual({ left: 'photo left', right: 'photo right', top: 'photo band at the top', bottom: 'photo band at the bottom', whole: 'photo over the whole slide', card: 'photo under a text card', several: 'several photos', none: 'no photo' });
  expect(r.swaps).toEqual([]);
  expect(r.rows).toEqual([{ slide: 2, from: { layout: 'split-half', arrangement: 'photo left' }, to: null, why: 'the slide before already had the photo left; kept: no other look or layout shows this photo well with every word kept' }]);
});
