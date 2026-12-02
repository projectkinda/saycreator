// Round BN: the checks are honest when they cannot measure, and every redraw path runs the full check set.
// (a) A picture that cannot be read is left out of the drawing, so the pixels behind its words were the plain ground and the photo-contrast check passed; the slide's rows now say "could not
//     check" (they do not pass) with a plain reason, and no note says the headline or text reads over it.
// (b) A missing face model was taken as "no faces" in silence; every slide whose layout looks for faces now says "face check could not run", and photo-card is refused with a plain reason.
// (c) The picker, a text edit, the one-slide rewrite and the whole-deck redraws now run the phone checks a new deck runs (size, edges, words, overlap, flat contrast, the colour repair), and a
//     redrawn slide's rows replace the ones it had: a text edit that puts too many words on a slide gives the same failing row as a new deck with those words, and an edit back leaves no row.
// (d) Readable pictures and a face check that runs behave as before.
// Pictures are made in the page; the face finder is a stand-in (or switched to "missing"); the writer is fake: ZERO model calls.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(5 * 60_000);

const ref = (id: string, w = 900, h = 1350) => `picture:${id}#w=${w}&h=${h}&fx=0.5&fy=0.5&z=1&k=p`;

async function setup(page: Page) {
  await page.goto('/images/carousel');
  await page.evaluate(async () => {
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts'); const FA: any = await import('/src/reference/faithful.ts');
    const FF: any = await import('/src/carousel/faceFind.ts'); const PK: any = await import('/src/carousel/designLibraryPick.ts'); const PC: any = await import('/src/carousel/photoCard.ts');
    const PHC: any = await import('/src/carousel/photoContrast.ts'); const LY: any = await import('/src/carousel/layouts/index.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    // a bright, busy picture (white with pale stripes: light text needs a strong scrim on it) and a figure high in a portrait photo (the card fits at the bottom)
    const bright = () => { const c = document.createElement('canvas'); c.width = 900; c.height = 1350; const g = c.getContext('2d')!; g.fillStyle = '#ffffff'; g.fillRect(0, 0, 900, 1350); g.fillStyle = '#f2e9d0'; for (let y = 0; y < 1350; y += 60) g.fillRect(0, y, 900, 30); return c.toDataURL('image/png'); };
    const wall = () => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 1350; const g = c.getContext('2d')!;
      const gr = g.createLinearGradient(0, 0, 0, 1350); gr.addColorStop(0, '#d9d4cc'); gr.addColorStop(1, '#bdb6aa'); g.fillStyle = gr; g.fillRect(0, 0, 900, 1350);
      const s = 81, cx = 450, cy = 1350 * 0.15;
      g.fillStyle = '#2471a3'; g.beginPath(); g.ellipse(cx, cy + 2.2 * s, 1.2 * s, 1.8 * s, 0, 0, 7); g.fill();
      g.fillStyle = '#c68b62'; g.beginPath(); g.arc(cx, cy, 0.75 * s, 0, 7); g.fill();
      return c.toDataURL('image/jpeg', 0.92);
    };
    const PICS: Record<string, string> = {};
    for (const id of ['brA', 'brB', 'brC', 'brD', 'brE', 'brF']) PICS[id] = bright();
    for (const id of ['hiA', 'hiB', 'hiC', 'hiD']) PICS[id] = wall();
    const broken = new Set<string>();
    FA.setPictureResolver(async (r: string) => { const id = r.slice(8).split('#')[0]; return broken.has(id) ? null : PICS[id] ?? null; });
    for (const id of Object.keys(PICS)) if (!(await FA.resolvePictureRef(`picture:${id}`))) throw new Error(`stand-in picture ${id} cannot be read: the picture resolver was replaced`);
    // the face finder stand-in: no face on a picture it can read, nothing known on one it cannot
    FF.setFaceFinder(async (src: string) => ((await FA.resolvePictureRef(src)) ? [] : null));
    if (FF.faceModel) FF.faceModel.missing = null;
    // a deck by a fake writer: a statement, the given slides (each picture pinned to its slide), a closing statement
    const deck = async (style: string, mid: any[], images: any[] = []) => {
      const slides = [{ layout: 'statement', fields: { headline: 'Three photo tips' }, accents: [] }, ...mid, { layout: 'statement', fields: { headline: 'Save this for your next shoot.' }, accents: [] }];
      let calls = 0;
      const w = { id: 'fake', write: async () => { calls++; return { text: JSON.stringify({ title: 'x', slides }), ms: 5 }; } };
      const look = { pack: PR.presetPackFor(style, false, null), hasPhoto: images.length > 0, images, site: '' };
      const words = (f: any) => Object.entries(f).filter(([k]) => !/^image/.test(k)).flatMap(([, v]) => (Array.isArray(v) ? v : [v])).map(String);
      const text = ['Three photo tips.', ...mid.flatMap((s) => words(s.fields)), 'Save this for your next shoot.'].join(' ');
      const out = await DL.designLibraryDeck({ text, slides: mid.length + 2, tone: 'clear', format: 'carousel', keepEverySentence: true }, look, '@x', w, new AbortController().signal);
      return { calls, lib: out.designed.library, notes: out.designed.notes as string[], look };
    };
    (window as any).__BN = { DL, PR, FA, FF, PK, PC, PHC, LY, broken, deck };
  });
}

/** The notes that say text reads on (or over) the picture, for one slide. */
const readsNotes = (notes: string[], slide: number) => notes.filter((x) => x.startsWith(`slide ${slide}: `) && /\breads?\b/.test(x) && /picture/.test(x));

test('BN1 (a) an unreadable picture gives "could not check" rows and no note that its text reads; a readable one is measured as before (d)', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async ({ refs }) => {
    const { DL, PR, PK, PHC, broken, deck } = (window as any).__BN;
    const { style } = DL.styleFromPack(PR.presetPackFor('hot-flat', false, null));
    const opts = { handle: '@x', index: 1, total: 5, cut: 'plain', invert: false, density: 'normal' };
    const one = async (id: string) => {
      const d = await DL.drawOne({ layout: 'title-over-photo', fields: { headline: 'Leave room around your subject.', line: 'A small figure on a long path feels bigger.', image: (refs as Record<string, string>)[id] }, accents: [] }, 0, style, opts);
      const st = await DL.settlePhotoContrast([d], ['title-over-photo']);
      const m = await PHC.measurePhotoContrast(st.drawn[0].built);
      return { scrim: d.scrim, adjustments: d.adjustments, row: st.rows[0], notes: st.notes, sentence: PHC.photoContrastSentence(m) };
    };
    broken.add('brA');
    const unread = await one('brA');
    const readable = await one('brB');
    // a deck whose photo slide's picture cannot be read, then the same slide redrawn in the picker (a variant pick) and the whole deck redrawn
    const mid = [{ layout: 'title-over-photo', fields: { headline: 'Shoot the street at golden hour.', line: 'Low sun gives long shadows and warm walls.', image: refs.brC }, accents: [], pin: { picture: 'brC' } }];
    broken.add('brC');
    const dk = await deck('hot-flat', mid, [{ id: 'brC', width: 900, height: 1350, content: 'photo' }]);
    const k = dk.lib.plan.specs.findIndex((s: any) => Object.values(s.fields).some((v: any) => typeof v === 'string' && v.includes('brC')));
    const pick = await PK.redrawLibrarySlide(dk.lib, dk.look, '@x', k, { variant: 1 });
    const whole = await DL.redrawLibraryDeck(dk.lib, dk.look, '@x');
    // the same deck with the picture readable (d)
    const dk2 = await deck('hot-flat', [{ ...mid[0], fields: { ...mid[0].fields, image: refs.brD }, pin: { picture: 'brD' } }], [{ id: 'brD', width: 900, height: 1350, content: 'photo' }]);
    const k2 = dk2.lib.plan.specs.findIndex((s: any) => Object.values(s.fields).some((v: any) => typeof v === 'string' && v.includes('brD')));
    const rowOf = (lib: any, slide: number) => (lib.photoContrast ?? []).find((x: any) => x.slide === slide) ?? null;
    return {
      unread, readable, k, k2, calls: dk.calls + dk2.calls,
      deck: { row: rowOf(dk.lib, k + 1), adj: dk.lib.codeAdjustments, notes: dk.notes, layout: dk.lib.layouts[k] },
      pick: pick.ok ? { row: rowOf(pick.library, k + 1), adj: pick.library.codeAdjustments } : { reasons: pick.reasons },
      whole: { row: rowOf(whole.library, k + 1), adj: whole.library.codeAdjustments },
      deck2: { row: rowOf(dk2.lib, k2 + 1), adj: dk2.lib.codeAdjustments },
    };
  }, { refs: { brA: ref('brA'), brB: ref('brB'), brC: ref('brC'), brD: ref('brD') } });
  // one slide drawn on an unreadable picture: the row does not pass and says why; every slot is unchecked; no note claims a reading
  const u = r.unread;
  expect(u.row.pass).toBe(false);
  expect(u.row.unchecked).toMatch(/^The picture brA could not be read, so whether the text over it reads could not be checked\.$/);
  expect(u.row.roles.length).toBeGreaterThan(0);
  for (const q of u.row.roles) { expect(q.checked, q.role).toBe(false); expect(q.pass, q.role).toBe(false); }
  expect(u.notes).toEqual(['slide 1: text over the picture could not be checked (the picture brA could not be read, so whether the text over it reads could not be checked).']);
  expect(u.adjustments.filter((x: string) => /reads/.test(x))).toEqual([]);
  expect(u.sentence).toBe('Text over the picture: could not check. The picture brA could not be read, so whether the text over it reads could not be checked.');
  // (d) the same slide on a readable picture: measured as before (a stronger scrim, a passing reading with real ratios, no "could not check")
  const rd = r.readable;
  expect(rd.row.unchecked).toBeUndefined();
  expect(rd.row.pass).toBe(true);
  expect(rd.scrim).toBeGreaterThan(0);
  for (const q of rd.row.roles) { expect(q.checked, q.role).toBeUndefined(); expect(q.ratio, q.role).toBeGreaterThan(1); }
  expect(rd.sentence).toMatch(/^Text over the picture, measured on the slide as drawn/);
  // the deck, the picker redraw and the whole-deck redraw: the photo slide's row is "could not check", and no note says its text reads on the picture
  expect(r.k).toBeGreaterThanOrEqual(0);
  for (const [where, x] of [['deck', r.deck], ['picker', r.pick], ['whole deck', r.whole]] as const) {
    expect(x.row, where).toBeTruthy();
    expect(x.row.pass, where).toBe(false);
    expect(x.row.unchecked, where).toContain('could not be read');
    expect(readsNotes(x.adj, r.k + 1).filter((n: string) => !n.includes('could not be checked')), where).toEqual([]);
    expect(x.adj.filter((n: string) => n.startsWith(`slide ${r.k + 1}: text over the picture could not be checked`)).length, where).toBe(1);
  }
  expect(readsNotes(r.deck.notes, r.k + 1).filter((n: string) => !n.includes('could not be checked'))).toEqual([]);
  // (d) the readable deck: a measured row, no "could not check"
  expect(r.deck2.row.unchecked).toBeUndefined();
  expect(r.deck2.adj.some((n: string) => n.includes('could not be checked'))).toBe(false);
  expect(r.calls).toBe(2);
});

test('BN2 (b) a missing face model: a "face check could not run" note on every slide that looks for faces, and photo-card refused; (d) with the face check running, as before', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async ({ refs }) => {
    const { DL, FF, PK, PC, deck } = (window as any).__BN;
    const mid = [
      { layout: 'split-half', fields: { headline: 'Leave room around your subject.', body: 'A small figure on a long path feels bigger than a close-up.', image: refs.hiA }, accents: [], pin: { picture: 'hiA' } },
      { layout: 'statement', fields: { headline: 'Space makes people look for the story.' }, accents: [] },
      { layout: 'title-over-photo', fields: { headline: 'Shoot the street at golden hour.', line: 'Low sun gives long shadows.', image: refs.hiB }, accents: [], pin: { picture: 'hiB' } },
    ];
    const images = [{ id: 'hiA', width: 900, height: 1350, content: 'photo' }, { id: 'hiB', width: 900, height: 1350, content: 'photo' }];
    const run = async () => {
      const problem = await FF.faceCheckProblem();
      const dk = await deck('editorial-collage', mid, images);
      const faceSlides = dk.lib.plan.specs.map((s: any, i: number) => (DL.FACE_LAYOUTS.includes(s.layout) && Object.values(s.fields).some((v: any) => typeof v === 'string' && v.startsWith('picture:')) ? i + 1 : 0)).filter(Boolean);
      const k = dk.lib.plan.specs.findIndex((s: any) => Object.values(s.fields).some((v: any) => typeof v === 'string' && v.includes('hiA')));
      // the picker: the split-half photo slide moved to photo-card
      const card = await PK.redrawLibrarySlide(dk.lib, dk.look, '@x', k, { layout: 'photo-card' });
      const whole = await DL.redrawLibraryDeck(dk.lib, dk.look, '@x');
      const face = (adj: string[]) => adj.filter((x) => /face check could not run/.test(x));
      const one = await PK.redrawLibrarySlide(dk.lib, dk.look, '@x', k, { variant: 1 });
      return { problem, faceSlides, k, layouts: dk.lib.layouts, deckFace: face(dk.lib.codeAdjustments), deckNotesFace: face(dk.notes), card: card.ok ? { ok: true, layout: card.layout } : { ok: false, reasons: card.reasons }, wholeFace: face(whole.library.codeAdjustments), oneFace: one.ok ? face(one.library.codeAdjustments) : ['(picker refused: ' + one.reasons[0] + ')'], calls: dk.calls };
    };
    FF.faceModel.missing = 'the face model file is missing (run npm run fetch:models)';
    let missing: any;
    let sides: any;
    try {
      missing = await run();
      const d = await DL.drawOne({ layout: 'photo-card', fields: { headline: 'Leave room around your subject', body: 'A small figure on a long path feels bigger than a close-up.', image: refs.hiC }, accents: [] }, 0, DL.styleFromPack((window as any).__BN.PR.presetPackFor('style-3', false, null)).style, { handle: '@x', index: 1, total: 5, cut: 'plain', invert: false, density: 'normal' });
      sides = await PC.cardSidesOf(d.built, refs.hiC);
    } finally { FF.faceModel.missing = null; }
    const present = await run();
    return { missing, present, sides, CARD_NO_FACES: PC.CARD_NO_FACES };
  }, { refs: { hiA: ref('hiA'), hiB: ref('hiB'), hiC: ref('hiC') } });
  const m = r.missing;
  expect(m.problem).toBe('the face model file is missing (run npm run fetch:models)');
  expect(m.faceSlides.length).toBeGreaterThanOrEqual(2);
  const note = (n: number) => `slide ${n}: face check could not run (the face model file is missing (run npm run fetch:models)), so faces on the picture were not looked for.`;
  // the note on every slide whose layout looks for faces, once, and on no other slide; the same after a whole-deck redraw and a one-slide redraw
  expect(m.deckFace).toEqual(m.faceSlides.map(note));
  for (const n of m.faceSlides) expect(m.deckNotesFace.filter((x: string) => x === note(n)).length).toBe(1);
  expect(m.wholeFace).toEqual(m.faceSlides.map(note));
  expect([...m.oneFace].sort()).toEqual(m.faceSlides.map(note).sort());
  // photo-card refused with the plain reason (the picker click), and by cardSidesOf
  expect(m.card).toEqual({ ok: false, reasons: [r.CARD_NO_FACES] });
  expect(r.CARD_NO_FACES).toBe('The face check could not run, so the card cannot be checked.');
  expect(r.sides.best).toBeNull();
  expect(r.sides.noFaceModel).toBe(true);
  // (d) the face check runs (a stand-in finder): no note, and photo-card is placed as before on this picture (the figure is high: the card fits at the bottom)
  const p = r.present;
  expect(p.problem).toBeNull();
  expect(p.deckFace).toEqual([]);
  expect(p.wholeFace).toEqual([]);
  expect(p.card.ok).toBe(true);
  expect(p.card.layout).toBe('photo-card');
  expect(m.layouts).toEqual(p.layouts);
  expect(m.calls + p.calls).toBe(2);
});

test('BN3 (c) a text edit in the picker that puts too many words on a slide gives the failing row a new deck gives; an edit back leaves no stale row; the whole-deck redraw checks too', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async () => {
    const { DL, PK, PR, LY } = (window as any).__BN;
    const long = LY.layoutDef('headline-card').samples.long, normal = LY.layoutDef('headline-card').samples.normal;
    const pack = PR.presetPackFor('style-3', false, null);
    const look = { pack, hasPhoto: false, site: '' };
    let calls = 0;
    const deck = async (f: any) => {
      const plan = { title: 'T', slides: [{ layout: 'statement', fields: { headline: 'Travel slow this year' }, accents: [] }, { layout: 'headline-card', fields: f, accents: [] }, { layout: 'cta-button', fields: { headline: 'Save this for your trip', button: 'Save this post' }, accents: [] }] };
      const text = 'Travel slow this year. ' + Object.values(f).flat().join(' ') + ' Save this for your trip.';
      return (await DL.designLibraryDeck({ text, slides: 3, tone: 'clear', format: 'carousel', keepEverySentence: true }, look, '@x', { id: 'fake', write: async () => { calls++; return { text: JSON.stringify(plan), ms: 5 }; } }, new AbortController().signal)).designed.library;
    };
    const libLong = await deck(long);
    const lib0 = await deck(normal);
    // the picker: slide 2 edited to the long text
    const edit = await PK.redrawLibrarySlide(lib0, look, '@x', 1, { fields: long });
    // the deck made with the long text, then slide 2 edited back to the short text
    const back = await PK.redrawLibrarySlide(libLong, look, '@x', 1, { fields: normal });
    // a whole-deck redraw of the deck the picker made (a style redraw)
    const whole = await DL.redrawLibraryDeck(edit.library, look, '@x');
    const row = (lib: any) => (lib.repairs ?? []).filter((x: any) => x.slide === 2).map((x: any) => ({ failed: x.failed, result: x.result, how: x.how }));
    const notes = (lib: any) => lib.codeAdjustments.filter((x: string) => /^slide 2: headline-card(?: -> \S+)? \((?:not )?repaired: /.test(x));
    return {
      calls,
      deck: { layout: libLong.layouts[1], row: row(libLong), notes: notes(libLong), before: row(lib0) },
      edit: { ok: edit.ok, layout: edit.layout, row: row(edit.library), notes: notes(edit.library) },
      back: { ok: back.ok, row: row(back.library), notes: notes(back.library) },
      whole: { row: row(whole.library), notes: notes(whole.library) },
    };
  });
  const words = (x: any) => x.row.map((q: any) => ({ failed: q.failed, result: q.result }));
  // the new deck with the long text: one failing words row for slide 2 (not repaired: no other layout shows every word and fits)
  expect(r.deck.layout).toBe('headline-card');
  expect(words(r.deck)).toEqual([{ failed: [expect.stringMatching(/^words: \d+ words on the slide\./)], result: 'not repaired' }]);
  expect(r.deck.before).toEqual([]);
  // the picker edit to the same text: the same failing row (the layout is kept: a redraw never moves the slide), with the same note
  expect(r.edit.ok).toBe(true);
  expect(r.edit.layout).toBe('headline-card');
  expect(words(r.edit)).toEqual(words(r.deck));
  expect(r.edit.row[0].how).toBe('kept');
  expect(r.edit.notes).toEqual(r.deck.notes);
  // edited back to the short text: no row and no note of the long text remain
  expect(r.back.ok).toBe(true);
  expect(r.back.row).toEqual([]);
  expect(r.back.notes).toEqual([]);
  // the whole-deck redraw runs the same checks: the row is there once
  expect(words(r.whole)).toEqual(words(r.deck));
  expect(r.whole.notes).toEqual(r.deck.notes);
  expect(r.calls).toBe(2);
});
