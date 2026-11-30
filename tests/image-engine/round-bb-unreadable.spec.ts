// Round BB: a picture that cannot be read fails safe. The photo card and the band at the top (photo-top-bleed) check the photo's faces and subject; on a picture that cannot be read they
// are refused with a plain reason (the picker's click and its greyed-out tile, the variety rule), where before the card was placed without looking. A failed read is not cached: the same
// picture read later is read again (a successful read stays cached). A deck with one unreadable picture still builds with every word, and its report says what could not be checked.
// Readable pictures behave as before. Pictures are made in the page; the face finder is a stand-in that answers from the picture (null when it cannot be read): ZERO model calls.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(5 * 60_000);

const HEAD = 'Leave room around your subject.';
const BODY = 'A small figure on a long path feels bigger than a close-up. Space makes people look for the story.';
const HEAD2 = 'Shoot the street at golden hour.';
const BODY2 = 'Low sun gives long shadows and warm walls, and the people walking by become shapes.';
const CARD_UNREAD = 'The picture could not be read, so the card cannot be checked.';
const BLEED_UNREAD = 'The picture could not be read, so the band at the top cannot be checked.';
const ref = (id: string, w = 900, h = 1350) => `picture:${id}#w=${w}&h=${h}&fx=0.5&fy=0.5&z=1&k=p`;

/** The page: the design code (loaded first: it loads the photo library, which sets its own resolver), then the stand-in pictures, a switch per picture that makes it unreadable, and the
 * stand-in face finder. The guard fails loudly when a stand-in that should read does not. */
async function setup(page: Page) {
  await page.goto('/images/carousel');
  await page.evaluate(async () => {
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts'); const FA: any = await import('/src/reference/faithful.ts');
    const FF: any = await import('/src/carousel/faceFind.ts'); const PK: any = await import('/src/carousel/designLibraryPick.ts'); const PC: any = await import('/src/carousel/photoCard.ts');
    const PF: any = await import('/src/carousel/layouts/pictureFit.ts'); const FS: any = await import('/src/carousel/layouts/fillSlide.ts'); const SC: any = await import('/src/carousel/sourceCheck.ts');
    const PT: any = await import('/src/carousel/photoTopBleed.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const wall = (w: number, h: number, fy: number) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d9d4cc'); gr.addColorStop(1, '#bdb6aa'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      const s = Math.min(w, h) * 0.09, cx = w / 2, cy = h * fy;
      g.fillStyle = '#2471a3'; g.beginPath(); g.ellipse(cx, cy + 2.2 * s, 1.2 * s, 1.8 * s, 0, 0, 7); g.fill();
      g.fillStyle = '#c68b62'; g.beginPath(); g.arc(cx, cy, 0.75 * s, 0, 7); g.fill();
      return c.toDataURL('image/jpeg', 0.92);
    };
    // a figure high in a portrait photo (the card fits at the bottom), the same for a second slide, a landscape street photo (the band at the top fits)
    const PICS: Record<string, string> = { high: wall(900, 1350, 0.15), high2: wall(900, 1350, 0.15), land: wall(1500, 1000, 0.35), land2: wall(1500, 1000, 0.35) };
    const broken = new Set<string>();
    FA.setPictureResolver(async (r: string) => { const id = r.slice(8).split('#')[0]; return broken.has(id) ? null : PICS[id] ?? null; });
    for (const id of Object.keys(PICS)) if (!(await FA.resolvePictureRef(`picture:${id}`))) throw new Error(`stand-in picture ${id} cannot be read: the picture resolver was replaced`);
    // the face finder stand-in: no face on a picture it can read, nothing known (null) on one it cannot
    FF.setFaceFinder(async (src: string) => ((await FA.resolvePictureRef(src)) ? [] : null));
    (window as any).__BB = { DL, PR, FA, FF, PK, PC, PF, FS, SC, PT, broken };
  });
}

/** A deck made by a fake writer (one call): a statement, the given photo slides (split-half, each picture pinned to its slide), a closing statement. */
const deckFn = `async (photos, look0) => {
  const { DL, PR } = window.__BB;
  const slides = [{ layout: 'statement', fields: { headline: 'Three photo tips' }, accents: [] }, ...photos.map((p) => ({ layout: 'split-half', fields: { headline: p.head, body: p.body, image: p.ref }, accents: [], pin: { picture: p.id } })), { layout: 'statement', fields: { headline: 'Save this for your next shoot.' }, accents: [] }];
  let calls = 0;
  const w = { id: 'fake', write: async () => { calls++; return { text: JSON.stringify({ title: 'x', slides }), ms: 5 }; } };
  const look = { pack: PR.presetPackFor('editorial-collage', false, null), hasPhoto: true, images: look0, site: '' };
  const text = ['Three photo tips.', ...photos.flatMap((p) => [p.head, p.body]), 'Save this for your next shoot.'].join(' ');
  const out = await DL.designLibraryDeck({ text, slides: photos.length + 2, tone: 'clear', format: 'carousel', keepEverySentence: true }, look, '', w, new AbortController().signal);
  const lib = out.designed.library;
  const texts = lib.plan.specs.map((_, i) => window.__BB.SC.visibleTextOf(out.designed.slides[String(i)]?.built?.layers ?? []));
  return { calls, lib, look, text, notes: out.designed.notes, miss: window.__BB.SC.sourceNotOnSlidesOf(text, texts).count };
}`;

test('BB1 an unreadable picture: the photo card and the band at the top are refused with the plain reason (the click, the greyed-out tile and its line under "Why not the others")', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async ({ deckFn, P, HEAD, BODY, HEAD2, BODY2 }) => {
    const B = (window as any).__BB; const deck = eval(deckFn);
    const LP: any = await import('/src/carousel/layoutPurpose.ts');
    const { style } = B.DL.styleFromPack(B.PR.presetPackFor('editorial-collage', false, null));
    // the card, measured directly on a drawn photo-card slide
    B.broken.add('high');
    const d = await B.DL.drawOne({ layout: 'photo-card', fields: { headline: HEAD, body: BODY, image: P.high }, accents: [] }, 0, style, { handle: '@x', index: 1, total: 3, cut: 'plain', invert: false, density: 'normal' });
    const sides = await B.PC.cardSidesOf(d.built, P.high);
    // the band at the top, measured directly
    B.broken.add('land');
    const db = await B.DL.drawOne({ layout: 'photo-top-bleed', fields: { headline: HEAD2, body: BODY2, image: P.land }, accents: [] }, 0, style, { handle: '@x', index: 1, total: 3, cut: 'plain', invert: false, density: 'normal', ground: 0 });
    const bleedWhy = db.built ? await B.DL.bleedRefusal(db, P.land, { width: 1500, height: 1000, content: 'photo' }) : 'not drawn';
    // the picker on a deck whose picture cannot be read (never read before: a picture read once stays read): a click on each, then the gallery
    B.broken.add('high2'); B.broken.add('land2');
    const card = await deck([{ id: 'high2', ref: P.high2, head: HEAD, body: BODY }], [{ id: 'high2', width: 900, height: 1350, content: 'photo' }]);
    const band = await deck([{ id: 'land2', ref: P.land2, head: HEAD2, body: BODY2 }], [{ id: 'land2', width: 1500, height: 1000, content: 'photo' }]);
    const pick = async (x: any, layout: string) => {
      const i = x.lib.plan.specs.findIndex((s: any) => String(s.fields.image ?? '').startsWith('picture:'));
      const click = await B.PK.redrawLibrarySlide(x.lib, x.look, '', i, { layout, reuse: true });
      const model = B.PK.galleryModel(x.lib, x.look, '', i);
      const entry = model.entries.find((e: any) => e.layout === layout);
      const grid = LP.purposeGrid(model.entries, new Set([layout]));
      return { ok: click.ok, reasons: click.ok ? null : click.reasons, entry: { enabled: entry?.enabled, reason: entry?.reason ?? null }, off: grid.off.map((o: any) => `${o.purpose.name}: ${o.reason}`) };
    };
    const res = { sides, bleedWhy, card: await pick(card, 'photo-card'), band: await pick(band, 'photo-top-bleed'), labels: { card: LP.purposeLabel('photo-card'), band: LP.purposeLabel('photo-top-bleed') } };
    B.broken.clear();
    return res;
  }, { deckFn, P: { high: ref('high'), land: ref('land', 1500, 1000), high2: ref('high2'), land2: ref('land2', 1500, 1000) }, HEAD, BODY, HEAD2, BODY2 });
  // the card: neither side fine, said why
  expect(r.sides.unread).toBe(true);
  expect(r.sides.best).toBeNull();
  expect(r.sides.ok).toEqual({ bottom: false, top: false });
  expect(r.bleedWhy).toBe(BLEED_UNREAD);
  // the picker: the click is refused with the reason, the tile is greyed out with it, and it has its line under "Why not the others"
  expect(r.card.ok).toBe(false);
  expect(r.card.reasons).toEqual([CARD_UNREAD]);
  expect(r.card.entry).toEqual({ enabled: false, reason: CARD_UNREAD });
  expect(r.card.off.some((o: string) => o.endsWith(CARD_UNREAD)), r.card.off.join(' | ')).toBe(true);
  expect(r.band.ok).toBe(false);
  expect(r.band.reasons).toEqual([BLEED_UNREAD]);
  expect(r.band.entry).toEqual({ enabled: false, reason: BLEED_UNREAD });
  // (the band's refusals, as its others since Round AW, are said on its greyed-out tile; only the card's refusal has its own line under "Why not the others")
});

test('BB2 a failed read is not kept: the same picture read later is read (pixels, subject, faces, the card), and the picker offers the card again', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async ({ deckFn, P, HEAD, BODY }) => {
    const B = (window as any).__BB; const deck = eval(deckFn);
    const { style } = B.DL.styleFromPack(B.PR.presetPackFor('editorial-collage', false, null));
    const read = async () => {
      const d = await B.DL.drawOne({ layout: 'photo-card', fields: { headline: HEAD, body: BODY, image: P.high }, accents: [] }, 0, style, { handle: '@x', index: 1, total: 3, cut: 'plain', invert: false, density: 'normal' });
      const s = await B.PC.cardSidesOf(d.built, P.high);
      return { pixels: !!(await B.PF.photoPixels(P.high)), box: await B.FS.salientBox(P.high, 0.5, 0.5), faces: await B.FF.facesOf(P.high), best: s?.best ?? null, unread: !!s?.unread };
    };
    // the first read fails (the picture is not available yet), the second succeeds
    B.broken.add('high');
    const first = await read();
    B.broken.delete('high');
    const second = await read();
    // the picker: a refused click (could not be read) greys the tile out; once the picture reads, a click takes the card and the tile is offered again
    B.broken.add('high2');
    const x = await deck([{ id: 'high2', ref: P.high2, head: HEAD, body: BODY }], [{ id: 'high2', width: 900, height: 1350, content: 'photo' }]);
    const i = x.lib.plan.specs.findIndex((s: any) => String(s.fields.image ?? '').startsWith('picture:'));
    const entry = () => { const e = B.PK.galleryModel(x.lib, x.look, '', i).entries.find((q: any) => q.layout === 'photo-card'); return { enabled: e?.enabled, reason: e?.reason ?? null }; };
    const refused = await B.PK.redrawLibrarySlide(x.lib, x.look, '', i, { layout: 'photo-card', reuse: true });
    const greyed = entry();
    // the greyed-out tile is only held briefly: after UNREAD_HOLD_MS it is offered again even without a new click
    const now = Date.now; Date.now = () => now() + B.PC.UNREAD_HOLD_MS + 1000;
    const later = entry();
    Date.now = now;
    B.broken.delete('high2');
    const taken = await B.PK.redrawLibrarySlide(x.lib, x.look, '', i, { layout: 'photo-card', reuse: true });
    const offered = entry();
    return { first, second, refused: refused.ok ? 'ok' : refused.reasons, greyed, later, taken: taken.ok, offered, hold: B.PC.UNREAD_HOLD_MS };
  }, { deckFn, P: { high: ref('high'), high2: ref('high2') }, HEAD, BODY });
  expect(r.first).toEqual({ pixels: false, box: null, faces: null, best: null, unread: true });
  expect(r.second.pixels).toBe(true);
  expect(r.second.box).not.toBeNull();
  expect(r.second.faces).toEqual([]);
  expect(r.second.unread).toBe(false);
  expect(r.second.best).toBe('bottom');
  expect(r.refused).toEqual([CARD_UNREAD]);
  expect(r.greyed).toEqual({ enabled: false, reason: CARD_UNREAD });
  expect(r.hold).toBeLessThanOrEqual(30_000);
  expect(r.later.reason).not.toBe(CARD_UNREAD);
  expect(r.taken).toBe(true);
  expect(r.offered.reason).not.toBe(CARD_UNREAD);
});

test('BB3 a deck with one unreadable picture still builds, every word kept, one writer call; the report and the notes say what could not be checked; the card and the band are not used for it', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async ({ deckFn, P, HEAD, BODY, HEAD2, BODY2 }) => {
    const B = (window as any).__BB; const deck = eval(deckFn);
    B.broken.add('high2');
    const x = await deck([{ id: 'high', ref: P.high, head: HEAD, body: BODY }, { id: 'high2', ref: P.high2, head: HEAD2, body: BODY2 }], [{ id: 'high', width: 900, height: 1350, content: 'photo' }, { id: 'high2', width: 900, height: 1350, content: 'photo' }]);
    B.broken.clear();
    return { calls: x.calls, miss: x.miss, layouts: x.lib.plan.specs.map((s: any) => s.layout), images: x.lib.plan.specs.map((s: any) => String(s.fields.image ?? '').slice(8).split('#')[0]), unread: x.lib.unreadPictures ?? null, notes: x.notes, variety: (x.lib.photoVariety ?? []).map((v: any) => v.why) };
  }, { deckFn, P: { high: ref('high'), high2: ref('high2') }, HEAD, BODY, HEAD2, BODY2 });
  expect(r.calls).toBe(1);
  expect(r.miss, 'every word of the text is on a slide').toBe(0);
  expect(r.layouts).toHaveLength(4);
  const k = r.images.indexOf('high2');
  expect(k, r.images.join(', ')).toBeGreaterThan(0);
  expect(['photo-card', 'photo-top-bleed']).not.toContain(r.layouts[k]);
  expect(r.unread).toEqual([{ slide: k + 1, picture: 'high2', why: 'the picture high2 could not be read, so its faces and subject could not be checked (the photo card and the band at the top were not used for it)' }]);
  expect(r.notes).toContain(`Pictures: slide ${k + 1}: the picture high2 could not be read, so its faces and subject could not be checked (the photo card and the band at the top were not used for it)`);
});

test('BB4 readable pictures behave as before: the card sides, the deck and its notes; nothing says "could not be read"; a deck made after a failed read is the same as one made without', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async ({ deckFn, P, HEAD, BODY, HEAD2, BODY2 }) => {
    const B = (window as any).__BB; const deck = eval(deckFn);
    const { style } = B.DL.styleFromPack(B.PR.presetPackFor('editorial-collage', false, null));
    const d = await B.DL.drawOne({ layout: 'photo-card', fields: { headline: HEAD, body: BODY, image: P.high }, accents: [] }, 0, style, { handle: '@x', index: 1, total: 3, cut: 'plain', invert: false, density: 'normal' });
    const sides = await B.PC.cardSidesOf(d.built, P.high);
    const photos = [{ id: 'high', ref: P.high, head: HEAD, body: BODY }, { id: 'land', ref: P.land, head: HEAD2, body: BODY2 }];
    const look = [{ id: 'high', width: 900, height: 1350, content: 'photo' }, { id: 'land', width: 1500, height: 1000, content: 'photo' }];
    const summary = (x: any) => ({ layouts: x.lib.plan.specs.map((s: any) => s.layout), variants: x.lib.variants, unread: x.lib.unreadPictures ?? null, notes: x.notes, miss: x.miss });
    const a = summary(await deck(photos, look));
    // a failed read of both pictures in between (as a picture still loading would give), then the same deck again
    B.broken.add('high'); B.broken.add('land');
    await B.PF.photoPixels(P.high); await B.PF.photoPixels(P.land); await B.FS.salientBox(P.high, 0.5, 0.5); await B.FF.facesOf(P.land);
    B.broken.clear();
    const b = summary(await deck(photos, look));
    return { sides, a, b };
  }, { deckFn, P: { high: ref('high'), land: ref('land', 1500, 1000) }, HEAD, BODY, HEAD2, BODY2 });
  expect(r.sides.unread ?? false).toBe(false);
  expect(r.sides.best).toBe('bottom');
  expect(r.sides.ok.bottom).toBe(true);
  expect(r.a.unread).toBeNull();
  expect(r.a.miss).toBe(0);
  expect(r.a.notes.some((n: string) => /could not be read/.test(n))).toBe(false);
  expect(r.b).toEqual(r.a);
});
