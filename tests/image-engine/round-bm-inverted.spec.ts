// Round BM: an inverted slide takes the accent as its GROUND. When the accent-fill guard (Round BL) changed an uploaded style's accent so buttons and dots show on the ground, the changed accent is a
// mid tone and made a poor inverted ground (text-poster #7F7F7F, whatsapp-photo #77836A). The guard now keeps an inverted ground of its own (invertGround: the accent before the change when text reads
// 4.5:1 on it and its rules and outlines 3:1, else the text ink) and the ink the style had for it (invertInk). Built-in styles never get one: their inverted slides draw as before. Each change is a
// plain note in the style notes (and so in the deck report). FAKE writer: ZERO real model calls.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test.setTimeout(4 * 60_000);
const UPLOADS = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'tests', 'image-engine', 'certify', 'uploads.json'), 'utf8'));
const BUILT_IN = ['dark-quiet', 'editorial-collage', 'film-paper', 'glass-gradient', 'hot-flat', 'mono-poster', 'object-neon', 'style-1', 'style-2', 'style-3', 'style-4', 'style-5', 'style-6', 'style-7', 'style-8'];

test('BM1 inverted slides of a guarded style: their own ground, outline and rule at 3:1, text at 4.5:1, a plain note; built-in styles unchanged', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async ({ UPLOADS, BUILT_IN }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const PK: any = await import('/src/reference/pack.ts');
    const LY: any = await import('/src/carousel/layouts/index.ts');
    const DR: any = await import('/src/carousel/layouts/draw.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const c = DR.contrast;
    const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const over = (top: string, under: string, op: number) => '#' + hex(under).map((u, i) => Math.round(u + (hex(top)[i] - u) * op).toString(16).padStart(2, '0')).join('');
    const opts = { handle: '@saycreator', index: 1, total: 7, cut: 'plain', invert: 'full', density: 'normal' };
    // (a) the uploaded style the guard changed (Round BW, approved: whatsapp-photo's accent shows, so the hybrid rule keeps it and it has no inverted ground of its own)
    const a = [];
    for (const id of ['upload-text-poster']) {
      const { style, notes } = DL.styleFromPack(PK.packFromStyle(UPLOADS[id]));
      for (const v of [0, 1]) {
        const st = await DL.drawOne({ layout: 'cover-sticker', fields: LY.layoutDef('cover-sticker').samples.normal, accents: [] }, v, style, opts);
        const sq = await DL.drawOne({ layout: 'statement-question', fields: LY.layoutDef('statement-question').samples.normal, accents: [] }, v, style, opts);
        const P = st.built.palette, Q = sq.built.palette;
        // the sticker: its shadow strip (a stroked path) and the card's outline (the stroke of the card rect) against the ground they sit on
        const shadow = /<path[^>]*fill="none"[^>]*stroke="(#[0-9A-F]{6})"[^>]*stroke-width="26"/i.exec(st.built.svg)?.[1];
        const card = /<rect[^>]*fill="(#[0-9A-F]{6})"[^>]*stroke="(#[0-9A-F]{6})"[^>]*stroke-width="6"/i.exec(st.built.svg);
        // the rule over the question: a 4 px rect in the muted ink at its opacity
        const bar = /<rect[^>]*height="4"[^>]*fill="(#[0-9A-F]{6})"(?:[^>]*fill-opacity="([\d.]+)")?/i.exec(sq.built.svg);
        a.push({
          id, v, inverted: st.invert && sq.invert, accent: style.palette.accent, invertGround: style.palette.invertGround, groundSticker: P.fBg, groundQuestion: Q.fBg,
          shadow: shadow ? c(shadow, P.fBg) : 0, outline: card ? c(card[2], P.fBg) : 0, outlineOnCard: card ? c(card[2], card[1]) : 0,
          bar: bar ? c(over(bar[1], Q.fBg, Number(bar[2] ?? 1)), Q.fBg) : 0,
          text: Math.min(c(P.fText, P.fBg), c(Q.fText, Q.fBg)),
          notes: notes.filter((n: string) => /^Inverted slides/.test(n)),
        });
      }
    }
    // the deck report says it too: a deck made with the uploaded text-poster style (fake writer)
    const plan = { title: 'T', slides: [{ layout: 'statement', fields: { headline: 'Travelling slow' }, accents: [] }, { layout: 'statement-question', fields: { question: 'What if you stayed a week longer?' }, accents: [] }, { layout: 'cta-button', fields: { headline: 'Save this for your trip', button: 'Save this post' }, accents: [] }] };
    let calls = 0;
    const out = await DL.designLibraryDeck({ text: 'Travelling slow. What if you stayed a week longer? Save this for your trip.', slides: 3, tone: 'clear', format: 'carousel', keepEverySentence: true }, { pack: PK.packFromStyle(UPLOADS['upload-text-poster']), hasPhoto: false, site: '' }, '@saycreator', { id: 'fake', write: async () => { calls++; return { text: JSON.stringify(plan), ms: 5 }; } }, new AbortController().signal);
    // (b) built-in styles: no inverted ground of their own on any ground, and an inverted slide's ground is the accent, as before
    const b = [];
    for (const id of BUILT_IN) {
      const { style } = DL.styleFromPack(PR.presetPackFor(id, false, null));
      const grounds = [style.palette, ...(style.rhythm ?? []), ...(style.closing ? [style.closing] : [])];
      const d = await DL.drawOne({ layout: 'statement-question', fields: LY.layoutDef('statement-question').samples.normal, accents: [] }, 0, style, { ...opts, index: 0 });
      b.push({ id, tokens: grounds.filter((g: any) => g.invertGround || g.invertInk).length, inverted: d.invert, fBg: d.built.palette.fBg, accent: style.palette.accent.toUpperCase(), tone: style.planeStrength ?? 'normal' });
    }
    return { a, b, deckNotes: (out.designed.library.styleNotes ?? []).filter((n: string) => /^Inverted slides/.test(n)), calls };
  }, { UPLOADS, BUILT_IN });
  for (const x of r.a) {
    const at = `${x.id} variant ${x.v}`;
    expect(x.inverted, at).toBe(true);
    // the inverted ground is its own, not the changed accent
    expect(x.invertGround, at).toBeTruthy();
    expect(x.invertGround, at).not.toBe(x.accent);
    expect(x.groundSticker, at).toBe(x.invertGround);
    expect(x.groundQuestion, at).toBe(x.invertGround);
    // the outline, the shadow strip and the rule show at 3:1; the text reads at 4.5:1
    expect(x.shadow, `${at}: sticker shadow`).toBeGreaterThanOrEqual(3);
    expect(x.outline, `${at}: sticker outline`).toBeGreaterThanOrEqual(3);
    expect(x.bar, `${at}: question rule`).toBeGreaterThanOrEqual(3);
    expect(x.text, `${at}: text`).toBeGreaterThanOrEqual(4.5);
    // one plain note
    expect(x.notes.length, at).toBe(1);
    expect(x.notes[0], at).toMatch(/^Inverted slides (keep the accent #[0-9A-F]{6} as their ground \(the fills use #[0-9A-F]{6}\)|cannot use the accent #[0-9A-F]{6} as their ground .*so they use the text colour #[0-9A-F]{6}): text #[0-9A-F]{6} reads \d+\.\d:1 on it, rules and outlines \d+\.\d:1\.$/);
  }
  // text-poster keeps its own dark accent as the inverted ground (as before the guard)
  expect(r.a.find((x: any) => x.id === 'upload-text-poster').invertGround).toBe('#111111');
  expect(r.deckNotes.length).toBe(1);
  expect(r.deckNotes[0]).toBe(r.a.find((x: any) => x.id === 'upload-text-poster').notes[0]);
  expect(r.calls).toBeGreaterThanOrEqual(1);
  expect(r.calls).toBeLessThanOrEqual(2);
  // (b) built-in styles: no inverted ground token anywhere, and an inverted slide (accent plane) still takes the accent as its ground
  for (const x of r.b) {
    expect(x.tokens, x.id).toBe(0);
    if (x.inverted && x.tone !== 'subtle') expect(x.fBg, x.id).toBe(x.accent);
  }
});
