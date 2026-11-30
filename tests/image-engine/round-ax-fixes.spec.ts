// Round AX part 1 (A, D, B) on style-5, the inset-card style:
//  A: every picture of a slide drawn on the inset card is clipped to the card (28 px inset, radius 40): none runs past it or squares its corners; photo-top-bleed goes to the card's edge
//     on a card ground and to the slide's edge on a white ground.
//  D: the accent is the italic face on every ground (no marker bar where the accent colour equals the text colour), and reads at 4.5:1; a style without the italic keeps the bar.
//  B: a list number in its own field ("num") moves with the words, in front of the headline; a slide of an over-full family that cannot move says why.
// ZERO model calls; pictures made in the page.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(6 * 60_000);

const HELP = `window.__AX = (() => {
  const scene = (w, h, o = {}) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.fillStyle = '#3b6fb6'; g.fillRect(0, 0, w, h);
    const sw = w * (o.sw ?? 0.3), sh = h * (o.sh ?? 0.22), sx = w * 0.5 - sw / 2, sy = h * (o.sy ?? 0.6) - sh / 2;
    g.fillStyle = '#c8362b'; g.fillRect(sx, sy, sw, sh);
    let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 3000; i++) { g.fillStyle = 'hsla(' + Math.floor(rnd() * 360) + ', 40%, ' + (30 + rnd() * 40) + '%, 0.3)'; const z = 3 + rnd() * 12; g.fillRect(sx + rnd() * sw, sy + rnd() * sh, z, z); }
    return c.toDataURL('image/jpeg', 0.9);
  };
  const PICS = {};
  const use = async () => { const FA = await import('/src/reference/faithful.ts'); FA.setPictureResolver(async (ref) => PICS[ref.slice(8).split('#')[0]] ?? null); };
  const style = async (id) => { const DL = await import('/src/carousel/designLibrary.ts'); const PR = await import('/src/carousel/presets.ts'); const fonts = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts(); return DL.styleFromPack(PR.presetPackFor(id, false, null)).style; };
  // (the design code loads the photo library, which sets its own picture resolver: the stand-ins are set after it)
  const draw = async (styleId, spec, v, ground) => {
    const DL = await import('/src/carousel/designLibrary.ts');
    const sty = await style(styleId);
    await use();
    const d = await DL.drawOne(spec, v, sty, { handle: '@saycreator', index: 2, total: 9, cut: 'plain', invert: false, density: 'normal', ground });
    if (!d.built) return { problems: d.problems };
    const st = await DL.settlePhotoContrast([d], [spec.layout]);
    return { built: st.drawn[0].built };
  };
  // the colour of a pixel of the slide as drawn (rgb)
  const pixels = async (svg, pts) => {
    await use();
    const FA = await import('/src/reference/faithful.ts');
    const bm = await createImageBitmap(await FA.svgToPng(svg, 1080));
    const c = new OffscreenCanvas(bm.width, bm.height); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0);
    return pts.map(([x, y]) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3)));
  };
  return { scene, PICS, use, style, draw, pixels };
})();`;
const setup = async (page: Page) => {
  await page.goto('/tests/image-engine/harness/index.html');
  await page.evaluate(HELP);
  await page.evaluate(() => { const A = (window as any).__AX; A.PICS.land = A.scene(2400, 1600); A.PICS.port = A.scene(1600, 2400); A.PICS.tall = A.scene(1600, 2400, { sh: 1, sw: 1, sy: 0.5 }); });
};
const ref = (id: string, w: number, h: number) => `picture:${id}#w=${w}&h=${h}&fx=0.5&fy=0.5&z=1&k=p`;
const PHOTO_LAYOUTS = ['headline-body-image', 'split-half', 'photo-cover', 'cover-art', 'art-side-text', 'photo-full-caption', 'title-over-photo', 'list-under-band', 'photo-card', 'photo-top-bleed'];

// Round AX 1b: style-5 has no inset card any more (its green ground fills the slide): AX-A1 and AX-A2 check that nothing is clipped and no white page shows; AX-A3 checks the card clip itself on
// style-5 given its old card (28 px inset, radius 40) in the test, the only way a style draws one now.
test('AX-A1 style-5 on its green ground: no inset card and no card clip; every photo layout (both looks, a landscape and a portrait photo) draws its pictures as on every other style; no white page shows at the slide\'s edges', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async (LAYOUTS) => {
    const A = (window as any).__AX; const L: any = await import('/src/carousel/layouts/index.ts'); const IM: any = await import('/src/carousel/layouts/images.ts');
    const out: any[] = [];
    for (const id of LAYOUTS) for (const [pk, w, h] of [['land', 2400, 1600], ['port', 1600, 2400]] as const) for (const v of [0, 1] as const) {
      const f: any = { ...L.layoutDef(id).samples.normal };
      for (const s of IM.imageSlotsOf(id, v)) f[s.field] = `picture:${pk}#w=${w}&h=${h}&fx=0.5&fy=0.5&z=1&k=p`;
      const d = await A.draw('style-5', { layout: id, fields: f, accents: [] }, v, 0);
      if (!d.built) { out.push({ tag: `${id} ${pk} v${v}`, problems: d.problems }); continue; }
      const svg: string = d.built.svg;
      const images = (svg.match(/<image /g) ?? []).length;
      const groups = [...svg.matchAll(/<g clip-path="url\(#ic\d+\)">([\s\S]*?)<\/g>/g)].map((m) => m[1]);
      const inside = groups.reduce((n, g) => n + (g.match(/<image /g) ?? []).length, 0);
      const clip = /<clipPath id="ic\d+"><rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" rx="(\d+)"\/><\/clipPath>/.exec(svg);
      out.push({ tag: `${id} ${pk} v${v}`, images, inside, clip: clip ? clip.slice(1).map(Number) : null, card: d.built.insetCard ?? null });
    }
    // and on the slide as drawn: the slide's edges (where the white page of the old card showed) are the photo or the green ground
    const sp = (layout: string, v: 0 | 1, pk: string, w: number, h: number) => ({ layout, fields: { ...L.layoutDef(layout).samples.normal, image: `picture:${pk}#w=${w}&h=${h}&fx=0.5&fy=0.5&z=1&k=p` }, accents: [] });
    const px: any = {};
    for (const [tag, spec, v] of [['split-half left', sp('split-half', 1, 'port', 1600, 2400), 1], ['split-half right', sp('split-half', 0, 'port', 1600, 2400), 0], ['band at the top', sp('headline-body-image', 1, 'land', 2400, 1600), 1], ['whole slide', sp('title-over-photo', 0, 'port', 1600, 2400), 0]] as const) {
      const d = await A.draw('style-5', spec, v, 0);
      px[tag] = await A.pixels(d.built.svg, [[10, 600], [1070, 600], [540, 10], [540, 1340], [6, 6]]);
    }
    return { out, px };
  }, PHOTO_LAYOUTS);
  for (const x of r.out) {
    expect(x.problems, x.tag).toBeUndefined();
    expect(x.images, `${x.tag}: a picture`).toBeGreaterThan(0);
    expect(x.inside, `${x.tag}: no picture inside a card clip`).toBe(0);
    expect(x.clip, x.tag).toBeNull();
    expect(x.card, x.tag).toBeNull();
  }
  // no white page shows at the slide's edges: the photo or the green ground
  for (const [tag, pts] of Object.entries(r.px) as [string, number[][]][]) for (const p of pts) expect(p, `${tag}: no white page at the edge`).not.toEqual([255, 255, 255]);
});

test('AX-A2 photo-top-bleed on style-5: on the green ground and on a white ground the photo runs to the slide\'s top and side edges (no inset card)', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async () => {
    const A = (window as any).__AX;
    const spec = { layout: 'photo-top-bleed', fields: { headline: 'Chase the last light in Porto', body: 'At sunset the narrow street frames the river and the hills across it.', image: 'picture:land#w=2400&h=1600&fx=0.5&fy=0.5&z=1&k=p' }, accents: [] };
    const card = await A.draw('style-5', spec, 0, 0);
    const white = await A.draw('style-5', spec, 0, 1);
    return {
      card: { ground: card.built.fieldBg, inset: card.built.insetCard ?? null, px: await A.pixels(card.built.svg, [[540, 10], [10, 400], [1070, 400], [540, 40], [40, 400], [1040, 400]]) },
      white: { ground: white.built.fieldBg, inset: white.built.insetCard ?? null, px: await A.pixels(white.built.svg, [[540, 3], [3, 400], [1076, 400]]) },
    };
  });
  const photo = (p: number[]) => !(p[0] > 240 && p[1] > 240 && p[2] > 240) && !(Math.abs(p[0] - 0x19) < 12 && Math.abs(p[1] - 0x70) < 12 && Math.abs(p[2] - 0x54) < 12);
  expect(r.card.ground).toBe('#197054');
  expect(r.card.inset).toBeNull();
  // the green ground draws no card: the photo runs to the slide's top and side edges
  for (const p of r.card.px) expect(photo(p), `photo at ${p}`).toBe(true);
  // a white ground draws no card: the photo runs to the slide's edges
  expect(r.white.ground).toBe('#FFFFFF');
  expect(r.white.inset).toBeNull();
  for (const p of r.white.px) expect(photo(p), `photo at ${p}`).toBe(true);
});

test('AX-A3 the card clip itself: style-5 given its old inset card in the test (28 px inset, radius 40) clips every picture to the card, and the page outside stays white', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async () => {
    const A = (window as any).__AX; const L: any = await import('/src/carousel/layouts/index.ts');
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const st0 = await A.style('style-5');
    const st = { ...st0, deco: { ...st0.deco, insetCard: { page: '#FFFFFF', margin: 28, radius: 40 } } };
    await A.use();
    const out: any = {};
    for (const [tag, layout, pk, w, h, v] of [['split-half left', 'split-half', 'port', 1600, 2400, 1], ['split-half right', 'split-half', 'port', 1600, 2400, 0], ['band at the top', 'headline-body-image', 'land', 2400, 1600, 1], ['whole slide', 'title-over-photo', 'port', 1600, 2400, 0], ['photo to the top edge', 'photo-top-bleed', 'land', 2400, 1600, 0]] as const) {
      const spec = { layout, fields: { ...L.layoutDef(layout).samples.normal, image: `picture:${pk}#w=${w}&h=${h}&fx=0.5&fy=0.5&z=1&k=p` }, accents: [] };
      const d = await DL.drawOne(spec, v, st, { handle: '@saycreator', index: 2, total: 9, cut: 'plain', invert: false, density: 'normal', ground: 0 });
      const svg: string = d.built.svg;
      const images = (svg.match(/<image /g) ?? []).length;
      const inside = [...svg.matchAll(/<g clip-path="url\(#ic\d+\)">([\s\S]*?)<\/g>/g)].reduce((n, m) => n + (m[1].match(/<image /g) ?? []).length, 0);
      const clip = /<clipPath id="ic\d+"><rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" rx="(\d+)"\/><\/clipPath>/.exec(svg);
      out[tag] = { images, inside, clip: clip ? clip.slice(1).map(Number) : null, card: d.built.insetCard ?? null, px: await A.pixels(svg, [[10, 600], [1070, 600], [540, 10], [540, 1340], [6, 6]]) };
    }
    return out;
  });
  for (const [tag, x] of Object.entries(r) as [string, any][]) {
    expect(x.images, tag).toBeGreaterThan(0);
    expect(x.inside, `${tag}: every picture inside the card's clip`).toBe(x.images);
    expect(x.clip, tag).toEqual([28, 28, 1024, 1294, 40]);
    expect(x.card, tag).toEqual({ x: 28, y: 28, w: 1024, h: 1294, rx: 40 });
    for (const p of x.px) expect(p, `${tag}: the page outside the card`).toEqual([255, 255, 255]);
  }
});

test('AX-D1 style-5\'s accent is the italic face on its green and its white grounds (no marker bar), at 4.5:1 or better; style-3, whose accent device is not the italic, keeps the bar where its accent equals its text colour', async ({ page }) => {
  await setup(page);
  const r: any = await page.evaluate(async () => {
    const A = (window as any).__AX; const DR: any = await import('/src/carousel/layouts/draw.ts');
    const read = (b: any) => {
      const svg: string = b.svg;
      const title = /<text data-role="title"[^>]*>[\s\S]*?<\/text>/.exec(svg)?.[0] ?? '';
      const run = /<tspan font-family="EB Garamond Italic"[^>]*fill="(#[0-9A-Fa-f]{6})"[^>]*>([^<]*)<\/tspan>/.exec(title);
      return { bar: /<rect [^>]*\/><text data-role="title"/.test(svg), italic: run ? run[2] : null, ratio: run ? DR.contrast(run[1], b.fieldBg) : null, ground: b.fieldBg };
    };
    const out: any = {};
    for (const [tag, layout, fields, ground] of [
      ['statement green', 'statement', { headline: 'Say yes to the strange ride' }, 0],
      ['statement white', 'statement', { headline: 'Say yes to the strange ride' }, 1],
      ['cta green', 'cta-button', { headline: 'Try it on your next post.', button: 'Comment slides', sub: "I'll send you the link." }, 0],
    ] as const) {
      const d = await A.draw('style-5', { layout, fields, accents: [tag.startsWith('cta') ? 'next post' : 'strange ride'] }, 0, ground);
      out[tag] = read(d.built);
    }
    const s3 = await A.draw('style-3', { layout: 'statement', fields: { headline: 'Say yes to the strange ride' }, accents: ['strange ride'] }, 0, 3);
    out.style3 = { bar: /<rect [^>]*\/><text data-role="title"/.test(s3.built.svg), ground: s3.built.fieldBg };
    return out;
  });
  for (const tag of ['statement green', 'statement white', 'cta green']) {
    expect(r[tag].bar, `${tag}: no marker bar`).toBe(false);
    expect(r[tag].italic, `${tag}: the accent in the italic face`).toBeTruthy();
    expect(r[tag].ratio, `${tag}: it reads`).toBeGreaterThanOrEqual(4.5);
  }
  expect(r['statement green'].ground).toBe('#197054');
  expect(r['statement white'].ground).toBe('#FFFFFF');
  // a style whose accent is not the italic: the bar where the accent colour is the text colour (style-3's black ground)
  expect(r.style3.ground).toBe('#0A0A0A');
  expect(r.style3.bar).toBe(true);
});

/** Three side-split photo slides between text slides: slide 2 headline-body-image with its list number in "num" (its photo placed by its name, so the placement keeps it there), slides 4 and 6 split-half (the person's own layout and picture when `pinned`). */
const deck = (photo2: string, pinned: boolean) => [
  { layout: 'statement', fields: { headline: '3 things Portugal taught me' }, accents: [] },
  { layout: 'headline-body-image', fields: { num: '1', headline: 'Look up in Sintra', body: 'The yellow palace walls are loud, but the best moment is the small orange cone.', image: ref(photo2, 1600, 2400) }, accents: [], pin: { variant: 1 }, named: photo2 },
  { layout: 'statement', fields: { headline: 'Details beat landmarks.' }, accents: [] },
  { layout: 'split-half', fields: { headline: '2. See the coast from the water', body: 'From a small boat the Algarve cliffs look twice as tall.', image: ref('p4', 1600, 2400) }, accents: [], ...(pinned ? { pin: { layout: true, picture: 'p4' } } : {}) },
  { layout: 'statement', fields: { headline: 'Go early.' }, accents: [] },
  { layout: 'split-half', fields: { headline: '3. Peek into the hidden cave', body: 'Looking down into the cave at the green water and three little boats.', image: ref('p6', 1600, 2400) }, accents: [], ...(pinned ? { pin: { layout: true, picture: 'p6' } } : {}) },
  { layout: 'statement-card', fields: { headline: 'Save this for your next trip' }, accents: [] },
];
const variety = (page: Page, specs: unknown[]) => page.evaluate(async (specs: any[]) => {
  const A = (window as any).__AX;
  A.PICS.p2 = A.PICS.port; A.PICS.p4 = A.PICS.port; A.PICS.p6 = A.PICS.port;
  const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts');
  const st = await A.style('style-5');
  await A.use();
  const ids = specs.flatMap((s: any) => (String(s.fields.image ?? '').startsWith('picture:') ? [String(s.fields.image).slice(8).split('#')[0]] : [])).map((id: string) => ({ id, width: 1600, height: 2400, content: 'photo' }));
  const v = await DL.applyPhotoVariety(specs, { pack: PR.presetPackFor('style-5', false, null), hasPhoto: true, images: ids, site: '' }, st, '@saycreator');
  return { layouts: v.specs.map((s: any) => s.layout), slide2: v.specs[1].fields, rows: v.rows };
}, specs as any[]);

test('AX-B1 a slide with its list number in its own field moves to photo-card with the number in front of its headline, every word kept, and the note says so; the picker offers it the same way', async ({ page }) => {
  await setup(page);
  // the only side split the rule may move is slide 2 (the person chose slides 4 and 6)
  const r: any = await variety(page, deck('p2', true));
  expect(r.layouts[1]).toBe('photo-card');
  expect(r.slide2.headline).toBe('1. Look up in Sintra');
  expect(r.slide2.num).toBeUndefined();
  expect(r.slide2.body).toBe('The yellow palace walls are loud, but the best moment is the small orange cone.');
  const row = r.rows.find((x: any) => x.slide === 2);
  expect(row.to.layout).toBe('photo-card');
  expect(row.why).toBe("3 of the deck's 3 photo slides had the side split (at most 2): now the photo under a text card, every word kept (its list number 1 is now in front of the headline)");
  // the layout options (the picker and the deck passes): the number in front, nothing left out, and the picker's badge
  const o: any = await page.evaluate(async () => {
    const LM: any = await import('/src/carousel/layoutMap.ts');
    const spec = { layout: 'headline-body-image', fields: { num: '1', headline: 'Look up in Sintra', body: 'The yellow palace walls are loud.', image: 'picture:p2#w=1600&h=2400&k=p' }, accents: [] };
    const look = { hasPhoto: true, images: [{ id: 'p2', width: 1600, height: 2400, content: 'photo' }] };
    const opt = LM.layoutOptions(spec, look).find((x: any) => x.layout === 'photo-card');
    const twin = LM.layoutOptions(spec, look).find((x: any) => x.layout === 'photo-top-bleed');
    return { card: { fields: opt.fields, dropped: opt.dropped, badge: LM.addedNumber(spec, opt) }, twin: twin.fields };
  });
  expect(o.card).toEqual({ fields: { headline: '1. Look up in Sintra', body: 'The yellow palace walls are loud.' }, dropped: [], badge: '1' });
  expect(o.twin).toEqual({ num: '1', headline: 'Look up in Sintra', body: 'The yellow palace walls are loud.' });
});

test('AX-B2 when no slide of an over-full family can move, the row names each slide\'s reason in plain words', async ({ page }) => {
  await setup(page);
  // slide 2's photo has its subject from the top to the bottom (a card covers it on both sides); a 2:3 photo is too tall for the band at the top; slides 4 and 6 are the person's
  const r: any = await variety(page, deck('tall', true));
  expect(r.layouts).toEqual(['statement', 'headline-body-image', 'statement', 'split-half', 'statement', 'split-half', 'statement-card']);
  const row = r.rows.find((x: any) => x.to === null && /photo slides had the side split/.test(x.why));
  expect(row.why).toBe("3 of the deck's 3 photo slides had the side split (at most 2); kept: none of them can move to another arrangement with every word kept and its photo shown well (slide 2: photo to the top edge: this photo is too tall (2:3 or taller): the band at the top would cut away more than 40% of it; photo with a text card: the card would cover the photo's subject at the top and at the bottom. slide 4: you chose this slide's picture or layout. slide 6: you chose this slide's picture or layout)");
});
