// Round AY: a plate behind text (the Round V plate behind the page chrome: the handle, the page counter, "swipe", the brand; the Round T plate behind a side label) is centred on the text's
// INK, the glyphs as drawn, with equal air above and below and on both ends (it was the builder's estimated line box: the text sat 2.5 to 6 px high and up to 42 px to one side). Measured from
// the drawn pixels: the slide drawn with and without the text, the difference is its ink. All 15 styles, a short and a long handle, a uniform photo in four greys so the chrome needs its plate.
// ZERO model calls; pictures made in the page.
import { expect, test } from '@playwright/test';

test.setTimeout(10 * 60_000);

const STYLES = ['dark-quiet', 'editorial-collage', 'film-paper', 'glass-gradient', 'hot-flat', 'mono-poster', 'object-neon', 'style-1', 'style-2', 'style-3', 'style-4', 'style-5', 'style-6', 'style-7', 'style-8'];

test('AY1 every plate behind chrome or a side label is centred on its text\'s ink within 2 px, both ways, with equal air above and below (15 styles, both looks, a short and a long handle)', async ({ page }) => {
  await page.goto('/tests/image-engine/harness/index.html');
  const r: any = await page.evaluate(async (STYLES) => {
    const DL: any = await import('/src/carousel/designLibrary.ts'); const PR: any = await import('/src/carousel/presets.ts'); const FA: any = await import('/src/reference/faithful.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const grey = (c: string) => { const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 2400; const g = cv.getContext('2d')!; g.fillStyle = c; g.fillRect(0, 0, 1600, 2400); return cv.toDataURL('image/png'); };
    const PICS: Record<string, string> = { g1: grey('#7a7a7a'), g2: grey('#a0a0a0'), g3: grey('#5a5a5a'), g4: grey('#c8c8c8') };
    // (the design code loads the photo library, which sets its own resolver: the greys are set after it)
    const use = () => FA.setPictureResolver(async (ref: string) => PICS[ref.slice(8).split('#')[0]] ?? null);
    const png = async (s: string) => { use(); const bm = await createImageBitmap(await FA.svgToPng(s, 1080)); const c = new OffscreenCanvas(bm.width, bm.height); const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bm, 0, 0); return g; };
    const plates = async (svg: string) => {
      const out: any[] = [];
      for (const m of svg.matchAll(/<rect data-role="(chrome-plate|side-label-plate)" x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"[^>]*\/>(<text[\s\S]*?<\/text>)/g)) {
        const [all, role, x, y, w, h, text] = m;
        const box = { x: +x, y: +y, w: +w, h: +h };
        const a = await png(svg), b = await png(svg.replace(all, all.replace(text, '')));
        const X0 = Math.max(0, Math.floor(box.x - 20)), Y0 = Math.max(0, Math.floor(box.y - 20)), W = Math.min(1080 - X0, Math.ceil(box.w + 40)), H = Math.min(1350 - Y0, Math.ceil(box.h + 40));
        const da = a.getImageData(X0, Y0, W, H).data, db = b.getImageData(X0, Y0, W, H).data;
        let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 4; if (Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2]) > 60) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); } }
        const label = (text.match(/>([^<>]+)</g) ?? []).map((t) => t.slice(1, -1)).join('').trim();
        if (x1 < 0) { out.push({ role, label, ink: false }); continue; }
        const ink = { x: X0 + x0, y: Y0 + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
        out.push({ role, label, ink: true, dx: ink.x + ink.w / 2 - (box.x + box.w / 2), dy: ink.y + ink.h / 2 - (box.y + box.h / 2), top: ink.y - box.y, bottom: box.y + box.h - (ink.y + ink.h), left: ink.x - box.x, right: box.x + box.w - (ink.x + ink.w) });
      }
      return out;
    };
    const rows: any[] = [];
    for (const s of STYLES) {
      const { style } = DL.styleFromPack(PR.presetPackFor(s, false, null));
      for (const handle of ['@ab', '@saycreator.photography.daily']) for (const id of ['g1', 'g2', 'g3', 'g4']) for (const [layout, v] of [['photo-card', 0], ['photo-card', 1], ['title-over-photo', 0]] as const) {
        const image = `picture:${id}#w=1600&h=2400&fx=0.5&fy=0.5&z=1&k=p`;
        const fields = layout === 'photo-card' ? { headline: 'Leave room around your subject', body: 'A small figure on a long path feels bigger.', image } : { headline: 'Leave room around your subject', image };
        use();
        const d = await DL.drawOne({ layout, fields, accents: [] }, v, style, { handle, index: 1, total: 9, cut: 'plain', invert: false, density: 'normal', ground: 0 });
        if (!d.built) continue;
        const st = await DL.settlePhotoContrast([d], [layout]);
        for (const p of await plates(st.drawn[0].built.svg)) rows.push({ style: s, handle, photo: id, layout, v, ...p });
      }
    }
    return rows;
  }, STYLES);
  // every style draws plates here (the greys make the chrome need one), and every plate shows its text
  for (const s of STYLES) expect(r.filter((x: any) => x.style === s).length, `${s}: plates drawn`).toBeGreaterThan(0);
  expect(r.some((x: any) => x.role === 'side-label-plate'), 'a side label plate (style-1)').toBe(true);
  expect(r.some((x: any) => /^\d+ \/ \d+$|^\d{2}$/.test(x.label)), 'a page counter plate').toBe(true);
  expect(r.some((x: any) => x.label === '@ab') && r.some((x: any) => x.label.startsWith('@saycreator.photo')), 'a short and a long handle on a plate').toBe(true);
  for (const x of r) {
    const tag = `${x.style} ${x.layout} look ${x.v + 1} ${x.photo} ${x.role} "${x.label}"`;
    expect(x.ink, `${tag}: the text shows`).toBe(true);
    expect(Math.abs(x.dy), `${tag}: vertical (top ${x.top}, bottom ${x.bottom})`).toBeLessThanOrEqual(2);
    expect(Math.abs(x.dx), `${tag}: horizontal (left ${x.left}, right ${x.right})`).toBeLessThanOrEqual(2);
    expect(Math.abs(x.top - x.bottom), `${tag}: equal air above and below`).toBeLessThanOrEqual(3);
  }
});
