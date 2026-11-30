// Round AW part 2: photo-top-bleed. The photo covers the slide from the top edge and both side edges (no band of ground above it) down to 55-60% of the slide; the page counter is
// in the footer on the slide's own ground (Round AW part 2b), and the chrome still on the photo (the handle) reads (Round V's repair); the headline (76, never under 56) and the text (44) sit
// below inside the margins. Landscape, square and 4:5 photos; a 3:4 photo would lose 44%, a 2:3 portrait, a screenshot or a stand-in are refused in plain words. Hidden from the writer; the picker shows it, and photo-card, as a tile on every
// photo slide from the first time it opens; a layout the person picks is never moved by the code. ZERO model calls; pictures made in the page.
import { expect, test, type Page } from '@playwright/test';
import { deckDrawn, openTab, toStep } from './ui';

test.setTimeout(6 * 60_000);

const STYLES = ['dark-quiet', 'editorial-collage', 'film-paper', 'glass-gradient', 'hot-flat', 'mono-poster', 'object-neon', 'style-1', 'style-2', 'style-3', 'style-4', 'style-5', 'style-6', 'style-7', 'style-8'];
const HEAD = 'Chase the last light in Porto';
const BODY = 'At sunset the narrow street frames the river and the hills across it. Walk down to the water slowly and let the evening do the work.';

/** Helpers in the page: a synthetic photo (a sky, a ground and a detailed subject block), and photo-top-bleed drawn and checked. */
const HELP = `window.__AW = (() => {
  const scene = (w, h, o = {}) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.fillStyle = o.sky ?? '#9cc3e0'; g.fillRect(0, 0, w, h * 0.55); g.fillStyle = o.ground ?? '#5d7f95'; g.fillRect(0, h * 0.55, w, h * 0.45);
    const sx = (o.sx ?? 0.5) * w, sy = (o.sy ?? 0.6) * h, sw = w * (o.ss ?? 0.3), sh = h * (o.ss ?? 0.3) * 0.8;
    g.fillStyle = '#c8362b'; g.fillRect(sx - sw / 2, sy - sh / 2, sw, sh);
    for (let i = 0; i < 40; i++) { g.fillStyle = i % 2 ? '#ffe9a8' : '#2a2a2a'; g.fillRect(sx - sw / 2 + (i % 8) * sw / 8 + 4, sy - sh / 2 + Math.floor(i / 8) * sh / 5 + 4, sw / 16, sh / 10); }
    return c.toDataURL('image/jpeg', 0.9);
  };
  const PICS = {};
  // Round BB: the stand-ins are set after the code that loads the photo library (presets), which sets its own resolver when it loads: set before it, the first drawing of a cold page read
  // no picture. The guard fails loudly if any stand-in cannot be read, so this can never pass silently again.
  const use = async () => {
    await import('/src/carousel/presets.ts'); const FA = await import('/src/reference/faithful.ts'); FA.setPictureResolver(async (ref) => PICS[ref.slice(8).split('#')[0]] ?? null);
    for (const id of Object.keys(PICS)) if (!(await FA.resolvePictureRef('picture:' + id))) throw new Error('stand-in picture ' + id + ' cannot be read: the picture resolver was replaced');
  };
  const draw = async (styleId, fields, v, info) => {
    await use();
    const DL = await import('/src/carousel/designLibrary.ts'); const PR = await import('/src/carousel/presets.ts'); const T = await import('/src/image-engine/draw/text.ts');
    const fonts = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const { style } = DL.styleFromPack(PR.presetPackFor(styleId, false, null));
    const d = await DL.drawOne({ layout: 'photo-top-bleed', fields, accents: [] }, v, style, { handle: '@saycreator', index: 5, total: 8, cut: 'plain', invert: false, density: 'normal', ground: 0 });
    if (!d.built) return { problems: d.problems };
    const why = await DL.bleedRefusal(d, fields.image, info);
    const st = await DL.settlePhotoContrast([d], ['photo-top-bleed']);
    const b = st.drawn[0].built;
    const DR = await import('/src/carousel/layouts/draw.ts');
    const texts = b.layers.filter((l) => l.kind === 'text' && l.visible !== false && (l.text ?? '').trim()).map((l) => { let size = l.style?.size; try { size = T.layoutText(l).size; } catch {} return { name: l.name, text: l.text, x: l.x, y: l.y, w: l.width, h: l.height, size: Math.round(size), ground: l.style?.color ? DR.contrast(l.style.color, b.fieldBg) : null }; });
    return { why, images: b.images, drawn: b.drawnPictures, texts, row: st.rows[0] ?? null, fieldBottom: b.fieldBottom, pageIndex: !!style.deco?.pageIndex };
  };
  return { scene, PICS, use, draw };
})();`;
const setup = async (page: Page, pics: Record<string, [number, number, Record<string, unknown>?]>) => {
  await page.goto('/images/carousel');
  await page.evaluate(HELP);
  await page.evaluate((pics) => { const A = (window as any).__AW; for (const [id, [w, h, o]] of Object.entries(pics)) A.PICS[id] = A.scene(w, h, o ?? {}); }, pics);
};
const ref = (id: string, w: number, h: number, photo = true) => `picture:${id}#w=${w}&h=${h}&fx=0.5&fy=0.5&z=1${photo ? '&k=p' : ''}`;
const draw = (page: Page, styleId: string, fields: Record<string, string>, v: 0 | 1, info?: Record<string, unknown>) => page.evaluate(({ styleId, fields, v, info }) => (window as any).__AW.draw(styleId, fields, v, info), { styleId, fields, v, info }) as Promise<any>;
const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

test('AWB1 a 3:2 photo on all 15 styles, both looks: the photo from the top edge across the whole width down to 55-60% of the slide; the words below inside the margins and the text area at 76 / 44; the page counter in the footer on the ground at 4.5:1, never on the photo; every word', async ({ page }) => {
  await setup(page, { land: [2400, 1600] });
  for (const s of STYLES) for (const v of [0, 1] as const) {
    const tag = `${s} look ${v + 1}`;
    const r = await draw(page, s, { headline: HEAD, num: '4', body: BODY, image: ref('land', 2400, 1600) }, v);
    expect(r.problems, tag).toBeUndefined();
    expect(r.why, tag).toBeNull();
    const d = r.drawn[0], im = r.images[0];
    const band = im.y + im.h;
    // out to the top and side edges: the drawn photo starts at the slide's top and covers its width
    expect(Math.round(d.y), tag).toBe(0);
    expect(d.x, tag).toBeLessThanOrEqual(0);
    expect(d.x + d.w, tag).toBeGreaterThanOrEqual(1080);
    expect(band, tag).toBe(v === 0 ? 810 : 743);
    const t = r.texts.filter((x: any) => x.name === 'title' || x.name === 'body');
    for (const x of t) {
      expect(x.x, tag).toBeGreaterThanOrEqual(48);
      expect(x.x + x.w, tag).toBeLessThanOrEqual(1032);
      expect(x.y, `${tag}: under the photo`).toBeGreaterThanOrEqual(band);
      expect(x.y + x.h, `${tag}: inside the text area`).toBeLessThanOrEqual(r.fieldBottom + 2);
    }
    expect(t.find((x: any) => x.name === 'title').size, tag).toBeGreaterThanOrEqual(56);
    expect(t.find((x: any) => x.name === 'body').size, tag).toBeGreaterThanOrEqual(44);
    for (const x of r.texts.filter((x: any) => x.name === 'recurring')) expect(x.size, tag).toBeGreaterThanOrEqual(36);
    // Round AW part 2b: the page counter is in the footer on the slide's own ground, outside the photo box (the photo's band from the top edge), at 4.5:1 or better on the ground, inside
    // the 48 px margins; style-4 and style-8 draw no counter (their footer is the handle and the brand)
    const counter = r.texts.find((x: any) => x.name === 'recurring' && (/^\d+ \/ \d+$/.test(x.text.trim()) || (r.pageIndex && /^\d{2}$/.test(x.text.trim()))));
    if (s === 'style-4' || s === 'style-8') expect(counter, tag).toBeUndefined();
    else {
      expect(counter, `${tag}: a page counter`).toBeTruthy();
      expect(counter.y, `${tag}: the counter is in the footer, below the photo`).toBeGreaterThanOrEqual(Math.max(band, 1200));
      expect(counter.y + counter.h, tag).toBeLessThanOrEqual(1350);
      expect(counter.x, tag).toBeGreaterThanOrEqual(48);
      expect(counter.x + counter.w, tag).toBeLessThanOrEqual(1032);
      expect(counter.ground, `${tag}: the counter on the ground`).toBeGreaterThanOrEqual(4.5);
      for (const x of r.texts.filter((x: any) => x.name === 'recurring' && x !== counter && x.y > 1200)) expect(x.x + x.w <= counter.x || x.x >= counter.x + counter.w, `${tag}: the counter clear of "${x.text}"`).toBe(true);
    }
    // the chrome still on the photo (the handle) reads (4.5:1, after Round V's repair)
    for (const role of r.row?.roles ?? []) if (role.role === 'recurring') expect(role.pass, `${tag}: ${role.text}`).toBe(true);
    const shown = new Set(words(t.map((x: any) => x.text).join(' ')));
    for (const w of words(`4. ${HEAD} ${BODY}`)) expect(shown.has(w), `${tag}: "${w}"`).toBe(true);
  }
});

test('AWB2 the photos it takes and refuses, in plain words: landscape, square and a subject near the top edge yes; 4:5 with the band at its tallest; 3:4 would lose 44%; 2:3, a screenshot and a stand-in are refused', async ({ page }) => {
  await setup(page, { land: [2400, 1600], sq: [2000, 2000], p45: [1600, 2000, { sy: 0.55, ss: 0.25 }], p34: [1500, 2000], p23: [1600, 2400], high: [2400, 1600, { sy: 0.08, ss: 0.25 }], shot: [2400, 1600] });
  const f = (image: string) => ({ headline: HEAD, body: 'At sunset the narrow street frames the river.', image });
  const r: Record<string, any> = {};
  r.land = await draw(page, 'style-3', f(ref('land', 2400, 1600)), 0);
  r.sq = await draw(page, 'style-3', f(ref('sq', 2000, 2000)), 0);
  r.p45 = await draw(page, 'style-3', f(ref('p45', 1600, 2000)), 1);
  r.p34 = await draw(page, 'style-3', f(ref('p34', 1500, 2000)), 0);
  r.p23 = await draw(page, 'style-3', f(ref('p23', 1600, 2400)), 0);
  r.high = await draw(page, 'style-3', f(ref('high', 2400, 1600)), 0);
  r.shot = await draw(page, 'style-3', f(ref('shot', 2400, 1600)), 0, { width: 2400, height: 1600, content: 'screenshot' });
  r.stand = await draw(page, 'style-3', f(ref('land', 2400, 1600, false)), 0);
  expect(r.land.why).toBeNull();
  expect(r.sq.why).toBeNull();
  // 4:5: the band at its tallest in both looks (the least cut, 40%), and the subject inside it
  expect(r.p45.why).toBeNull();
  expect(r.p45.images[0].y + r.p45.images[0].h).toBe(810);
  expect(r.p34.why).toBe('The band at the top would cut away 44% of this photo (the most is 40%).');
  expect(r.p23.why).toBe('This photo is too tall (2:3 or taller): the band at the top would cut away more than 40% of it.');
  // Round AW part 2b: the counter is not on the photo, so a subject near the top edge is no longer a reason to refuse
  expect(r.high.why).toBeNull();
  expect(r.shot.why).toBe("A screenshot never runs out to the slide's edges.");
  expect(r.stand.why).toBe("Only your own photos run out to the slide's edges; this picture is a stand-in.");
  // a stand-in is drawn in the band under the chrome, never out to the edges
  expect(r.stand.images[0].y).toBeGreaterThan(0);
  expect(r.stand.drawn?.[0]?.y ?? r.stand.images[0].y).toBeGreaterThan(0);
});

test('AWB3 hidden from the writer (the prompt never names it), just before photo-card at the end of the layout list, and the words move one to one from headline-body-image', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const L: any = await import('/src/carousel/layouts/index.ts');
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts'); const LM: any = await import('/src/carousel/layoutMap.ts');
    const pack = PR.presetPackFor('style-3', false, null); const { style } = DL.styleFromPack(pack);
    const look = { pack, hasPhoto: true, images: [{ id: 'p1', width: 2400, height: 1600, content: 'photo' }] };
    const prompt = DL.buildLibraryPrompt({ text: 'Five tips.', slides: 7, tone: 'clear', format: 'carousel', styleChoice: 'style-3', styles: [] }, look, style, 'brief', 7);
    const spec = { layout: 'headline-body-image', fields: { num: '2', headline: 'Say yes to the strange ride', body: 'We crossed a river in a yellow 2CV.', image: 'picture:p1#w=2400&h=1600&k=p' }, accents: [] };
    const opt = LM.layoutOptions(spec, look).find((o: any) => o.layout === 'photo-top-bleed');
    return { tail: L.LAYOUT_IDS.slice(-2), hidden: DL.WRITER_HIDDEN.includes('photo-top-bleed'), inPrompt: prompt.includes('photo-top-bleed'), opt: opt ? { fields: opt.fields, dropped: opt.dropped } : null };
  });
  expect(r.tail).toEqual(['photo-top-bleed', 'photo-card']);
  expect(r.hidden).toBe(true);
  expect(r.inPrompt).toBe(false);
  expect(r.opt).toEqual({ fields: { num: '2', headline: 'Say yes to the strange ride', body: 'We crossed a river in a yellow 2CV.' }, dropped: [] });
});

/** A two-slide-photo deck made by the code from a fake writer: a landscape photo slide and a 2:3 portrait photo slide. */
async function photoDeck(page: Page) {
  await setup(page, { wide: [2400, 1600, { sy: 0.6 }], tall: [1600, 2400, { sy: 0.6 }] });
  return page.evaluate(async () => {
    const A = (window as any).__AW; await A.use();
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const S = (layout: string, fields: Record<string, unknown>, picture?: number) => ({ layout, fields, accents: [], ...(picture ? { picture } : {}) });
    const first = { title: 'Porto', slides: [
      S('statement', { headline: 'Two evenings in Porto' }),
      S('headline-body-image', { headline: 'Chase the last light', body: 'At sunset the narrow street frames the river and the hills across it.' }, 1),
      S('statement', { headline: 'Details beat landmarks.' }),
      S('split-half', { headline: 'Look up at the arch', body: 'The best moment is the small orange cone under the arch.' }, 2),
      S('statement-card', { headline: 'Save this for your next trip' }),
    ] };
    const text = 'Two evenings in Porto. Chase the last light. At sunset the narrow street frames the river and the hills across it. Details beat landmarks. Look up at the arch. The best moment is the small orange cone under the arch. Save this for your next trip.';
    const look = { pack: PR.presetPackFor('style-3', false, null), hasPhoto: true, images: [{ id: 'wide', width: 2400, height: 1600, content: 'photo', label: 'river at sunset' }, { id: 'tall', width: 1600, height: 2400, content: 'photo', label: 'orange cone under an arch' }], site: '' };
    const p = { id: 'fake', write: async () => ({ text: JSON.stringify(first), ms: 5 }) };
    const out = await DL.designLibraryDeck({ text, slides: 5, tone: 'clear', format: 'carousel', keepEverySentence: true }, look, '', p, new AbortController().signal);
    (window as any).__deck = { lib: out.designed.library, look };
    return { layouts: out.designed.library.layouts, images: out.designed.library.plan.specs.map((s: any) => String(s.fields.image ?? '').split('#')[0]) };
  });
}

test('AWB4 the picker on a photo slide: photo-top-bleed and photo-card each have a tile before anything is drawn; on a 2:3 portrait the bleed tile says why it does not fit; a click on it is refused with the same reason', async ({ page }) => {
  const d: any = await photoDeck(page);
  const r: any = await page.evaluate(async () => {
    const A = (window as any).__AW; await A.use();
    const PK: any = await import('/src/carousel/designLibraryPick.ts'); const LP: any = await import('/src/carousel/layoutPurpose.ts');
    const { lib, look } = (window as any).__deck;
    const slideOf = (id: string) => lib.plan.specs.findIndex((s: any) => String(s.fields.image ?? '').startsWith('picture:' + id));
    const grid = (i: number) => { const m = PK.galleryModel(lib, look, '', i); return { photo: m.photo, tiles: LP.purposeGrid(m.entries, new Set(), { photo: m.photo }).tiles.map((t: any) => ({ name: t.purpose.name, best: t.best, fit: t.fit, reason: t.reason ?? null })) }; };
    const wide = slideOf('wide'), tall = slideOf('tall');
    const text = lib.plan.specs.findIndex((s: any) => !s.fields.image);
    const click = await PK.redrawLibrarySlide(lib, look, '', tall, { layout: 'photo-top-bleed', reuse: true });
    return { wide: grid(wide), tall: grid(tall), text: grid(text), click: click.ok ? 'ok' : click.reasons };
  });
  expect(d.images.filter(Boolean).length).toBe(2);
  const names = (g: any) => g.tiles.map((t: any) => t.best);
  // the landscape photo slide: both tiles, from the model alone (no tile drawn yet)
  expect(r.wide.photo).toBe(true);
  expect(names(r.wide)).toContain('photo-top-bleed');
  expect(names(r.wide)).toContain('photo-card');
  expect(r.wide.tiles.find((t: any) => t.best === 'photo-top-bleed')).toMatchObject({ name: 'Photo above or below, photo to the top edge' });
  // the 2:3 portrait: the bleed tile is there and does not fit, with the reason
  expect(r.tall.tiles.find((t: any) => t.best === 'photo-top-bleed')).toEqual({ name: 'Photo above or below, photo to the top edge', best: 'photo-top-bleed', fit: 'off', reason: 'This photo is too tall (2:3 or taller): the band at the top would cut away more than 40% of it.' });
  expect(names(r.tall)).toContain('photo-card');
  // a slide with no photo: no such tiles
  expect(r.text.photo).toBe(false);
  expect(names(r.text)).not.toContain('photo-top-bleed');
  // a click is refused with the same reason
  expect(r.click).toEqual(['This photo is too tall (2:3 or taller): the band at the top would cut away more than 40% of it.']);
});

test('AWB5 a bleed the person picks is theirs: the photo-shape step, the variety rule and the sentence restore never move it', async ({ page }) => {
  await photoDeck(page);
  const r: any = await page.evaluate(async () => {
    const A = (window as any).__AW; await A.use();
    const PK: any = await import('/src/carousel/designLibraryPick.ts'); const DL: any = await import('/src/carousel/designLibrary.ts');
    const { lib, look } = (window as any).__deck;
    const i = lib.plan.specs.findIndex((s: any) => String(s.fields.image ?? '').startsWith('picture:wide'));
    const picked = await PK.redrawLibrarySlide(lib, look, '', i, { layout: 'photo-top-bleed', reuse: true });
    if (!picked.ok) return { picked: picked.reasons };
    const specs = picked.library.plan.specs;
    // the other photo slide on the same arrangement family, to tempt the variety rule; the restore pass with a cut sentence on the picked slide
    const style = picked.library.style;
    const shape = await DL.applyPhotoShape(specs, look, style, '');
    const variety = await DL.applyPhotoVariety(specs, look, style, '');
    const restore = await DL.applySentenceRestore(specs.map((s: any, k: number) => (k === i ? { ...s, fields: { ...s.fields, body: 'At sunset the narrow street frames the river.' } } : s)), look, style, '', 'At sunset the narrow street frames the river, and the hills across it glow.');
    return { pin: specs[i].pin, layout: specs[i].layout, shape: shape.specs[i].layout, variety: variety.specs[i].layout, varietyRows: variety.rows.filter((x: any) => x.slide === i + 1), restore: restore.specs[i].layout };
  });
  expect(r.picked).toBeUndefined();
  expect(r.layout).toBe('photo-top-bleed');
  expect(r.pin.layout).toBe(true);
  expect(r.shape).toBe('photo-top-bleed');
  expect(r.variety).toBe('photo-top-bleed');
  expect(r.restore).toBe('photo-top-bleed');
});

test('AWB6 in the app at 390 px: on a photo slide the Layout tab shows the photo-top-bleed tile ("Photo above or below, photo to the top edge") and the photo-card tile the first time it opens (no "More like this" click)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/__carousel/status', (x) => x.fulfill({ json: { available: true } }));
  await page.route('**/api/carousel/status', (x) => x.fulfill({ json: { available: false, reason: 'no key' } }));
  await page.route('**/__reference/status', (x) => x.fulfill({ json: { available: false, reason: 'not used in this test' } }));
  await page.route('**/api/reference/status', (x) => x.fulfill({ json: { available: false, reason: 'not used in this test' } }));
  let describes = 0, calls = 0;
  await page.route('**/__picture/describe', (x) => { describes++; return x.fulfill({ json: { captions: [], calls: 1 } }); });
  const S = (layout: string, fields: Record<string, unknown>, picture?: number) => ({ layout, fields, accents: [], ...(picture ? { picture } : {}) });
  const writer = JSON.stringify({ title: 'Porto', slides: [
    S('statement', { headline: 'Two evenings in Porto' }),
    S('headline-body-image', { headline: 'Chase the last light', body: 'At sunset the narrow street frames the river and the hills across it.' }, 1),
    S('statement', { headline: 'Details beat landmarks.' }),
    S('statement-card', { headline: 'Save this for your next trip' }),
  ] });
  const write = (x: any) => { calls++; return x.fulfill({ json: { text: writer, ms: 5, usage: { input: 10, output: 5 } } }); };
  await page.route('**/__carousel/write', write);
  await page.route('**/api/carousel/write', write);
  await page.goto('/images/carousel');
  const jpg = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 1500; c.height = 1000; const g = c.getContext('2d')!;
    g.fillStyle = '#9cc3e0'; g.fillRect(0, 0, 1500, 550); g.fillStyle = '#5d7f95'; g.fillRect(0, 550, 1500, 450); g.fillStyle = '#c8362b'; g.fillRect(560, 480, 380, 240);
    for (let i = 0; i < 40; i++) { g.fillStyle = i % 2 ? '#ffe9a8' : '#2a2a2a'; g.fillRect(564 + (i % 8) * 47, 484 + Math.floor(i / 8) * 48, 22, 22); }
    const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.9));
    const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of buf) s += String.fromCharCode(x); return btoa(s);
  });
  await page.getByLabel('Choose images for the slides').setInputFiles([{ name: 'porto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') }]);
  await expect(page.getByTestId('image-0')).toBeVisible({ timeout: 30_000 });
  await page.getByLabel('Your text or topic').fill('Two evenings in Porto. Chase the last light. At sunset the narrow street frames the river and the hills across it. Details beat landmarks. Save this for your next trip.');
  await toStep(page, 3);
  await page.getByRole('list', { name: 'Styles' }).getByRole('button', { name: /Warm editorial collage/ }).first().click();
  await page.getByRole('button', { name: 'Make carousel', exact: true }).click();
  await deckDrawn(page, 4);
  const i = await page.evaluate(() => (JSON.parse(localStorage.getItem('creator.carousel.project.v1') ?? '{}') as any).project.doc.designed.library.plan.specs.findIndex((s: any) => String(s.fields.image ?? '').startsWith('picture:')));
  expect(i).toBeGreaterThanOrEqual(0);
  await openTab(page, 'Layout', i + 1);
  const g = page.getByTestId(`gallery-${i}`);
  await g.scrollIntoViewIfNeeded();
  // the two tiles are there at once, before any "More like this"
  const bleed = g.getByTestId('gal-item-photo-top-bleed');
  const card = g.getByTestId('gal-item-photo-card');
  await expect(bleed).toBeVisible();
  await expect(card).toBeVisible();
  await expect(g.locator('[aria-expanded="true"]')).toHaveCount(0);
  await expect(g).not.toHaveAttribute('data-ready-ms', '', { timeout: 60_000 });
  expect(calls).toBe(1);
});
