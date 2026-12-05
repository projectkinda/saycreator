// Round BS: words a layout means to sit in the middle of a card, plate, panel or pill are centred on their ink, and the check "centred-in-box" says so. Every picture here is made in memory
// in the page (a pale sky); none is read from disk. ZERO model calls.
//  BS1/BS2: the 15 built-in styles and the 4 frozen uploaded styles, every layout that declares a box (Draw.centreIn) in both variants, headlines of 2, 4, 6 and 8 words, with and without a
//   caption (or sub line), with and without a two-word accent:
//   - the drawing carries its boxes and the renderer runs the check (a declared layout is always checked) and it passes: the ink's centre is within 3% of the box (and 12 px) of its centre;
//   - every word of the headline is on the slide;
//   - a layout that declares no box (statement) is not checked.
//  BS3: a statement-card whose words are moved down on purpose fails the check, in the renderer's failed checks, with the reason in plain words.
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test.setTimeout(20 * 60_000);

const BUILTIN = ['dark-quiet', 'editorial-collage', 'film-paper', 'glass-gradient', 'hot-flat', 'mono-poster', 'object-neon', 'style-1', 'style-2', 'style-3', 'style-4', 'style-5', 'style-6', 'style-7', 'style-8'];
const UPLOADS: Record<string, unknown> = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'tests', 'image-engine', 'certify', 'uploads.json'), 'utf8'));
const HEADS = [
  { n: 2, text: 'Look up.', accent: 'Look up' },
  { n: 4, text: 'Nothing here was planned.', accent: 'was planned' },
  { n: 6, text: 'None of this was ever planned.', accent: 'ever planned' },
  { n: 8, text: 'None of what you see here was planned.', accent: 'was planned' },
];
const CAP = 'It all happened on one slow walk.';
const DECLARED = ['statement-card', 'cover-block', 'cover-sticker', 'statement-pill', 'pill-stagger', 'headline-card', 'spotlight', 'photo-card', 'photo-full-caption', 'portrait-closing'];

interface Row { key: string; drawn: boolean; why?: string; boxes: number; check: { pass: boolean; reason: string } | null; missing: string[] }

async function runStyles(page: Page, builtin: string[], uploads: { id: string; style: unknown }[]): Promise<Row[]> {
  await page.goto('/tests/image-engine/harness/index.html');
  return page.evaluate(async ({ builtin, uploads, HEADS, CAP, DECLARED }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const PK: any = await import('/src/reference/pack.ts');
    const IM: any = await import('/src/carousel/layouts/images.ts');
    const PL: any = await import('/src/carousel/photoLibrary.ts');
    const LB: any = await import('/src/carousel/letterbox.ts');
    const R: any = await import('/src/carousel/render.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const c = new OffscreenCanvas(960, 1280); const g: any = c.getContext('2d'); const s = g.createLinearGradient(0, 0, 0, 1280); s.addColorStop(0, '#9cc3e6'); s.addColorStop(1, '#eef4fa'); g.fillStyle = s; g.fillRect(0, 0, 960, 1280);
    const { meta } = await PL.addPicture(new File([await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })], 'pale.jpg', { type: 'image/jpeg' }), 'photo'); meta.content = 'photo';
    PL.syncPictureCrops([meta]); const sz = LB.drawnSize(meta); const ref = IM.makeRef({ id: meta.id, w: sz.width, h: sz.height, photo: true });
    // the fields of each layout: the words that go in its box take the headline lengths (the layouts' own field limits skip what does not fit)
    const F: Record<string, (h: string, cap: boolean) => any> = {
      'statement-card': (h, cap) => ({ headline: h, ...(cap ? { caption: CAP } : {}) }),
      'cover-block': (h, cap) => ({ headline: h, ...(cap ? { caption: CAP } : {}) }),
      'cover-sticker': (h, cap) => ({ headline: h, ...(cap ? { caption: CAP } : {}) }),
      'statement-pill': (h, cap) => (h.length <= 40 ? { headline: cap ? 'The hoodie that becomes a backpack' : 'Meet Quick Flip', caption: h } : null),
      'pill-stagger': (h, cap) => (h.length <= 36 ? { headline: 'What it does', items: [h, 'Zip it', 'Flip it'], ...(cap ? { subline: CAP } : {}) } : null),
      'headline-card': (h, cap) => ({ headline: 'How it works', card: h, ...(cap ? { subline: CAP } : {}) }),
      spotlight: (h) => (h.length <= 24 ? { subject: h, callouts: ['Zip it', 'Flip it', 'Go'] } : null),
      'photo-card': (h, cap) => ({ headline: h, ...(cap ? { body: CAP } : {}), image: ref }),
      'photo-full-caption': (h, cap) => (h.length <= 48 ? { headline: h, ...(cap ? { line: 'One slow walk.' } : {}), image: ref } : null),
      'portrait-closing': (h, cap) => (h.length <= 40 ? { headline: h, heading: 'About me', p1: 'I walk and look up.', ...(cap ? { p2: CAP } : {}) } : null),
      statement: (h, cap) => ({ headline: h, ...(cap ? { caption: CAP } : {}) }),
    };
    const styles = [...builtin.map((id: string) => ({ id, style: DL.styleFromPack(PR.presetPackFor(id, false, null)).style })), ...uploads.map((u: any) => ({ id: u.id, style: DL.styleFromPack(PK.packFromStyle(u.style)).style }))];
    const rows: any[] = [];
    for (const st of styles) for (const layout of [...DECLARED, 'statement']) for (const v of [0, 1]) for (const hd of HEADS) for (const cap of [false, true]) for (const acc of [false, true]) {
      const key = `${st.id}|${layout}|v${v}|${hd.n}w|${cap ? 'cap' : 'nocap'}|${acc ? 'acc' : 'noacc'}`;
      const f = F[layout](hd.text, cap);
      if (!f) { rows.push({ key, drawn: false, why: 'over the field limit', boxes: 0, check: null, missing: [] }); continue; }
      const d = await DL.drawOne({ layout, fields: f, accents: acc ? [hd.accent] : [], pin: { look: true } }, v, st.style, { handle: '@saycreator', index: 2, total: 8, cut: 'plain', invert: false, density: 'normal' });
      if (!d?.built?.svg) { rows.push({ key, drawn: false, why: (d?.problems ?? []).join('; ').slice(0, 120), boxes: 0, check: null, missing: [] }); continue; }
      const b = d.built;
      const rn = await R.renderer.render({ id: 'bs' + key, type: 'content', notes: [], plan: { canvas: { width: 1080, height: 1350 }, k: 'bs' + key }, faithful: { svg: b.svg, layers: b.layers, canvas: { w: 1080, h: 1350 }, bg: b.bg } }, 0);
      const ck = rn.lint.find((l: any) => l.id === 'centred-in-box') ?? null;
      const shown = b.layers.filter((l: any) => l.kind === 'text' && l.visible !== false).map((l: any) => l.text ?? '').join(' ').toLowerCase();
      const missing = hd.text.toLowerCase().replace(/[.,]/g, '').split(' ').filter((w: string) => !shown.includes(w));
      rows.push({ key, drawn: true, boxes: (b.plan?.centreIn ?? []).length, check: ck ? { pass: ck.pass, reason: ck.reason } : null, missing });
    }
    await PL.removePicture(meta.id).catch(() => {});
    return rows;
  }, { builtin, uploads, HEADS, CAP, DECLARED });
}

async function checkStyles(page: Page, builtin: string[], uploadIds: string[]) {
  const all = [...builtin.map((id) => ({ id, b: true })), ...uploadIds.map((id) => ({ id, b: false }))];
  const groups: (typeof all)[] = [[], [], [], []];
  all.forEach((s, i) => groups[i % 4].push(s));
  const pages = [page, ...(await Promise.all([1, 2, 3].map(() => page.context().newPage())))];
  const parts = await Promise.all(groups.filter((g) => g.length).map((g, i) => runStyles(pages[i], g.filter((s) => s.b).map((s) => s.id), g.filter((s) => !s.b).map((s) => ({ id: s.id, style: UPLOADS[s.id] })))));
  const rows = parts.flat();
  const declared = rows.filter((r) => r.drawn && !r.key.includes('|statement|'));
  const plain = rows.filter((r) => r.drawn && r.key.includes('|statement|'));
  const noBox = declared.filter((r) => !r.boxes || !r.check);
  const off = declared.filter((r) => r.check && !r.check.pass);
  const missing = rows.filter((r) => r.drawn && r.missing.length);
  const checkedPlain = plain.filter((r) => r.check);
  console.log(`declared layouts drawn ${declared.length} of ${rows.filter((r) => !r.key.includes('|statement|')).length}; checked ${declared.length - noBox.length}; off centre ${off.length}; words missing ${missing.length}; statement drawn ${plain.length}, checked ${checkedPlain.length}`);
  for (const r of [...noBox, ...off, ...missing].slice(0, 12)) console.log(JSON.stringify(r));
  expect(declared.length, 'most cases draw').toBeGreaterThan(rows.filter((r) => !r.key.includes('|statement|')).length * 0.7);
  expect(noBox.map((r) => r.key), 'every drawing of a declared layout carries its box and is checked').toEqual([]);
  expect(off.map((r) => `${r.key}: ${r.check!.reason}`), 'the words are centred in their box').toEqual([]);
  expect(missing.map((r) => `${r.key}: ${r.missing.join(' ')}`), 'every headline word is on the slide').toEqual([]);
  expect(plain.length, 'the undeclared layout draws').toBeGreaterThan(0);
  expect(checkedPlain.map((r) => r.key), 'a layout that declares no box is not checked').toEqual([]);
}

test('BS1: the 15 built-in styles: every declared box has its words centred on their ink, every word kept, an undeclared layout unchecked', async ({ page }) => {
  await checkStyles(page, BUILTIN, []);
});

test('BS2: the 4 frozen uploaded styles: the same', async ({ page }) => {
  await checkStyles(page, [], Object.keys(UPLOADS));
});

test('BS3: a statement-card whose words are moved down on purpose fails centred-in-box, in the failed checks', async ({ page }) => {
  await page.goto('/tests/image-engine/harness/index.html');
  const r = await page.evaluate(async () => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const R: any = await import('/src/carousel/render.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const st = DL.styleFromPack(PR.presetPackFor('dark-quiet', false, null)).style;
    const d = await DL.drawOne({ layout: 'statement-card', fields: { headline: 'None of it was planned.' }, accents: ['planned'], pin: { look: true } }, 0, st, { handle: '@saycreator', index: 6, total: 8, cut: 'plain', invert: false, density: 'normal' });
    const b = d.built;
    const lintOf = async (svg: string, k: string) => (await R.renderer.render({ id: k, type: 'content', notes: [], plan: { canvas: { width: 1080, height: 1350 }, k }, faithful: { svg, layers: b.layers, canvas: { w: 1080, h: 1350 }, bg: b.bg } }, 0)).lint;
    const asDrawn = (await lintOf(b.svg, 'bs3-a')).find((l: any) => l.id === 'centred-in-box');
    // the title's lines and its highlight bar moved 150 px down inside the card (they stay on the card)
    const moved = b.svg.replace(/(<g>(?:<rect [^>]*\/>)*<text data-role="title"[\s\S]*?<\/text><\/g>)/, (m: string) => m.replace(/ y="([\d.-]+)"/g, (_: string, y: string) => ` y="${Number(y) + 150}"`));
    const off = await lintOf(moved, 'bs3-b');
    return { changed: moved !== b.svg, asDrawn, off: off.find((l: any) => l.id === 'centred-in-box'), failed: off.filter((l: any) => !l.pass).map((l: any) => l.id) };
  });
  console.log(JSON.stringify(r, null, 1));
  expect(r.changed, 'the forced case moved the words').toBe(true);
  expect(r.asDrawn?.pass, 'as drawn, the words are centred').toBe(true);
  expect(r.off?.pass, 'moved down, the check fails').toBe(false);
  expect(r.failed).toContain('centred-in-box');
  expect(r.off?.label).toBe('Text is centred in its box');
  expect(r.off?.reason).toMatch(/^The words are not centred in their box: .* sit \d+ px below its centre \(\d+% of its height\)/);
});
