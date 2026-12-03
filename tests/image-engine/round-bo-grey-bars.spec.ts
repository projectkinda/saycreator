// Round BO: flat dark-GREY side bars (a viewer or a messaging app padded a photo to another shape with grey) are cropped off when the picture is added, the way black letterbox bars are
// (Round N), under stricter rules so a real dark photo is never taken for one. Every picture here is made in memory in the page (none is read from disk). ZERO model calls.
import { expect, test, type Page } from '@playwright/test';

test.setTimeout(4 * 60_000);

type Kind =
  | { k: 'grey'; lum: number; share: number }
  | { k: 'black'; share: number }
  | { k: 'plain' }
  | { k: 'night' }
  | { k: 'lamp' }
  | { k: 'studio' }
  | { k: 'one-sided' }
  | { k: 'crossed' };

/** A photo-like JPEG (1200 x 800) made in the page. Every photo part has sensor-like noise (standard deviation 4 or more); the bars and walls named flat are flat. */
async function makeJpeg(page: Page, kind: Kind): Promise<string> {
  return page.evaluate((kind) => {
    const W = 1200, H = 800;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d')!;
    const img = g.createImageData(W, H);
    let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    // gaussian noise (sum of uniforms): standard deviation `sd`
    const noise = (sd: number) => (rnd() + rnd() + rnd() + rnd() - 2) * sd * Math.sqrt(3);
    const set = (i: number, r: number, gg: number, b: number) => { img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const fx = x / W, fy = y / H;
      // a colourful photo-like middle with strong grain
      const photo = () => { const v = 70 + 120 * fy + 40 * Math.sin(fx * 9) + noise(18); set(i, v * 1.1, v * 0.9, v * 0.7); };
      switch (kind.k) {
        case 'grey': { const bar = Math.round(W * kind.share); if (x < bar || x >= W - bar) set(i, kind.lum, kind.lum, kind.lum); else photo(); break; }
        case 'black': { const bar = Math.round(W * kind.share); if (x < bar || x >= W - bar) set(i, 0, 0, 0); else photo(); break; }
        case 'plain': photo(); break;
        // a night sky: dark blue at the top to a lighter horizon (a gradient), grain everywhere
        case 'night': { const v = 6 + 40 * fy + noise(5); set(i, v * 0.7, v * 0.85, v * 1.3); break; }
        // a dark wall (luma about 30, grain) with a bright lamp glowing on it
        case 'lamp': { const d = Math.hypot(x - 0.7 * W, y - 0.3 * H); const glow = Math.max(0, 230 - d * 1.2); const v = 30 + glow + noise(5); set(i, v, v * 0.95, v * 0.8); break; }
        // a black studio backdrop (luma about 10, grain) with a lit subject in the middle
        case 'studio': { const inS = ((x - 0.5 * W) / (0.18 * W)) ** 2 + ((y - 0.55 * H) / (0.4 * H)) ** 2 < 1; const v = inS ? 150 + 60 * (1 - fy) + noise(15) : 10 + noise(4); set(i, v * 1.05, v, v * 0.9); break; }
        // a dark photo: the left 15% is a flat dark wall (luma 30), the right side is bright
        case 'one-sided': { if (x < 0.15 * W) set(i, 30, 30, 30); else { const v = 40 + 190 * fx + noise(6); set(i, v, v, v * 0.9); } break; }
        // flat grey walls (luma 32, 12%) on both sides, but a bright object crosses the left one
        case 'crossed': { const wall = x < 0.12 * W || x >= W - 0.12 * W; const obj = x < 0.25 * W && y > 0.35 * H && y < 0.55 * H; if (obj) { const v = 215 + noise(6); set(i, v, v * 0.9, v * 0.6); } else if (wall) set(i, 32, 32, 32); else photo(); break; }
      }
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL('image/jpeg', 0.92).split(',')[1];
  }, kind);
}

/** Through the real intake (addPicture -> prepare -> the stored picture) and the real drawing copy (syncPictureCrops -> pictureDataUrl), as a photo. */
const intake = (page: Page, b64: string, name: string, barLum: number | null) => page.evaluate(async ({ b64, name, barLum }) => {
  const PL: any = await import('/src/carousel/photoLibrary.ts');
  const LB: any = await import('/src/carousel/letterbox.ts');
  const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const { meta } = await PL.addPicture(new File([u], name, { type: 'image/jpeg' }), 'photo');
  meta.content = 'photo';
  PL.syncPictureCrops([meta]);
  const drawn = LB.drawnSize(meta);
  const url: string | null = await PL.pictureDataUrl(meta.id);
  let copy: { w: number; h: number } | null = null, barCols = 0;
  if (url) {
    const im = new Image(); im.src = url; await im.decode();
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    copy = { w: c.width, h: c.height };
    // columns of the drawing copy (outer 5% on each side) that still look like the bar: flat and at the bar's brightness
    if (barLum !== null) {
      const band = Math.ceil(c.width * 0.05);
      for (const x of [...Array(band).keys(), ...Array.from({ length: band }, (_, k) => c.width - 1 - k)]) {
        let s = 0, s2 = 0;
        for (let y = 0; y < c.height; y++) { const i = (y * c.width + x) * 4; const v = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; s += v; s2 += v * v; }
        const m = s / c.height, sd = Math.sqrt(Math.max(0, s2 / c.height - m * m));
        if (sd < 3 && Math.abs(m - barLum) < 4) barCols++;
      }
    }
  }
  await PL.removePicture(meta.id);
  return { crop: meta.crop ?? null, size: [meta.width, meta.height], drawn: [drawn.width, drawn.height], copy, barCols };
}, { b64, name, barLum });

test('BO1: flat grey side bars (luma 20, 32, 40; 8%, 12%, 25% a side) are cropped off: the drawn size is the content, no bar column is left', async ({ page }) => {
  await page.goto('/tests/image-engine/harness/index.html');
  for (const lum of [20, 32, 40]) for (const share of [0.08, 0.12, 0.25]) {
    const name = `grey-${lum}-${Math.round(share * 100)}.jpg`;
    const r = await intake(page, await makeJpeg(page, { k: 'grey', lum, share }), name, lum);
    const bar = Math.round(1200 * share), content = 1200 - 2 * bar;
    console.log(name, JSON.stringify(r));
    expect(r.crop, name + ': bars found').not.toBeNull();
    expect(r.crop.tone, name).toBe('grey');
    expect(r.size, name + ': the picture keeps its own size; the crop is stored beside it').toEqual([1200, 800]);
    expect(Math.abs(r.crop.x - bar), name + ': left edge of the content').toBeLessThanOrEqual(6);
    expect(Math.abs(r.crop.x + r.crop.w - (1200 - bar)), name + ': right edge of the content').toBeLessThanOrEqual(6);
    expect([r.crop.y, r.crop.h], name + ': no rows cut').toEqual([0, 800]);
    expect(r.drawn, name + ': the picture reference carries the content size').toEqual([r.crop.w, r.crop.h]);
    expect(Math.abs(r.drawn[0] - content) / content, name).toBeLessThan(0.012);
    expect(Math.abs(r.copy!.w / r.copy!.h - r.crop.w / r.crop.h), name + ': the drawing copy has the cropped shape').toBeLessThan(0.01);
    expect(r.barCols, name + ': no bar column left in the drawing copy').toBe(0);
  }
});

test('BO2: real dark photos are never taken for grey bars (night sky, a lamp on a dark wall, a studio backdrop, one-sided wall, walls crossed by an object)', async ({ page }) => {
  await page.goto('/tests/image-engine/harness/index.html');
  const cases: Kind[] = [{ k: 'night' }, { k: 'lamp' }, { k: 'studio' }, { k: 'one-sided' }, { k: 'crossed' }];
  for (const kind of cases) {
    const r = await intake(page, await makeJpeg(page, kind), kind.k + '.jpg', null);
    console.log(kind.k, JSON.stringify(r));
    expect(r.crop, kind.k + ': not cropped').toBeNull();
    expect(r.drawn, kind.k + ': drawn at its full size').toEqual([1200, 800]);
  }
});

test('BO3: black side bars are cropped as before (no grey tone), and a photo without bars is not', async ({ page }) => {
  await page.goto('/tests/image-engine/harness/index.html');
  const black = await intake(page, await makeJpeg(page, { k: 'black', share: 0.1 }), 'black.jpg', 0);
  const plain = await intake(page, await makeJpeg(page, { k: 'plain' }), 'plain.jpg', null);
  console.log('black', JSON.stringify(black), 'plain', JSON.stringify(plain));
  expect(black.crop).not.toBeNull();
  expect(black.crop.tone, 'black bars carry no tone').toBeUndefined();
  expect(Math.abs(black.crop.x - 120)).toBeLessThanOrEqual(6);
  expect(black.barCols).toBe(0);
  expect(plain.crop).toBeNull();
});
