// Round AU: a long prose slide never runs past the bottom of its free field. At the smallest body size (44 px) the heading steps down 88 -> 72 first, then the 40-letters-per-line cap is
// lifted; text that still runs past is refused (ok: false) with a plain reason, so the deck's retry and fallbacks take over. Slides that fit today keep their sizes. Code only: no model call.
import { expect, test } from '@playwright/test';

const STYLES = `
  const STYLES = {
    dark: { palette: { bg: '#0A0A0A', text: '#FFFFFF', muted: '#A3A3A3', accent: '#F02A2A', surface: '#1C1C1C' }, fonts: { headline: 'Schibsted Grotesk', body: 'Schibsted Grotesk' }, background: 'glow', devices: { marker: false, profileHeader: true, underline: false, planes: true }, accentStyle: 'text' },
    light: { palette: { bg: '#FFFFFF', text: '#0A0A0A', muted: '#5C5C5C', accent: '#D4F76A', surface: '#F1F1F1' }, fonts: { headline: 'Schibsted Grotesk', body: 'Schibsted Grotesk' }, background: 'flat', devices: { marker: true, profileHeader: true, underline: true, planes: false }, accentStyle: 'marker' },
  };
`;

test('AU1 the prose "long" sample ends above the field bottom on both styles, every cut and variant; body >= 44, heading >= 72, every word kept; says which step made it fit', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any[] = await page.evaluate(async (lib) => {
    const L: any = await import('/src/carousel/layouts/index.ts');
    const T: any = await import('/src/image-engine/draw/text.ts');
    const STYLES: any = new Function(lib + ' return STYLES;')();
    const f = L.layoutDef('prose').samples.long;
    const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    const out: any[] = [];
    for (const [sn, st] of Object.entries<any>(STYLES)) for (const cut of L.cutsOf('prose')) for (const v of [0, 1]) {
      const b = await L.buildSlide('prose', v, f, st, { handle: '@quick.flip', index: 1, total: 7, cut, len: 'long' });
      const texts = b.layers.filter((l: any) => l.kind === 'text' && l.visible !== false && String(l.text ?? '').trim() && !String(l.name).startsWith('recurring'));
      const bottom = Math.max(...texts.map((l: any) => { const m = T.layoutText(l); return l.y + m.lines[m.lines.length - 1].y + m.lineStep; }));
      const sizes = texts.map((l: any) => ({ name: l.name, size: T.layoutText(l).size }));
      const have = new Set(words(texts.map((l: any) => l.text).join(' ')));
      const lost = words([f.num, f.heading, f.p1, f.p2, f.p3, f.pull].join(' ')).filter((w) => !have.has(w));
      out.push({ tag: `${sn}/${cut}/v${v + 1}`, ok: b.ok, errors: b.errors, bottom, fieldBottom: b.fieldBottom, sizes, lost, lp: b.plan.longProse });
    }
    return out;
  }, STYLES);
  expect(r.length).toBeGreaterThanOrEqual(4);
  for (const s of r) {
    expect(s.ok, `${s.tag}: ${s.errors.join(' | ')}`).toBe(true);
    expect(s.bottom, `${s.tag}: the text ends at ${Math.round(s.bottom)}`).toBeLessThanOrEqual(s.fieldBottom + 2);
    expect(s.lost, `${s.tag}: words not on the slide`).toEqual([]);
    for (const t of s.sizes) expect(t.size, `${s.tag}: ${t.name}`).toBeGreaterThanOrEqual(t.name === 'title' ? 72 : 44);
    expect(s.lp.body, s.tag).toBeGreaterThanOrEqual(44);
    // which step made it fit: the heading stepping down 88 -> 72 alone was not enough for this sample, so the line cap was lifted (the body as wide as the field) and the heading stays at 88
    const step = s.lp.wide ? 'the line cap was lifted' : s.lp.head ? `the heading stepped down to ${s.lp.head}` : 'none';
    expect(step, s.tag).toBe('the line cap was lifted');
    expect(s.lp.head, `${s.tag}: heading stepped`).toBeUndefined();
    expect(s.sizes.find((t: any) => t.name === 'title').size, s.tag).toBe(88);
    expect(s.lp.bodyW, s.tag).toBe(978);
  }
});

test('AU2 prose too long for one slide even at the smallest sizes is refused (ok: false) with a plain reason, never drawn past the field', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any[] = await page.evaluate(async (lib) => {
    const L: any = await import('/src/carousel/layouts/index.ts');
    const STYLES: any = new Function(lib + ' return STYLES;')();
    // the text cut at a word to at most n letters with its full stop
    const fill = (n: number, s: string) => { let t = ''; for (const w of s.split(' ')) { if ((t + ' ' + w).trim().length > n - 1) break; t = (t + ' ' + w).trim(); } return t.replace(/[.,]?$/, '.'); };
    const words = 'We sewed a waterproof bag into the hood and tested it for two years on trains planes and rainy streets so one layer does both jobs and nothing rattles around in your bag at all when you walk run or cycle through town every single day of the week in any weather you meet on the way home'.repeat(2);
    const f = { heading: fill(60, 'Why we decided to build the whole thing ourselves from scratch at home'), p1: fill(300, words), p2: fill(300, words), p3: fill(260, words), pull: fill(110, 'Built to be worn all day long, flipped in ten seconds flat, washed at thirty degrees and dried overnight on a hanger') };
    const valid = L.validateSlideContent('prose', f);
    const out: any[] = [];
    for (const [sn, st] of Object.entries<any>(STYLES)) for (const v of [0, 1]) {
      const b = await L.buildSlide('prose', v, f, st, { handle: '@quick.flip', index: 1, total: 7, cut: 'plain' });
      out.push({ tag: `${sn}/v${v + 1}`, valid: valid.ok, ok: b.ok, errors: b.errors, lens: [f.heading.length, f.p1.length, f.p2.length, f.p3.length, f.pull.length] });
    }
    return out;
  }, STYLES);
  for (const s of r) {
    expect(s.valid, `${s.tag}: the text is within the prose fields' limits (${s.lens.join(', ')})`).toBe(true);
    expect(s.ok, s.tag).toBe(false);
    expect(s.errors.join(' | '), s.tag).toContain('too long for one prose slide');
  }
});

test('AU3 prose that fits today keeps exactly its sizes: the normal and short samples and a 60-word slide without a heading', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async (lib) => {
    const L: any = await import('/src/carousel/layouts/index.ts');
    const T: any = await import('/src/image-engine/draw/text.ts');
    const STYLES: any = new Function(lib + ' return STYLES;')();
    const S = L.layoutDef('prose').samples;
    const sixty = { p1: 'We tested the bag on trains, planes and rainy streets for two long years before we trusted it. Every seam is taped, every zip is sealed, and the hood still folds flat.', p2: 'Early backers asked for one zip, so we kept one zip. The shell washes at thirty degrees and dries overnight on a hanger.' };
    const out: Record<string, unknown> = {};
    for (const [sn, st] of Object.entries<any>(STYLES)) for (const [len, f] of [['normal', S.normal], ['short', S.short], ['sixty', sixty]] as const) for (const v of [0, 1]) {
      const c = await L.buildSlide('prose', v, f, st, { handle: '@quick.flip', index: 1, total: 7, cut: 'plain' });
      const t = c.layers.find((l: any) => l.kind === 'text' && l.name === 'title');
      out[`${sn}/${len}/v${v + 1}`] = { ok: c.ok, lp: c.plan.longProse ?? null, head: t ? T.layoutText(t).size : null, body: c.layers.filter((l: any) => l.kind === 'text' && /^body/.test(l.name)).map((l: any) => [T.layoutText(l).size, Math.round(l.width)]) };
    }
    return out;
  }, STYLES);
  // the numbers before Round AU (read on commit 5e51b07)
  const normal = { ok: true, lp: { kind: 'paragraphs', body: 68, bodyW: 978, paras: 2 }, head: 88, body: [[68, 978], [68, 978], [72, 978]] };
  const sixty = { ok: true, lp: { kind: 'lead', body: 54, lead: 76, ratio: 1.41, bodyW: 978, paras: 2 }, head: 76, body: [[54, 978], [54, 978]] };
  for (const sn of ['dark', 'light']) {
    expect(r[`${sn}/normal/v1`], sn).toEqual(normal);
    expect(r[`${sn}/normal/v2`], sn).toEqual(normal);
    expect(r[`${sn}/short/v1`], sn).toEqual({ ok: true, lp: null, head: 134, body: [[91, 978]] });
    expect(r[`${sn}/short/v2`], sn).toEqual({ ok: true, lp: null, head: 146, body: [[100, 978]] });
    expect(r[`${sn}/sixty/v1`], sn).toEqual(sixty);
    expect(r[`${sn}/sixty/v2`], sn).toEqual(sixty);
  }
});
