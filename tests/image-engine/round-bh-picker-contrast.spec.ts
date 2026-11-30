// Round BH: the photo-contrast repair (Round T/V: a plate or the other ink behind the page chrome, centred by Round AY) runs on every one-slide redraw too, not only on a new deck and a whole-deck
// redraw. A slide switched to photo-card in the layout picker got no plate and no contrast row (report 10: "2 / 9" at 1.62:1). Now choiceDraw (designLibraryPick.ts), the one function every
// one-slide path and the picker tiles call, measures and repairs the drawing, and the deck report's row and notes for that slide are the ones of the new drawing.
// The deck is report 10's (style-3, 9 slides); the pictures are stand-ins of the same sizes, slide 2's light yellow/orange across the top centre. FAKE writer: ZERO real model calls.
import { expect, test } from '@playwright/test';

test.setTimeout(8 * 60_000);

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
const S = (layout: string, fields: Record<string, unknown>, accents: string[] = [], picture?: number) => ({ layout, fields, accents, ...(picture ? { picture } : {}) });
const SINTRA = { headline: '1. Look up in Sintra', body: 'The yellow palace walls are loud, but the best moment is the small orange cone standing in the pool of light under the arch.' };
const plan = (slide2: unknown) => ({ title: 'Portugal taught me about travelling slow', slides: [
  S('cover-sticker', { headline: '5 things Portugal taught me about travelling slow' }),
  slide2,
  S('statement', { headline: 'Details beat landmarks.' }),
  S('split-half', { headline: '2. Say yes to the strange ride', body: "We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan, and it's the story everyone asks about." }, [], 1),
  S('headline-body-image', { headline: 'See the coast from the water', body: 'From a small boat the Algarve cliffs look twice as tall. Go early, when the golden rock glows against a soft blue sky.', num: '3' }, [], 2),
  S('photo-full-caption', { headline: '4. Chase the last light in Porto' }, [], 3),
  S('prose', { p1: 'At sunset the narrow street frames the river and the hills across it. Walk down to the water slowly and let the evening do the work.' }),
  S('split-half', { headline: '5. Peek into the hidden cave', body: 'Looking down into the cave at the green water and three little boats, I finally understood how big the coast really is.' }, [], 4),
  S('statement-card', { headline: 'Save this for your next trip', caption: "then tell me which stop you'd pick first." }),
] });
const CARD_START = plan(S('photo-card', SINTRA, ['Look up'], 5));
const HBI_START = plan(S('headline-body-image', SINTRA, ['Look up'], 5));

test('BH1 every one-slide path repairs the page chrome over the photo the way a new deck does, and the report row and notes follow the drawing; an unreadable picture still refuses photo-card', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async ({ TEXT, CARD_START, HBI_START }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const FA: any = await import('/src/reference/faithful.ts');
    const PK: any = await import('/src/carousel/designLibraryPick.ts');
    const PC: any = await import('/src/carousel/photoContrast.ts');
    const CA: any = await import('/src/carousel/photoCard.ts');
    const IM: any = await import('/src/carousel/layouts/images.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    // stand-ins set AFTER the imports above (presets.ts loads the picture library, which sets its own resolver)
    const sizes: Record<string, [number, number]> = { p1: [1600, 2400], p2: [1600, 2400], p3: [2400, 1600], p4: [1600, 2400], p5: [1600, 2400], q5: [1600, 2400] };
    const labels: Record<string, string> = { p1: 'yellow car crossing rushing river', p2: 'golden rock cliffs over calm sea', p3: 'old town street leading to river', p4: 'boats in green sea cave', p5: 'yellow building with stone archway', q5: 'yellow building with stone archway' };
    const data: Record<string, string> = {};
    const broken = new Set<string>();
    const sintra = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = '#3b3530'; g.fillRect(0, 0, w, h); const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#f6d46a'); gr.addColorStop(0.5, '#f8c873'); gr.addColorStop(1, '#f3b65a'); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.34); g.fillStyle = '#e0873a'; g.fillRect(w * 0.45, h * 0.22, w * 0.1, h * 0.1); return c.toDataURL('image/jpeg', 0.92); };
    const pic = (i: number, w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = `hsl(${i * 70},40%,40%)`; g.fillRect(0, 0, w, h); return c.toDataURL('image/jpeg', 0.9); };
    Object.entries(sizes).forEach(([id, [w, h]], i) => { data[id] = id === 'p5' || id === 'q5' ? sintra(w, h) : pic(i, w, h); });
    FA.setPictureResolver(async (ref: string) => { const id = ref.slice('picture:'.length).split('#')[0]; return broken.has(id) ? null : data[id] ?? null; });
    for (const id of ['p1', 'p2', 'p3', 'p4', 'p5']) if (!(await FA.resolvePictureRef(`picture:${id}`))) throw new Error(`stand-in ${id} cannot be read`);
    const imagesOf = (ids: string[]) => ids.map((id) => ({ id, width: sizes[id][0], height: sizes[id][1], content: 'photo', label: labels[id] }));
    const lookOf = (ids: string[]) => ({ pack: PR.presetPackFor('style-3', false, null), hasPhoto: true, images: imagesOf(ids), site: '' });
    let calls = 0;
    const make = async (plan: unknown, ids: string[]) => DL.designLibraryDeck({ text: TEXT, slides: 9, tone: 'clear', format: 'carousel', keepEverySentence: true }, lookOf(ids), '@saycreator', { id: 'fake', write: async () => { calls++; return { text: JSON.stringify(plan), ms: 5 }; } }, new AbortController().signal);
    const counter = (row: any) => row?.roles.find((q: any) => q.role === 'recurring' && q.text === '2 / 9') ?? null;
    const measured = async (svgOrBuilt: any) => (await PC.measurePhotoContrast(svgOrBuilt)).roles.map((q: any) => ({ role: q.role, text: q.text, ratio: q.ratio, pass: q.pass }));
    const notes2 = (lib: any) => (lib.codeAdjustments ?? []).filter((x: string) => x.startsWith('slide 2: ') && /reads on the picture \(/.test(x));
    const ids5 = ['p1', 'p2', 'p3', 'p4', 'p5'];
    const look = lookOf(ids5);

    // (a) a new deck whose writer chose photo-card for slide 2
    const a = await make(CARD_START, ids5);
    const aLib = a.designed.library;
    const aRow = (aLib.photoContrast ?? []).find((x: any) => x.slide === 2);
    const A = { layout: aLib.plan.specs[1].layout, image: String(aLib.plan.specs[1].fields.image ?? ''), counter: counter(aRow), measured: await measured(a.designed.slides['1'].built), notes: notes2(aLib) };

    // (b) the writer chose headline-body-image; the person picks photo-card for slide 2 in the picker
    const b = await make(HBI_START, ids5);
    const bLib = b.designed.library;
    const before = { layout: bLib.plan.specs[1].layout, row: (bLib.photoContrast ?? []).find((x: any) => x.slide === 2) ?? null };
    const pick = await PK.redrawLibrarySlide(bLib, look, '@saycreator', 1, { layout: 'photo-card' });
    const pRow = pick.ok ? (pick.library.photoContrast ?? []).find((x: any) => x.slide === 2) : null;
    const B = { ok: pick.ok, reasons: pick.ok ? null : pick.reasons, layout: pick.ok ? pick.layout : null, counter: counter(pRow), rows2: pick.ok ? (pick.library.photoContrast ?? []).filter((x: any) => x.slide === 2).length : 0, measured: pick.ok ? await measured(pick.slide.built) : [], notes: pick.ok ? notes2(pick.library) : [], otherRows: pick.ok ? (pick.library.photoContrast ?? []).filter((x: any) => x.slide !== 2).map((x: any) => x.slide) : [], bOtherRows: (bLib.photoContrast ?? []).filter((x: any) => x.slide !== 2).map((x: any) => x.slide) };
    const lib1 = pick.library;

    // (d) every other one-slide path, from the photo-card slide: the other variant, the inverted look, a text edit (and a rewrite: the same redraw with new fields), a picture moved,
    // a picture picked for the slide (with its pin), a picture added; each slide's text over the photo must read
    const cur = lib1.plan.specs[1];
    const ref = IM.parseRef(String(cur.fields.image));
    const movedRef = IM.makeRef({ ...ref, fy: 0.45 });
    const paths: Record<string, any> = {
      variant: { variant: 1 - (((lib1.variants[1] ?? 1) - 1) % 2) },
      invert: { invert: 'full' },
      textEdit: { fields: { ...cur.fields, headline: '1. Look up, in Sintra' } },
      pictureMove: { fields: { ...cur.fields, image: movedRef } },
      picturePick: { layout: 'photo-card', fields: cur.fields, accents: cur.accents, pin: { picture: 'p5' } },
      pictureAdd: { layout: 'photo-card' },
    };
    const D: Record<string, any> = {};
    for (const [k, ch] of Object.entries(paths)) {
      const lib = k === 'pictureAdd' ? bLib : lib1;
      const x = await PK.redrawLibrarySlide(lib, look, '@saycreator', 1, ch);
      if (!x.ok) { D[k] = { ok: false, reasons: x.reasons }; continue; }
      const row = (x.library.photoContrast ?? []).find((q: any) => q.slide === 2) ?? null;
      const m = await measured(x.slide.built);
      D[k] = { ok: true, layout: x.layout, rowPass: row ? row.pass : null, rowRoles: row ? row.roles.length : 0, measured: m, counter: m.find((q: any) => q.text === '2 / 9') ?? null };
    }

    // (c) switched away to a layout with no photo: no row and no repair note of slide 2 is left
    let away: any = null;
    for (const layout of ['split-text', 'headline-card', 'prose', 'statement-card']) {
      const x = await PK.redrawLibrarySlide(lib1, look, '@saycreator', 1, { layout });
      if (!x.ok) continue;
      away = { layout, images: (x.slide.built.images ?? []).length, rows2: (x.library.photoContrast ?? []).filter((q: any) => q.slide === 2).length, notes: notes2(x.library), otherRows: (x.library.photoContrast ?? []).filter((q: any) => q.slide !== 2).map((q: any) => q.slide) };
      break;
    }

    // (e) Round BB: a picture that cannot be read still refuses photo-card through the picker (never read before, so nothing is cached)
    broken.add('q5');
    const ids5q = ['p1', 'p2', 'p3', 'p4', 'q5'];
    const c = await make(HBI_START, ids5q);
    const cPick = await PK.redrawLibrarySlide(c.designed.library, lookOf(ids5q), '@saycreator', 1, { layout: 'photo-card' });
    const E = { ok: cPick.ok, reasons: cPick.ok ? null : cPick.reasons, unread: CA.CARD_UNREAD };
    return { calls, A, before, B, D, away, E };
  }, { TEXT, CARD_START, HBI_START });

  expect(r.calls).toBe(3);
  // (a) a new deck that starts with photo-card: "2 / 9" over the light top is repaired to 4.5:1 or more
  expect(r.A.layout).toBe('photo-card');
  expect(r.A.image).toContain('picture:p5');
  expect(r.A.counter, 'the counter is over the photo and measured').not.toBeNull();
  expect(r.A.counter.ratio).toBeGreaterThanOrEqual(4.5);
  expect(r.A.counter.repair).toBeTruthy();
  for (const q of r.A.measured) expect(q.pass, `${q.role} "${q.text}" ${q.ratio}:1`).toBe(true);
  expect(r.A.notes.some((x: string) => x.includes('"2 / 9"'))).toBe(true);
  // (b) the same slide switched to photo-card in the picker: the same result, and a contrast row written for slide 2 (one row, the others untouched)
  expect(r.before.layout).toBe('headline-body-image');
  expect(r.B.ok, JSON.stringify(r.B.reasons)).toBe(true);
  expect(r.B.layout).toBe('photo-card');
  expect(r.B.rows2).toBe(1);
  expect(r.B.counter).not.toBeNull();
  expect(r.B.counter.ratio).toBeGreaterThanOrEqual(4.5);
  expect(r.B.counter.ratio).toBe(r.A.counter.ratio);
  expect(r.B.counter.repair).toBe(r.A.counter.repair);
  for (const q of r.B.measured) expect(q.pass, `${q.role} "${q.text}" ${q.ratio}:1`).toBe(true);
  expect(r.B.notes).toEqual(r.A.notes);
  expect(r.B.otherRows).toEqual(r.B.bOtherRows);
  // (d) every other one-slide path reads on the photo; where the counter is over the photo it is at 4.5:1 or more, and the row says the slide passes
  for (const [k, x] of Object.entries(r.D) as [string, any][]) {
    expect(x.ok, `${k}: ${JSON.stringify(x.reasons)}`).toBe(true);
    for (const q of x.measured) expect(q.pass, `${k}: ${q.role} "${q.text}" ${q.ratio}:1`).toBe(true);
    if (x.counter) expect(x.counter.ratio, k).toBeGreaterThanOrEqual(4.5);
    if (x.measured.length) expect(x.rowPass, k).toBe(true);
  }
  // (c) switched away to a layout with no photo: no stale row or repair note for slide 2
  expect(r.away, 'some text layout takes the slide').not.toBeNull();
  expect(r.away.images).toBe(0);
  expect(r.away.rows2).toBe(0);
  expect(r.away.notes).toEqual([]);
  expect(r.away.otherRows).toEqual(r.B.otherRows);
  // (e) an unreadable picture still refuses photo-card, with the Round BB reason
  expect(r.E.ok).toBe(false);
  expect(r.E.reasons).toEqual([r.E.unread]);
});
