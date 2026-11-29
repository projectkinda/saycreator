// Round AR step 1: photo-card, a portrait or square photo edge to edge with the headline and its line on a card at the bottom or the top. Code-chosen (never in the writer's menu), last in
// the layout list, in the picker under "Full photo" ("text on a card"; looks "Card at the bottom" / "Card at the top"). Landscape photos and screenshots are refused. The card goes on the side
// away from the photo's subject (its saliency box and the faces, as in Round AF); with the subject under the card on both sides the layout is refused for that picture, and the picker says so
// on its own line under "Why not the others". Pictures are made in the page; the face finder is a stand-in: ZERO model calls.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(4 * 60_000);

/** Portrait photos (900 x 1350) on a plain wall: one figure high, one figure low, three figures from top to bottom; a landscape photo; a portrait screenshot. */
const makePics = (page: Page) => page.evaluate(() => {
  const fig = (g: CanvasRenderingContext2D, cx: number, cy: number, s: number, shirt: string) => {
    g.fillStyle = shirt; g.beginPath(); g.ellipse(cx, cy + 2.2 * s, 1.2 * s, 1.8 * s, 0, 0, 7); g.fill();
    g.fillStyle = '#c68b62'; g.beginPath(); g.arc(cx, cy, 0.75 * s, 0, 7); g.fill();
    g.fillStyle = '#2b1d14'; g.beginPath(); g.arc(cx, cy - 0.35 * s, 0.7 * s, Math.PI, 0); g.fill();
  };
  const wall = (w: number, h: number) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d9d4cc'); gr.addColorStop(1, '#bdb6aa'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    return { c, g };
  };
  const high = wall(900, 1350); fig(high.g, 450, 200, 80, '#2471a3');
  const low = wall(900, 1350); fig(low.g, 450, 900, 80, '#e67e22');
  const stack = wall(900, 1350); [150, 600, 1050].forEach((y, i) => fig(stack.g, 450, y, 70, ['#c0392b', '#27ae60', '#8e44ad'][i]));
  const land = wall(1500, 1000); fig(land.g, 750, 400, 90, '#16a085');
  return { high: high.c.toDataURL('image/jpeg', 0.92), low: low.c.toDataURL('image/jpeg', 0.92), stack: stack.c.toDataURL('image/jpeg', 0.92), land: land.c.toDataURL('image/jpeg', 0.92) };
});

const HEAD = 'Leave room around your subject.';
const BODY = 'A small figure on a long path feels bigger than a close-up. Space makes people look for the story.';

test('AR1 photo-card: the card inside the 48 px margins at the bottom or the top, the words on it at readable sizes, every word kept, the photo edge to edge; the phone checks pass', async ({ page }) => {
  await page.goto('/images/carousel');
  const pics = await makePics(page);
  const r: any = await page.evaluate(async ({ pics, HEAD, BODY }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts'); const FA: any = await import('/src/reference/faithful.ts');
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    FA.setPictureResolver(async (ref: string) => (pics as any)[ref.slice(8).split('#')[0]] ?? null);
    const out: any[] = [];
    for (const st of ['editorial-collage', 'dark-quiet', 'style-1']) for (const v of [0, 1]) {
      const { style } = DL.styleFromPack(PR.presetPackFor(st, false, null));
      const d = await DL.drawOne({ layout: 'photo-card', fields: { headline: HEAD, body: BODY, image: 'picture:low#w=900&h=1350&fx=0.5&fy=0.5&z=1&k=p' }, accents: [] }, v, style, { handle: '@saycreator', index: 2, total: 7, cut: 'plain', invert: false, density: 'normal' });
      const texts = (d.built?.layers ?? []).filter((l: any) => l.kind === 'text' && /title|body/.test(l.name ?? l.id));
      out.push({ st, v, problems: d.problems, card: d.built?.plan?.card, pic: d.built?.drawnPictures?.[0], sizes: texts.map((l: any) => ({ name: l.name ?? l.id, size: l.style.size, x: l.x, w: l.width })), text: SC.visibleTextOf(d.built?.layers ?? []) });
    }
    return out;
  }, { pics, HEAD, BODY });
  for (const x of r) {
    const k = `${x.st} look ${x.v + 1}`;
    expect(x.problems, k).toEqual([]);
    expect(x.card.x, k).toBe(48);
    expect(x.card.x + x.card.w, k).toBe(1032);
    expect(x.card.h, k).toBeLessThanOrEqual(560);
    if (x.v === 0) expect(x.card.y + x.card.h, `${k}: the card at the bottom`).toBeLessThanOrEqual(1250);
    else expect(x.card.y, `${k}: the card at the top`).toBe(x.card.topY);
    // the photo covers the whole slide
    expect(x.pic.x, k).toBeLessThanOrEqual(0);
    expect(x.pic.x + x.pic.w, k).toBeGreaterThanOrEqual(1080);
    expect(x.pic.y, k).toBeLessThanOrEqual(0);
    expect(x.pic.y + x.pic.h, k).toBeGreaterThanOrEqual(1350);
    // the words sit on the card, at readable sizes
    for (const t of x.sizes) {
      expect(t.size, `${k} ${t.name}`).toBeGreaterThanOrEqual(t.name === 'title' ? 48 : 44);
      expect(t.x, `${k} ${t.name}`).toBeGreaterThanOrEqual(48);
      expect(t.x + t.w, `${k} ${t.name}`).toBeLessThanOrEqual(1032);
    }
    expect(x.text.replace(/\s+/g, ' ').toLowerCase(), k).toContain('a small figure on a long path feels bigger than a close-up.');
    expect(x.text.toLowerCase(), k).toContain('leave room around your subject');
  }
});

test('AR2 photo-card takes a portrait or square photo only: a landscape photo and a screenshot are refused', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const IP: any = await import('/src/carousel/imagePlace.ts');
    const IM: any = await import('/src/carousel/layouts/images.ts');
    const P = (id: string, w: number, h: number, content = 'photo') => ({ id, width: w, height: h, content });
    const one = (p: any) => !!IP.placeOne('photo-card', 0, [p]);
    return { portrait: one(P('a', 900, 1350)), square: one(P('b', 1200, 1200)), landscape: one(P('c', 1500, 1000)), shot: one(P('d', 900, 1350, 'screenshot')), textOver: IM.TEXT_OVER_PICTURE.includes('photo-card') };
  });
  expect(r).toEqual({ portrait: true, square: true, landscape: false, shot: false, textOver: true });
});

test('AR3 the card goes away from the subject: a figure high gets the card at the bottom, a figure low at the top; a subject from top to bottom refuses the layout; a face under the card counts', async ({ page }) => {
  await page.goto('/images/carousel');
  const pics = await makePics(page);
  const r: any = await page.evaluate(async ({ pics, HEAD, BODY }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts'); const FA: any = await import('/src/reference/faithful.ts');
    const FF: any = await import('/src/carousel/faceFind.ts'); const PC: any = await import('/src/carousel/photoCard.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    FA.setPictureResolver(async (ref: string) => (pics as any)[ref.slice(8).split('#')[0].split('-')[0]] ?? null);
    const { style } = DL.styleFromPack(PR.presetPackFor('editorial-collage', false, null));
    const sidesOf = async (id: string, faces: any[] = []) => {
      FF.setFaceFinder(async () => faces);
      const ref = `picture:${id}#w=900&h=1350&fx=0.5&fy=0.5&z=1&k=p`;
      const d = await DL.drawOne({ layout: 'photo-card', fields: { headline: HEAD, body: BODY, image: ref }, accents: [] }, 0, style, { handle: '@x', index: 2, total: 7, cut: 'plain', invert: false, density: 'normal' });
      const s = await PC.cardSidesOf(d.built, ref);
      FF.setFaceFinder(null);
      return s;
    };
    return {
      high: await sidesOf('high'),
      low: await sidesOf('low'),
      stack: await sidesOf('stack'),
      // the figure high, and a face low in the photo (a second person): the card at the bottom would sit on the face
      faceLow: await sidesOf('high-2', [{ x0: 0.4, y0: 0.78, x1: 0.6, y1: 0.9, score: 0.95 }]),
      refusal: PC.CARD_REFUSAL,
    };
  }, { pics, HEAD, BODY });
  expect(r.high.best).toBe('bottom');
  expect(r.low.best).toBe('top');
  expect(r.stack.best, JSON.stringify(r.stack)).toBeNull();
  expect(r.stack.ok).toEqual({ bottom: false, top: false });
  expect(r.faceLow.ok.bottom).toBe(false);
  expect(r.faceLow.faces.bottom).toBe(1);
  // without the face the figure high takes the card at the bottom (above); the face low rules the bottom out, and the figure is under the card at the top: refused
  expect(r.faceLow.ok.top).toBe(false);
  expect(r.faceLow.best).toBeNull();
  expect(r.refusal).toBe("The photo's subject would sit under the card at the top and at the bottom.");
});

test('AR4 the picker: photo-card is under "Full photo" (text on a card, two looks); a click puts the card away from the subject; a picture with the subject under both sides is refused with its reason on its own line', async ({ page }) => {
  await page.goto('/images/carousel');
  const pics = await makePics(page);
  const r: any = await page.evaluate(async ({ pics, HEAD, BODY }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts'); const FA: any = await import('/src/reference/faithful.ts');
    const PK: any = await import('/src/carousel/designLibraryPick.ts'); const LP: any = await import('/src/carousel/layoutPurpose.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    FA.setPictureResolver(async (ref: string) => (pics as any)[ref.slice(8).split('#')[0]] ?? null);
    const plan = (pic: string) => ({ title: 'x', slides: [
      { layout: 'statement', fields: { headline: 'Three photo tips' }, accents: [] },
      { layout: 'split-half', fields: { headline: HEAD, body: BODY, image: `picture:${pic}#w=900&h=1350&fx=0.5&fy=0.5&z=1&k=p` }, accents: [], pin: { picture: pic } },
      { layout: 'statement', fields: { headline: 'Save this for your next shoot.' }, accents: [] },
    ] });
    const deck = async (pic: string) => {
      const p = { id: 'fake', write: async () => ({ text: JSON.stringify(plan(pic)), ms: 5 }) };
      const look = { pack: PR.presetPackFor('editorial-collage', false, null), hasPhoto: true, images: [{ id: pic, width: 900, height: 1350, content: 'photo' }], site: '' };
      const out = await DL.designLibraryDeck({ text: `Three photo tips. ${HEAD} ${BODY} Save this for your next shoot.`, slides: 3, tone: 'clear', format: 'carousel', keepEverySentence: true }, look, '', p, new AbortController().signal);
      return { lib: out.designed.library, look };
    };
    const res: any = {};
    for (const pic of ['high', 'low', 'stack']) {
      const { lib, look } = await deck(pic);
      const i = lib.plan.specs.findIndex((s: any) => String(s.fields.image ?? '').includes(pic));
      const before = PK.galleryModel(lib, look, '', i).entries.find((e: any) => e.layout === 'photo-card');
      const tile = await PK.drawGalleryTile(lib, look, '', i, 'photo-card', 0);
      const after = PK.galleryModel(lib, look, '', i);
      const entry = after.entries.find((e: any) => e.layout === 'photo-card');
      const grid = LP.purposeGrid(after.entries, new Set(tile ? [] : ['photo-card']));
      const click = await PK.redrawLibrarySlide(lib, look, '', i, { layout: 'photo-card', reuse: true });
      res[pic] = { i, before: { enabled: before?.enabled }, tile: !!tile, entry: { enabled: entry?.enabled, reason: entry?.reason ?? null }, off: grid.off.map((o: any) => `${o.purpose.name}: ${o.reason}`), click: click.ok ? { variant: click.library.variants[i] } : { reasons: click.reasons } };
    }
    return { res, purpose: LP.purposeLabel('photo-card'), looks: LP.looksOf('photo-card') };
  }, { pics, HEAD, BODY });
  expect(r.purpose).toBe('Full photo, text on a card');
  expect(r.looks).toEqual(['Card at the bottom', 'Card at the top']);
  // the figure high: the card at the bottom (look 1); the figure low: at the top (look 2), whatever look the tile asked for
  expect(r.res.high.tile).toBe(true);
  expect(r.res.high.click.variant).toBe(1);
  expect(r.res.low.tile).toBe(true);
  expect(r.res.low.click.variant).toBe(2);
  // the subject from top to bottom: the tile is not drawn, the click is refused with the reason, the picker names it on its own line
  expect(r.res.stack.tile).toBe(false);
  expect(r.res.stack.click.reasons).toEqual(["The photo's subject would sit under the card at the top and at the bottom."]);
  expect(r.res.stack.entry).toEqual({ enabled: false, reason: "The photo's subject would sit under the card at the top and at the bottom." });
  expect(r.res.stack.off).toContain("Full photo, text on a card: The photo's subject would sit under the card at the top and at the bottom.");
});

test('AR5 code-chosen: photo-card is the last layout of the list, hidden from the writer, and never in the writer prompt', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const L: any = await import('/src/carousel/layouts/index.ts');
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts');
    const pack = PR.presetPackFor('editorial-collage', false, null); const { style } = DL.styleFromPack(pack);
    const prompt = DL.buildLibraryPrompt({ text: 'Five tips.', slides: 7, tone: 'clear', format: 'carousel', styleChoice: 'editorial-collage', styles: [] }, { pack, hasPhoto: true, images: [{ id: 'p1', width: 900, height: 1350, content: 'photo' }] }, style, 'brief', 7);
    return { last: L.LAYOUT_IDS[L.LAYOUT_IDS.length - 1], hidden: DL.WRITER_HIDDEN.includes('photo-card'), inPrompt: prompt.includes('photo-card') };
  });
  expect(r).toEqual({ last: 'photo-card', hidden: true, inPrompt: false });
});
