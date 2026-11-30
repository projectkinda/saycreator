// Round AW part 2: the deck-wide photo variety rule. With 3 or more photo slides, one family of arrangements (a side split, left or right, counts as one) holds at most half of them,
// rounded up. The slide that moves is the one whose change leaves no two photo slides in a row in the same family (the fewest such pairs), the earlier one on a tie; every word kept, a
// good home for the photo, no new repeat in the layout rotation; never the person's picks. The deck is a real one (a travel post, 5 tips, 5 photos: 4 portrait, 1 landscape) whose photo
// slides were 4 side splits of 5. FAKE writers: ZERO real model calls; pictures made in the page.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(6 * 60_000);

const TEXT = `5 things Portugal taught me about travelling slow

1. Look up in Sintra
The yellow palace walls are loud, but the best moment is the small orange cone standing in the pool of light under the arch. Details beat landmarks.

2. Say yes to the strange ride
We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan, and it's the story everyone asks about.

3. See the coast from the water
From a small boat the Algarve cliffs look twice as tall. Go early, when the golden rock glows against a soft blue sky.

4. Chase the last light in Porto
At sunset the narrow street frames the river and the hills across it. Walk down to the water slowly and let the evening do the work.

5. Peek into the hidden cave
Looking down into the cave at the green water and three little boats, I finally understood how big the coast really is.

Save this for your next trip, then tell me which stop you'd pick first.`;
const S = (layout: string, fields: Record<string, unknown>, picture?: number) => ({ layout, fields, accents: [] as string[], ...(picture ? { picture } : {}) });
// the writer's first answer of the real deck
const FIRST = { title: 'Travelling slow in Portugal', slides: [
  S('statement', { kicker: '5 things', headline: 'Portugal taught me about travelling slow' }),
  S('split-half', { headline: 'Look up in Sintra', body: 'The yellow palace walls are loud, but the best moment is the small orange cone standing in the pool of light under the arch.' }, 5),
  S('statement', { headline: 'Details beat landmarks.' }),
  S('headline-body-image', { num: '2', headline: 'Say yes to the strange ride', body: 'We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan.' }, 1),
  S('split-half', { headline: 'See the coast from the water', body: 'From a small boat the Algarve cliffs look twice as tall. Go early, when the golden rock glows against a soft blue sky.' }, 2),
  S('photo-cover', { headline: 'Chase the last light in Porto', intro: 'At sunset the narrow street frames the river and the hills across it. Walk down to the water slowly.' }, 3),
  S('headline-body-image', { num: '5', headline: 'Peek into the hidden cave', body: 'Looking down into the cave at the green water and three little boats, I finally understood how big the coast really is.' }, 4),
  S('cta-pair', { headline: 'Save this for your next trip', button1: 'Save this', button2: 'Tell me which stop', line2: "Then tell me which stop you'd pick first." }),
] };
const IMAGES = [['p1', 1600, 2400, 'yellow car crossing rushing river'], ['p2', 1600, 2400, 'golden rock cliffs over calm sea'], ['p3', 2400, 1600, 'old town street leading to river'], ['p4', 1600, 2400, 'boats in green sea cave'], ['p5', 1600, 2400, 'yellow building with stone archway']].map(([id, width, height, label]) => ({ id, width, height, label, content: 'photo' }));

/** Synthetic photos (a sky, a ground and a detailed subject block), the deck code with a fake writer, and the arrangement family of every slide as drawn. */
async function deck(page: Page, o: { cap: boolean }) {
  await page.goto('/images/carousel');
  return page.evaluate(async ({ TEXT, FIRST, IMAGES, cap }) => {
    const scene = (w: number, h: number, sy: number) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
      g.fillStyle = '#9cc3e0'; g.fillRect(0, 0, w, h * 0.55); g.fillStyle = '#5d7f95'; g.fillRect(0, h * 0.55, w, h * 0.45);
      const sx = 0.5 * w, cy = sy * h, sw = w * 0.3, sh = h * 0.24;
      g.fillStyle = '#c8362b'; g.fillRect(sx - sw / 2, cy - sh / 2, sw, sh);
      for (let i = 0; i < 40; i++) { g.fillStyle = i % 2 ? '#ffe9a8' : '#2a2a2a'; g.fillRect(sx - sw / 2 + (i % 8) * sw / 8 + 4, cy - sh / 2 + Math.floor(i / 8) * sh / 5 + 4, sw / 16, sh / 10); }
      return c.toDataURL('image/jpeg', 0.9);
    };
    const pics: Record<string, string> = { p1: scene(1600, 2400, 0.55), p2: scene(1600, 2400, 0.6), p3: scene(2400, 1600, 0.6), p4: scene(1600, 2400, 0.6), p5: scene(1600, 2400, 0.5) };
    const FA: any = await import('/src/reference/faithful.ts');
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts'); const SC: any = await import('/src/carousel/sourceCheck.ts'); const PV: any = await import('/src/carousel/photoVariety.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    // Round BA: the stand-ins are set after the design code is loaded: it loads the photo library, which sets its own resolver when it loads; set before, the stand-ins were replaced
    // whenever the page had not loaded the photo library yet, every picture read failed (and stayed failed in the picture caches), and the card was placed without seeing the photo
    FA.setPictureResolver(async (ref: string) => pics[ref.slice(8).split('#')[0]] ?? null);
    for (const id of Object.keys(pics)) if (!(await FA.resolvePictureRef(`picture:${id}`))) throw new Error(`stand-in picture ${id} cannot be read: the picture resolver was replaced`); // Round BB: never silently
    PV.familyCapRule.on = cap;
    try {
      let calls = 0;
      const p = { id: 'fake', write: async () => { calls++; return { text: JSON.stringify(FIRST), ms: 5 }; } };
      const look = { pack: PR.presetPackFor('style-3', false, null), hasPhoto: true, images: IMAGES, site: '' };
      const out = await DL.designLibraryDeck({ text: TEXT, slides: 7, tone: 'clear', format: 'carousel', keepEverySentence: true }, look, '', p, new AbortController().signal);
      const lib = out.designed.library;
      const texts = lib.plan.specs.map((_: any, i: number) => SC.visibleTextOf(out.designed.slides[String(i)]?.built?.layers ?? []));
      const arr = lib.plan.specs.map((s: any, i: number) => { const b = out.designed.slides[String(i)]?.built; return b?.images?.length ? PV.arrangementOf(s.layout, b.images) : null; });
      const fams = arr.map((a: string | null) => (a ? PV.familyOf(a) : null));
      (window as any).__deck = { lib, look };
      return { calls, layouts: lib.layouts, arr, fams, rows: lib.photoVariety ?? [], notes: out.designed.notes as string[], miss: SC.sourceNotOnSlidesOf(TEXT, texts).count };
    } finally { PV.familyCapRule.on = true; }
  }, { TEXT, FIRST, IMAGES, cap: o.cap });
}

test('AWV1 the real deck: 4 side splits of 5 photo slides is over the limit (3); one slide moves so the photo slides do not repeat a family twice in a row where it can; every word kept; one writer call', async ({ page }) => {
  const before: any = await deck(page, { cap: false });
  const r: any = await deck(page, { cap: true });
  expect(r.calls).toBe(1);
  const photo = (x: any) => x.fams.filter(Boolean);
  // before: the rule off, 4 of 5 photo slides in the side-split family
  expect(photo(before).filter((f: string) => f === 'side split').length).toBe(4);
  // after: at most 3 (half of 5, rounded up)
  expect(photo(r)).toHaveLength(5);
  expect(photo(r).filter((f: string) => f === 'side split').length).toBeLessThanOrEqual(3);
  const moved = r.rows.filter((x: any) => /photo slides had the side split \(at most 3\)/.test(x.why));
  expect(moved).toHaveLength(1);
  expect(moved[0].to).not.toBeNull();
  expect(moved[0].why).toMatch(/^4 of the deck's 5 photo slides had the side split \(at most 3\): now the .+, every word kept$/);
  expect(r.notes.some((n: string) => n.includes(moved[0].why))).toBe(true);
  // the slide that moved: of the side-split slides that can move with every word kept and a good home for the photo, the change that leaves the fewest pairs in a row of one family,
  // the earlier slide on a tie. Round BA: slide 2 cannot move: its move to photo-card shifts the deck's look rotation and flips slide 5 to "photo right" next to slide 4 (the knock-on
  // refusal of Round AZ); slide 4's card would cover its photo's subject at the top and at the bottom; slide 5 moves (1 pair left in a row of one family, slide 7 would leave 2)
  expect(moved[0].slide).toBe(5);
  // Round BA: the reason for the change: no two neighbouring slides with the photo on the same side
  const same = r.arr.map((a: string | null, k: number) => (k > 0 && a && a === r.arr[k - 1] ? `${k}-${k + 1}: ${a}` : '')).filter(Boolean);
  expect(same, r.arr.join(' | ')).toEqual([]);
  expect(r.miss).toBe(0);
});

test('AWV2 the person\'s picks are never moved: with every side-split slide chosen by the person, nothing moves and the row says why', async ({ page }) => {
  await deck(page, { cap: false });
  const r: any = await page.evaluate(async () => {
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PV: any = await import('/src/carousel/photoVariety.ts');
    const { lib, look } = (window as any).__deck;
    const specs = lib.plan.specs.map((s: any) => (s.fields.image ? { ...s, pin: { ...s.pin, layout: true } } : s));
    const v = await DL.applyPhotoVariety(specs, look, lib.style, '');
    PV.familyCapRule.on = true;
    return { same: v.specs.map((s: any) => s.layout).join() === specs.map((s: any) => s.layout).join(), rows: v.rows.map((x: any) => x.why) };
  });
  expect(r.same).toBe(true);
  expect(r.rows.some((w: string) => /photo slides had the side split \(at most 3\); kept: none of them can move/.test(w))).toBe(true);
});

test('AWV3 two photo slides are not a deck-wide repeat: the rule needs 3 or more photo slides', async ({ page }) => {
  await deck(page, { cap: false });
  const r: any = await page.evaluate(async () => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const { lib, look } = (window as any).__deck;
    // keep two side-split slides with photos; the others lose their photos (text-only forms)
    const sides = lib.plan.specs.map((s: any, i: number) => (/split-half|headline-body-image/.test(s.layout) && s.fields.image ? i : -1)).filter((i: number) => i >= 0).slice(0, 2);
    const specs = lib.plan.specs.map((s: any, i: number) => (s.fields.image && !sides.includes(i) ? { ...s, layout: 'prose', fields: { heading: String(s.fields.headline ?? ''), p1: String(s.fields.body ?? s.fields.intro ?? '') } } : s));
    const v = await DL.applyPhotoVariety(specs, look, lib.style, '');
    return { same: v.specs.map((s: any) => s.layout).join() === specs.map((s: any) => s.layout).join(), famRows: v.rows.filter((x: any) => /photo slides had/.test(x.why)).length };
  });
  expect(r.same).toBe(true);
  expect(r.famRows).toBe(0);
});
