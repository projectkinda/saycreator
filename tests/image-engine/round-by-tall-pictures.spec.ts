// Round BY fault 3: tall pictures (0.62 wide or narrower) drawn tiny. R2: twin-photos and photo-grid never take a tall picture (13 to 17% of the slide's width there). R1: the 22%-width rule of
// tall screenshots holds for every tall picture, read as a photo or not (a phone screenshot sent as a JPEG reads as a photo): a tall photo is moved to a layout that draws it at 22% or more,
// never to one under it, and when no layout keeps every word at 22%, it gets its own picture slide. R4: the report lists each picture's reading and whether the person switched it.
// Pictures are drawn by the test. FAKE writer: no model call.
import { expect, test } from '@playwright/test';

test.setTimeout(4 * 60_000);

test('BY3 R2: tiles take no tall picture; R1: a tall photo counts as tall; R4: the readings in the report', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const IP: any = await import('/src/carousel/imagePlace.ts');
    const PS: any = await import('/src/carousel/photoShape.ts');
    const REP: any = await import('/src/reference/report.ts');
    const tall = { id: 'tall', width: 720, height: 1280, content: 'photo' };
    const wide = { id: 'wide', width: 1200, height: 800, content: 'photo' };
    const wide2 = { id: 'wide2', width: 1200, height: 900, content: 'photo' };
    const idsOf = (f: any) => (f ? Object.values(f).map((v: any) => /^picture:([^#]+)/.exec(String(v))?.[1]).filter(Boolean) : null);
    const twinTall = idsOf(IP.placeOne('twin-photos', 0, [tall, wide, wide2]));
    const gridTall = idsOf(IP.placeOne('photo-grid', 0, [tall, wide, wide2, { id: 'w3', width: 1200, height: 800, content: 'photo' }, { id: 'w4', width: 1000, height: 800, content: 'photo' }]));
    IP.tallTileRule.on = false;
    const twinOff = idsOf(IP.placeOne('twin-photos', 0, [tall, wide]));
    IP.tallTileRule.on = true;
    const isTall = [PS.isTallShot(tall), PS.isTallShot({ ...tall, content: 'screenshot' }), PS.isTallShot(wide), PS.isTallShot({ width: 900, height: 1280, content: 'photo' })];
    IP.tallPictureRule.on = false;
    const isTallOff = [PS.isTallShot(tall), PS.isTallShot({ ...tall, content: 'screenshot' })];
    IP.tallPictureRule.on = true;
    const readings = REP.pictureReadingsOf([
      { id: 'a', kind: 'photo', width: 596, height: 1280, content: 'photo', label: 'phone screen showing colorful globe', labelAuto: true },
      { id: 'o', kind: 'object', width: 100, height: 100 },
      { id: 'b', kind: 'photo', width: 720, height: 1280, content: 'photo', contentSwitched: true, label: 'Wrapped' },
      { id: 'c', kind: 'photo', width: 597, height: 254 },
    ]);
    return { twinTall, gridTall, twinOff, isTall, isTallOff, readings };
  });
  expect([...r.twinTall].sort()).toEqual(['wide', 'wide2']);
  expect(r.gridTall).not.toContain('tall');
  expect(r.twinOff).toContain('tall');
  expect(r.isTall).toEqual([true, true, false, false]);
  expect(r.isTallOff).toEqual([false, true]);
  expect(r.readings).toEqual([
    { picture: 1, id: 'a', width: 596, height: 1280, reading: 'photo', readFrom: 'its pixels', name: 'phone screen showing colorful globe', nameFrom: 'automatic' },
    { picture: 2, id: 'b', width: 720, height: 1280, reading: 'photo', readFrom: 'switched by you', name: 'Wrapped', nameFrom: 'typed' },
    { picture: 3, id: 'c', width: 597, height: 254, reading: 'screenshot', readFrom: 'no reading (treated as a screenshot)', name: null, nameFrom: null },
  ]);
});

test('BY3b through the app path: a tall picture is drawn at 22% of the width or more, every picture used; a refused tall picture can get its own picture slide', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const D: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const FA: any = await import('/src/reference/faithful.ts');
    const PS: any = await import('/src/carousel/photoShape.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const pic = (w: number, h: number, i: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = `hsl(${i * 70},40%,45%)`; g.fillRect(0, 0, w, h); g.fillStyle = '#eee'; g.fillRect(w * 0.3, h * 0.3, w * 0.4, h * 0.3); return c.toDataURL('image/png'); };
    const data: Record<string, string> = {};
    FA.setPictureResolver(async (ref: string) => data[ref.slice('picture:'.length).split('#')[0]] ?? null);
    const run = async (text: string, slides: any[], images: any[], asked: number) => {
      images.forEach((p, i) => { data[p.id] = pic(p.width, p.height, i); });
      let calls = 0;
      const provider = { id: 'dev-cli', label: 'fake', async write() { calls++; return { text: JSON.stringify({ title: 'T', slides }), ms: 1 }; } };
      const look = { pack: PR.presetPackFor('editorial-collage', false), hasPhoto: true, images, brief: '', site: '' };
      const res = await D.designLibraryDeck({ text, slides: asked, tone: 'clear', format: 'carousel', styleChoice: 'editorial-collage', styles: [], keepEverySentence: true }, look, '@saycreator', provider, new AbortController().signal);
      const ids = Object.keys(res.designed.slides).sort((a, b) => Number(a) - Number(b));
      const fits = ids.flatMap((id) => (res.designed.slides[id].built.images ?? []).map((im: any) => { const pid = String(im.src).slice(8).split('#')[0]; const f = PS.photoFitOf(res.designed.slides[id].built.images, pid, '', 0); return { slide: Number(id) + 1, id: pid, width: f?.widthShare ?? null }; }));
      return { calls, layouts: res.designed.library.layouts, fits, photoSlides: res.designed.library.photoSlidesAdded ?? [], unused: res.designed.library.pictureUse?.unused ?? null, notes: res.designed.notes };
    };
    // a JPEG phone screenshot that reads as a photo, under a 60-character headline with a short body (report (17)'s slide 6): drawn at 22% of the width or more
    const shortBody = await run('Spotify says my audio twin lives close to Brussels, Belgium. Age 41, Taurus, usually listens in the early evening.\n\nWhat was yours? Comment it.', [
      { layout: 'statement', fields: { headline: 'My audio twin.' }, accents: [] },
      { layout: 'headline-body-image', fields: { headline: 'Spotify says my audio twin lives close to Brussels, Belgium.', body: 'Age 41, Taurus, usually listens in the early evening.' }, accents: ['audio twin'] },
      { layout: 'cta-button', fields: { headline: 'What was yours?', button: 'Comment it' }, accents: [] },
    ], [{ id: 'twin', width: 596, height: 1280, content: 'photo', label: 'phone screen showing colorful globe' }], 3);
    // a tall screenshot (never the cover, never the closing) next to a do-dont pair whose captions match no picture: drawn at 22% of the width or more somewhere, every picture used
    const body = '';
    const longBody = await run('Two ways to share your year. Posting a long thread about it. Posting one clear picture of it.\n\nWhat was yours? Comment it.', [
      { layout: 'statement', fields: { headline: 'Two ways to share your year.' }, accents: [] },
      { layout: 'do-dont', fields: { title: 'Two ways to share', wrong: 'Posting a long thread about it.', right: 'Posting one clear picture of it.' }, accents: [] },
      { layout: 'cta-button', fields: { headline: 'What was yours?', button: 'Comment it' }, accents: [] },
    ], [{ id: 'twin2', width: 720, height: 1280, content: 'screenshot', label: 'phone screen with a list of songs' }, { id: 'wide9', width: 1200, height: 800, content: 'photo', label: 'a desk with a laptop' }], 3);
    // the step that gives a refused tall picture its own slide: a screenshot is allowed when it is named (`only`), and the photo-full slide is drawn and kept
    const { style } = D.styleFromPack(structuredClone(PR.presetPackFor('editorial-collage', false)));
    const PSl: any = await import('/src/carousel/photoSlides.ts');
    data.own = pic(596, 1280, 5);
    const deck = [{ layout: 'statement', fields: { headline: 'One' }, accents: [] }, { layout: 'statement', fields: { headline: 'Two' }, accents: [] }, { layout: 'cta-button', fields: { headline: 'Three?', button: 'Comment it' }, accents: [] }];
    const shot = { id: 'own', width: 596, height: 1280, content: 'screenshot' };
    const draw = async (sp: any, i: number, d: any[]) => { const x = await D.drawOne(sp, 0, style, { handle: '@saycreator', index: i, total: d.length, cut: 'plain', invert: false, density: 'normal' }); return x.built && !x.problems.length ? x.built.images ?? [] : null; };
    const own = await PSl.addPhotoSlides(deck, [shot], 2, style, draw, { only: ['own'], tall: true });
    const before = await PSl.addPhotoSlides(deck, [shot], 2, style, draw, { only: ['own'] });
    return { shortBody, longBody, bodyLen: body.length, own: { layouts: own.specs.map((s: any) => s.layout), added: own.added.length, ref: own.specs.find((s: any) => s.photoSlide)?.fields.image ?? null }, before: before.added.length };
  });
  expect(r.bodyLen).toBeLessThanOrEqual(140);
  expect(r.shortBody.calls).toBe(1);
  const t = r.shortBody.fits.filter((f: any) => f.id === 'twin');
  expect(t.length, JSON.stringify(r.shortBody)).toBe(1);
  expect(t[0].width).toBeGreaterThanOrEqual(0.22);
  expect(r.longBody.calls).toBe(1);
  const t2 = r.longBody.fits.filter((f: any) => f.id === 'twin2');
  expect(t2.length, JSON.stringify(r.longBody)).toBe(1);
  expect(t2[0].width).toBeGreaterThanOrEqual(0.22);
  expect(r.longBody.unused).toEqual([]);
  expect(r.own.added).toBe(1);
  expect(r.own.layouts).toContain('photo-full');
  expect(r.own.layouts[r.own.layouts.length - 1]).toBe('cta-button');
  // a screenshot is drawn as one: no photo mark on its reference
  expect(r.own.ref).not.toMatch(/k=p/);
  // without the switch a screenshot still never goes on a photo slide (Round R)
  expect(r.before).toBe(0);
});
