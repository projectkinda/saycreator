// Round BM: the flat-colour contrast check (faithfulChecks) measures each text slot against what is behind the words AS DRAWN. A slot set in the middle (or at the bottom) of a tall box (the numbers
// of spotlight and numbered-stagger, variant 1, on their badges) was measured at the top of its box, on the ground above the badge: white numbers on black badges read 1.0:1. The check now finds
// the centre of the words where the drawing puts them. No threshold changed and no layout is exempt: a number the colour of its badge, or text the colour of its ground, still fails.
import { expect, test } from '@playwright/test';

test.setTimeout(3 * 60_000);

test('BM2 the flat-contrast check reads a middle-set slot against its badge; text the colour of what is behind it still fails', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const LY: any = await import('/src/carousel/layouts/index.ts');
    const FC: any = await import('/src/reference/faithfulChecks.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const check = (layers: any[], bg: string, svg: string) => FC.faithfulChecks(layers, { canvas: { w: 1080, h: 1350 }, bg, k: 1, slideType: 'content', svg }).find((q: any) => q.id === 'contrast');
    const out: any = {};
    for (const id of ['style-3', 'dark-quiet', 'style-7']) {
      const { style } = DL.styleFromPack(PR.presetPackFor(id, false, null));
      for (const layout of ['spotlight', 'numbered-stagger']) {
        // numbered-stagger: its long sample (three long items), which it sets as a numbered list with the numbers on badges (the case the certification flagged); spotlight: its typical text
        const fields = layout === 'numbered-stagger' ? LY.layoutDef(layout).samples.long : LY.layoutDef(layout).samples.normal;
        const d = await DL.drawOne({ layout, fields, accents: [] }, 1, style, { handle: '@x', index: 1, total: 7, cut: 'plain', invert: false, density: 'normal' });
        const L = d.built.layers;
        const bg = d.built.fieldBg ?? style.palette.bg;
        const nums = L.filter((l: any) => l.kind === 'text' && /^\d+$/.test(l.text.trim()) && l.style.valign === 'middle');
        const badgeOf = (t: any) => L.find((l: any) => l.kind === 'shape' && typeof l.fill === 'string' && t.x + t.width / 2 >= l.x && t.x + t.width / 2 <= l.x + l.width && t.y + t.height / 2 >= l.y && t.y + t.height / 2 <= l.y + l.height && l.width < 300);
        // the real colours: each number on its badge
        const real = nums.map((t: any) => ({ ink: t.style.color, badge: badgeOf(t)?.fill }));
        // a number the colour of its badge: unreadable, must fail
        const same = L.map((l: any) => (l === nums[0] ? { ...l, style: { ...l.style, color: badgeOf(l)?.fill } } : l));
        // text the colour of its ground: unreadable, must fail
        const body = L.find((l: any) => l.kind === 'text' && l.name === 'body2');
        const onGround = L.map((l: any) => (l === body ? { ...l, style: { ...l.style, color: bg } } : l));
        out[id + ' ' + layout] = { nums: nums.length, real, ok: check(L, bg, d.built.svg), badgeInk: check(same, bg, d.built.svg), groundInk: check(onGround, bg, d.built.svg), numName: nums[0]?.name, bodyName: body?.name };
      }
    }
    // a slot set in the middle of a tall box over a dark badge, by hand: measured on the badge; at the top of the box (as before) it would be on the light ground
    const T = (o: any) => ({ kind: 'text', id: o.name, name: o.name, role: 'content', x: o.x, y: o.y, width: o.w, height: o.h, rotation: 0, opacity: 1, text: o.text, style: { font: 'Inter', weight: 700, size: 56, color: o.color, align: 'center', valign: o.valign, lineHeight: 1.1 } });
    const S = (o: any) => ({ kind: 'shape', id: 's', name: 'shape', role: 'content', x: o.x, y: o.y, width: o.w, height: o.h, rotation: 0, opacity: 1, shape: 'ellipse', fill: o.fill });
    const bg = { kind: 'shape', id: 'bg', name: 'background', role: 'decor', x: 0, y: 0, width: 1080, height: 1350, rotation: 0, opacity: 1, shape: 'rect', fill: '#FFF9F1' };
    const synth = (valign: string, color: string) => check([bg, S({ x: 500, y: 600, w: 100, h: 100, fill: '#0A0A0A' }), T({ name: 'body', x: 490, y: 510, w: 120, h: 280, text: '1', color, valign })], '#FFF9F1', '');
    return { out, middleWhite: synth('middle', '#FFFFFF'), middleBlack: synth('middle', '#0A0A0A'), topWhite: synth('top', '#FFFFFF') };
  });
  for (const [k, x] of Object.entries<any>(r.out)) {
    expect(x.nums, `${k}: numbers set in the middle of their box`).toBeGreaterThanOrEqual(2);
    // the readings reflect the real colours: every number reads on its badge, and the slide passes
    for (const n of x.real) expect(n.badge, k).toBeTruthy();
    expect(x.ok.pass, `${k}: ${x.ok.reason}`).toBe(true);
    // a genuinely unreadable slide still fails: a number the colour of its badge, text the colour of its ground
    expect(x.badgeInk.pass, `${k}: number in its badge colour`).toBe(false);
    expect(x.badgeInk.reason, k).toContain(`${x.numName} (1.0:1)`);
    expect(x.groundInk.pass, `${k}: text in its ground colour`).toBe(false);
    expect(x.groundInk.reason, k).toContain(`${x.bodyName} (1.0:1)`);
  }
  // by hand: a middle-set white number on a black badge passes; a black one on the black badge fails; set at the top of the same box it sits on the light ground and fails
  expect(r.middleWhite.pass, r.middleWhite.reason).toBe(true);
  expect(r.middleBlack.pass, r.middleBlack.reason).toBe(false);
  expect(r.topWhite.pass, r.topWhite.reason).toBe(false);
});
