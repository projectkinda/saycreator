// Round BR: a headline never runs onto a photo the layout keeps clear, and a photo-contrast failure is never silent. Every picture here is made in memory in the page (a pale sky, a dark storm
// sky and a green street, all portrait); none is read from disk. ZERO model calls.
//  BR1/BR2: the 15 built-in styles and the 4 frozen uploaded styles, every layout and variant with a picture slot and a headline, headlines of 6, 8, 10 and 12 words with a two-word highlight:
//   - no word lies on a photo's visible area unless the layout planned that text there (read from the plan's own slots, independently of the drawing's marker), and the drawing's own
//     text-on-photo check agrees;
//   - every text role on a photo that stays under its contrast threshold after the deck's repair (settlePhotoContrast) is in the slide's failed checks ("photo-contrast");
//   - every word of the headline is on the slide.
//  BR3: a slide whose headline is put on the photo on purpose fails both checks, in the renderer's failed checks.
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test.setTimeout(20 * 60_000);

const BUILTIN = ['dark-quiet', 'editorial-collage', 'film-paper', 'glass-gradient', 'hot-flat', 'mono-poster', 'object-neon', 'style-1', 'style-2', 'style-3', 'style-4', 'style-5', 'style-6', 'style-7', 'style-8'];
const UPLOADS: Record<string, unknown> = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'tests', 'image-engine', 'certify', 'uploads.json'), 'utf8'));
const HEADS = [
  { n: 6, text: 'A power tower against the sky', accent: 'power tower' },
  { n: 8, text: 'Next morning a power tower crossed the clouds', accent: 'power tower' },
  { n: 10, text: 'Next morning, a power tower and a tangle of wires', accent: 'power tower' },
  { n: 12, text: 'I saw a big old tower and its wires cut up the sky', accent: 'old tower' },
];
const BODY = 'cut across the clouds, and I kept staring at it.';

interface Row { key: string; drawn: boolean; why?: string; onPhoto: string[]; markerSays: boolean | null; lowRoles: string[]; failed: string[]; missing: string[] }

/** Draws every case of the given styles in one page and returns one row per drawing. */
async function runStyles(page: Page, builtin: string[], uploads: { id: string; style: unknown }[]): Promise<Row[]> {
  await page.goto('/tests/image-engine/harness/index.html');
  return page.evaluate(async ({ builtin, uploads, HEADS, BODY }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const LY: any = await import('/src/carousel/layouts/index.ts');
    const IM: any = await import('/src/carousel/layouts/images.ts');
    const PL: any = await import('/src/carousel/photoLibrary.ts');
    const LB: any = await import('/src/carousel/letterbox.ts');
    const PK: any = await import('/src/reference/pack.ts');
    const TX: any = await import('/src/image-engine/draw/text.ts');
    const PC: any = await import('/src/carousel/photoContrast.ts');
    const R: any = await import('/src/carousel/render.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    // the three pictures, made here: grain everywhere so they read as photos
    let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const blobs = (g: any, n: number, W: number, col: string, rMin: number, rMax: number, yMax: number) => { for (let k = 0; k < n; k++) { const x = rnd() * W, y = rnd() * yMax, r = rMin + rnd() * (rMax - rMin); const cg = g.createRadialGradient(x, y, 0, x, y, r); cg.addColorStop(0, col); cg.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = cg; g.fillRect(x - r, y - r, 2 * r, 2 * r); } };
    const make = async (kind: string) => {
      const [W, H] = kind === 'street' ? [1225, 1600] : [960, 1280];
      const c = new OffscreenCanvas(W, H); const g: any = c.getContext('2d');
      const s = g.createLinearGradient(0, 0, 0, H);
      if (kind === 'pale') { s.addColorStop(0, '#9cc3e6'); s.addColorStop(1, '#eef4fa'); }
      else if (kind === 'storm') { s.addColorStop(0, '#161b24'); s.addColorStop(0.7, '#2c3442'); s.addColorStop(0.82, '#6b6a70'); s.addColorStop(1, '#1a1c20'); }
      else { s.addColorStop(0, '#2b4a22'); s.addColorStop(0.6, '#4d7a35'); s.addColorStop(1, '#3c4a3a'); }
      g.fillStyle = s; g.fillRect(0, 0, W, H);
      if (kind === 'pale') { blobs(g, 40, W, 'rgba(255,255,255,0.85)', 60, 200, 900); g.strokeStyle = '#22262b'; g.lineWidth = 9; g.beginPath(); g.moveTo(410, H); g.lineTo(560, 160); g.lineTo(710, H); g.stroke(); }
      else if (kind === 'storm') { blobs(g, 50, W, 'rgba(70,80,96,0.7)', 80, 240, 950); g.fillStyle = '#0c0d10'; for (let x = 0; x < W; x += 120) g.fillRect(x, H * 0.84 - 60 - rnd() * 90, 110, H); }
      else { blobs(g, 120, W, 'rgba(120,170,70,0.55)', 30, 120, 1100); g.fillStyle = '#6f716c'; g.beginPath(); g.moveTo(W * 0.42, H * 0.62); g.lineTo(W * 0.58, H * 0.62); g.lineTo(W * 0.95, H); g.lineTo(W * 0.05, H); g.closePath(); g.fill(); }
      const im = g.getImageData(0, 0, W, H); for (let i = 0; i < im.data.length; i += 4) { const n = (rnd() + rnd() + rnd() - 1.5) * 6; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n; } g.putImageData(im, 0, 0);
      return c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    };
    const pics: { kind: string; meta: any; ref: string }[] = [];
    for (const kind of ['pale', 'storm', 'street']) {
      const { meta } = await PL.addPicture(new File([await make(kind)], kind + '.jpg', { type: 'image/jpeg' }), 'photo');
      meta.content = 'photo';
      pics.push({ kind, meta, ref: '' });
    }
    PL.syncPictureCrops(pics.map((p) => p.meta));
    for (const p of pics) { const sz = LB.drawnSize(p.meta); p.ref = IM.makeRef({ id: p.meta.id, w: sz.width, h: sz.height, photo: true }); }
    const styles = [...builtin.map((id: string) => ({ id, style: DL.styleFromPack(PR.presetPackFor(id, false, null)).style })), ...uploads.map((u: any) => ({ id: u.id, style: DL.styleFromPack(PK.packFromStyle(u.style)).style }))];
    const HEAD = /^(headline|title|heading|quote|statement)$/, BODYF = /^(body|paragraph|caption|line|sub|subhead|text)$/;
    const layouts = LY.LAYOUT_IDS.filter((id: string) => [0, 1].some((v) => IM.imageSlotsOf(id, v).length) && LY.layoutDef(id)?.fields.some((fd: any) => HEAD.test(fd.name)));
    const inter = (a: any, b: any) => { const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h); return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null; };
    const rows: any[] = [];
    for (const st of styles) for (const layout of layouts) {
      const def = LY.layoutDef(layout);
      for (const v of [0, 1]) {
        if (!IM.imageSlotsOf(layout, v).length) continue;
        for (const p of pics) for (const hd of HEADS) {
          const key = `${st.id}|${layout}|v${v}|${p.kind}|${hd.n}`;
          const f: any = {};
          let skip = '';
          for (const fd of def.fields) {
            if (fd.image || /^image/.test(fd.name)) continue;
            const s = def.samples.normal[fd.name];
            if (HEAD.test(fd.name)) { if (fd.max && hd.text.length > fd.max) skip = `the headline is over the layout's ${fd.max} characters`; f[fd.name] = hd.text; }
            else if (BODYF.test(fd.name) && (!fd.max || BODY.length <= fd.max) && s !== undefined && !Array.isArray(s)) f[fd.name] = BODY;
            else if (fd.required || s !== undefined) f[fd.name] = s;
          }
          for (const s of IM.imageSlotsOf(layout, v)) f[s.field] = p.ref;
          if (skip) { rows.push({ key, drawn: false, why: skip }); continue; }
          const d = await DL.drawOne({ layout, fields: f, accents: [hd.accent], pin: { look: true } }, v, st.style, { handle: '@saycreator', index: 2, total: 8, cut: 'plain', invert: false, density: 'normal' });
          if (!d?.built) { rows.push({ key, drawn: false, why: (d?.problems ?? []).join('; ').slice(0, 160) }); continue; }
          const settled = await DL.settlePhotoContrast([d], [layout]);
          const b = (settled.drawn[0] ?? d).built;
          // the photo as seen: each slot (its bleed when it bleeds) clipped to the picture as drawn
          const vis = (b.images ?? []).map((s: any, i: number) => { const base = b.plan?.images?.[i]?.bleed ? { ...s, ...b.plan.images[i].bleed } : s; const dp = (b.drawnPictures ?? [])[i]; return dp ? inter(base, dp) : { x: s.x, y: s.y, w: s.w, h: s.h }; }).filter(Boolean);
          const onPhoto: string[] = [];
          for (const l of b.layers) {
            if (l.kind !== 'text' || l.visible === false || l.role === 'decor' || !l.text?.trim() || !l.name || l.name === 'recurring') continue;
            // the layout planned this text on the photo (its own planned slot crosses it): words there are by design
            const planned = (b.plan?.slots ?? []).filter((s: any) => s.role === l.name).some((s: any) => vis.some((r: any) => { const i = inter(s, r); return i && i.w > 4 && i.h > 4; }));
            if (planned) continue;
            const blk = TX.layoutText(l);
            for (const line of blk.lines) for (const w of line.words) {
              const box = { x: l.x + w.x, y: l.y + line.y + blk.lineStep * 0.12, w: w.width, h: blk.lineStep * 0.8 };
              if (vis.some((r: any) => { const i = inter(box, r); return i && i.w >= 8 && i.h >= box.h * 0.5; })) onPhoto.push(`${l.name}:${w.text}`);
            }
          }
          const rn = await R.renderer.render({ id: 'br' + key, type: 'content', notes: [], plan: { canvas: { width: 1080, height: 1350 }, k: 'br' + key }, faithful: { svg: b.svg, layers: b.layers, canvas: { w: 1080, h: 1350 }, bg: b.bg } }, 0);
          const marker = PC.textOnPhoto(b.layers, b.svg);
          const lowRoles = (settled.rows[0]?.roles ?? []).filter((r: any) => !r.pass && r.checked !== false).map((r: any) => `${r.role} ${r.ratio}:1`);
          const shown = b.layers.filter((l: any) => l.kind === 'text' && l.visible !== false).map((l: any) => l.text ?? '').join(' ').toLowerCase();
          const missing = hd.text.toLowerCase().replace(/[.,]/g, '').split(' ').filter((w: string) => !shown.includes(w));
          rows.push({ key, drawn: true, onPhoto, markerSays: marker.checked ? marker.hits.length > 0 : null, lowRoles, failed: rn.lint.filter((l: any) => !l.pass).map((l: any) => l.id), missing });
        }
      }
    }
    for (const p of pics) await PL.removePicture(p.meta.id).catch(() => {});
    return rows;
  }, { builtin, uploads, HEADS, BODY });
}

/** Runs the styles on four pages at once (the drawing is the slow part) and checks every row. */
async function checkStyles(page: Page, builtin: string[], uploadIds: string[]) {
  const all = [...builtin.map((id) => ({ id, b: true })), ...uploadIds.map((id) => ({ id, b: false }))];
  const groups: (typeof all)[] = [[], [], [], []];
  all.forEach((s, i) => groups[i % 4].push(s));
  const pages = [page, ...(await Promise.all([1, 2, 3].map(() => page.context().newPage())))];
  const parts = await Promise.all(groups.filter((g) => g.length).map((g, i) => runStyles(pages[i], g.filter((s) => s.b).map((s) => s.id), g.filter((s) => !s.b).map((s) => ({ id: s.id, style: UPLOADS[s.id] })))));
  const rows = parts.flat();
  const drawn = rows.filter((r) => r.drawn);
  const crossing = drawn.filter((r) => r.onPhoto.length);
  const markerMiss = drawn.filter((r) => r.markerSays === true);
  const silent = drawn.filter((r) => r.lowRoles.length && !r.failed.includes('photo-contrast'));
  const falseLow = drawn.filter((r) => !r.lowRoles.length && r.failed.includes('photo-contrast'));
  const missing = drawn.filter((r) => r.missing.length);
  console.log(`drawn ${drawn.length} of ${rows.length}; words on a photo ${crossing.length}; text-on-photo failures ${markerMiss.length}; photo contrast low ${drawn.filter((r) => r.lowRoles.length).length} (all in failed checks: ${!silent.length}); words missing ${missing.length}`);
  for (const r of [...crossing, ...markerMiss, ...silent, ...missing].slice(0, 12)) console.log(JSON.stringify(r));
  expect(drawn.length, 'most cases draw').toBeGreaterThan(rows.length * 0.7);
  expect(crossing.map((r) => `${r.key}: ${r.onPhoto.join(' ')}`), 'no word on a photo the layout keeps clear').toEqual([]);
  expect(markerMiss.map((r) => r.key), 'the drawing\'s own text-on-photo check agrees').toEqual([]);
  expect(silent.map((r) => `${r.key}: ${r.lowRoles.join(', ')}`), 'every photo-contrast failure is a failed check').toEqual([]);
  expect(falseLow.map((r) => r.key), 'no photo-contrast failure without a low role').toEqual([]);
  expect(missing.map((r) => `${r.key}: ${r.missing.join(' ')}`), 'every word of the headline is on the slide').toEqual([]);
}

test('BR1: the 15 built-in styles: no headline runs onto a photo it was not planned on, no silent photo-contrast failure, every headline word kept', async ({ page }) => {
  await checkStyles(page, BUILTIN, []);
});

test('BR2: the 4 frozen uploaded styles: the same', async ({ page }) => {
  await checkStyles(page, [], Object.keys(UPLOADS));
});

test('BR3: a headline put on the pale photo on purpose fails text-on-photo and photo-contrast, in the failed checks', async ({ page }) => {
  await page.goto('/tests/image-engine/harness/index.html');
  const r = await page.evaluate(async () => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const IM: any = await import('/src/carousel/layouts/images.ts');
    const PL: any = await import('/src/carousel/photoLibrary.ts');
    const R: any = await import('/src/carousel/render.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    // a pale, nearly white portrait photo with grain
    const c = new OffscreenCanvas(960, 1280); const g: any = c.getContext('2d'); g.fillStyle = '#eef4fa'; g.fillRect(0, 0, 960, 1280);
    const im = g.getImageData(0, 0, 960, 1280); let s = 3; for (let i = 0; i < im.data.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const n = ((s / 0x7fffffff) - 0.5) * 10; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n; } g.putImageData(im, 0, 0);
    const { meta } = await PL.addPicture(new File([await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })], 'pale.jpg', { type: 'image/jpeg' }), 'photo'); meta.content = 'photo';
    PL.syncPictureCrops([meta]);
    const ref = IM.makeRef({ id: meta.id, w: 960, h: 1280, photo: true });
    // dark-quiet: light words on a dark ground; split-half with the photo on the right
    const { style } = DL.styleFromPack(PR.presetPackFor('dark-quiet', false, null));
    const d = await DL.drawOne({ layout: 'split-half', fields: { headline: 'A power tower against the sky', body: 'cut across the clouds, and I kept staring at it.', image: ref }, accents: ['power tower'], pin: { look: true } }, 0, style, { handle: '@saycreator', index: 2, total: 8, cut: 'plain', invert: false, density: 'normal' });
    const b = d.built;
    const slot = b.images[0];
    const render = async (layers: any[], svg: string) => (await R.renderer.render({ id: 'br3' + Math.random(), type: 'content', notes: [], plan: { canvas: { width: 1080, height: 1350 }, k: 'br3' + Math.random() }, faithful: { svg, layers, canvas: { w: 1080, h: 1350 }, bg: b.bg } }, 0)).lint;
    const asDrawn = await render(b.layers, b.svg);
    // the headline moved onto the middle of the photo: the words cannot avoid it (the drawing's text is drawn from these layers)
    const moved = b.layers.map((l: any) => (l.name === 'title' ? { ...l, x: slot.x + 40, width: slot.w - 80 } : l));
    const onPhoto = await render(moved, b.svg);
    await PL.removePicture(meta.id).catch(() => {});
    const pick = (lint: any[]) => lint.filter((l: any) => l.id === 'text-on-photo' || l.id === 'photo-contrast').map((l: any) => ({ id: l.id, pass: l.pass, reason: l.reason }));
    return { asDrawn: pick(asDrawn), asDrawnFailed: asDrawn.filter((l: any) => !l.pass).map((l: any) => l.id), onPhoto: pick(onPhoto), onPhotoFailed: onPhoto.filter((l: any) => !l.pass).map((l: any) => l.id) };
  });
  console.log(JSON.stringify(r, null, 1));
  expect(r.asDrawn.find((x: any) => x.id === 'text-on-photo')?.pass, 'as drawn: the words stay off the photo').toBe(true);
  expect(r.asDrawnFailed).not.toContain('text-on-photo');
  expect(r.onPhotoFailed, 'moved onto the photo: both checks fail').toEqual(expect.arrayContaining(['text-on-photo', 'photo-contrast']));
  expect(r.onPhoto.find((x: any) => x.id === 'text-on-photo')!.reason).toMatch(/^Some words run onto a photo where the layout keeps the photo clear: the headline \("/);
  expect(r.onPhoto.find((x: any) => x.id === 'photo-contrast')!.reason).toMatch(/^Some words on the photo are hard to read: the headline \d+\.\d\d:1 \(needs 3:1\)/);
});
