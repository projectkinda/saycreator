// Round BI: a stress test of the photo-contrast repair (Round T/V, run on one-slide redraws since Round BH): on 16 synthetic photos that cover the hard cases (near-black, near-white, mid-grey in
// three shapes, saturated red / blue / green, a hard white | black split behind the counter, a busy checkerboard, light-to-dark and sky gradients, report 10's warm yellow-orange, a bright spot
// behind the counter, a dark spot behind the handle, noise), slide 2 is switched through the layout picker (redrawLibrarySlide -> choiceDraw -> settlePhotoContrast) to every layout that
// puts text or page chrome over the photo, in both variants, on style-3 (light ground) and style-1 (dark ground). Every item over the photo (the title, the body, the counter, the handle,
// "swipe", other chrome, the side label) must read at its threshold (3:1 for large text, else 4.5:1), measured on the drawn pixels the way the report does (the 90th percentile behind light
// text, the 10th behind dark text), OR the slide must say plainly that it does not (the report's reading of the slide flags it as too low and the deck's contrast row fails). A case that does
// neither is a silent failure: none today (KNOWN_SILENT is empty). A new deck that starts in the layout gives the same drawing as the picker. FAKE writer: ZERO real model calls.
import { expect, test } from '@playwright/test';

test.setTimeout(20 * 60_000);

/** Cases that end under their threshold AND that the slide does not report: none today. Add "style|photo|layout|variant|item" here only with a reason, so a gap stays visible. */
const KNOWN_SILENT: Record<string, string> = {};

const LAYOUTS: Record<string, string[]> = {
  'style-3': ['photo-card', 'title-over-photo', 'photo-full-caption', 'photo-top-bleed'],
  'style-1': ['photo-card', 'title-over-photo', 'photo-full-caption', 'photo-top-bleed', 'split-half', 'art-side-text', 'headline-body-image', 'photo-cover', 'cover-art'],
};

/** The page-side helpers: the synthetic photos and one run of a style over every photo and layout. Passed as a string so the spec keeps one copy of them. */
const PAGE = String.raw`
window.BI_PHOTOS = () => {
  const mk = (id, name, w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); paint(g, w, h); return { id, name, w, h, url: c.toDataURL('image/jpeg', 0.92) }; };
  const flat = (col) => (g, w, h) => { g.fillStyle = col; g.fillRect(0, 0, w, h); };
  const P = [1600, 2400], SQ = [1600, 1600], L = [2400, 1600];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return [
    mk('nearblack', 'near-black', ...P, flat('#0b0b0c')),
    mk('nearwhite', 'near-white', ...SQ, flat('#f6f6f4')),
    mk('midgrey', 'mid-grey #808080', ...P, flat('#808080')),
    mk('midgreysq', 'mid-grey #808080 (square)', ...SQ, flat('#808080')),
    mk('midgreyl', 'mid-grey #808080 (landscape)', ...L, flat('#808080')),
    mk('red', 'saturated red', ...L, flat('#d81b1b')),
    mk('blue', 'saturated blue', ...P, flat('#1b3fd8')),
    mk('green', 'saturated green', ...SQ, flat('#18b03c')),
    mk('split', 'hard split white | black', ...P, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w / 2, h); g.fillStyle = '#000000'; g.fillRect(w / 2, 0, w / 2, h); }),
    mk('checker', 'checkerboard 12 px', ...L, (g, w, h) => { const s = 12; for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { g.fillStyle = ((x / s + y / s) % 2) ? '#111111' : '#f2f2f2'; g.fillRect(x, y, s, s); } }),
    mk('lightdark', 'gradient light to dark', ...P, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f4f4f4'); gr.addColorStop(1, '#101010'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }),
    mk('sky', 'sky: blue to white', ...L, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5aa7e8'); gr.addColorStop(0.6, '#cfe6f8'); gr.addColorStop(1, '#ffffff'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }),
    mk('warm', 'warm yellow-orange (report 10)', ...P, (g, w, h) => { g.fillStyle = '#3b3530'; g.fillRect(0, 0, w, h); const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#f6d46a'); gr.addColorStop(0.5, '#f8c873'); gr.addColorStop(1, '#f3b65a'); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.34); g.fillStyle = '#e0873a'; g.fillRect(w * 0.45, h * 0.22, w * 0.1, h * 0.1); }),
    mk('darkspot', 'dark, bright spot behind the counter', ...P, (g, w, h) => { g.fillStyle = '#16181c'; g.fillRect(0, 0, w, h); const r = g.createRadialGradient(w * 0.5, h * 0.12, 0, w * 0.5, h * 0.12, w * 0.16); r.addColorStop(0, '#ffffff'); r.addColorStop(0.7, '#fff4d8'); r.addColorStop(1, 'rgba(255,244,216,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }),
    mk('brightspot', 'bright, dark spot behind the handle', ...SQ, (g, w, h) => { g.fillStyle = '#f1efe9'; g.fillRect(0, 0, w, h); const r = g.createRadialGradient(w * 0.16, h * 0.1, 0, w * 0.16, h * 0.1, w * 0.18); r.addColorStop(0, '#050505'); r.addColorStop(0.7, '#1a1a1a'); r.addColorStop(1, 'rgba(26,26,26,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }),
    mk('noise', 'noise', ...L, (g, w, h) => { const im = g.createImageData(w, h); for (let i = 0; i < im.data.length; i += 4) { const v = 40 + Math.floor(rnd() * 176); im.data[i] = v; im.data[i + 1] = v; im.data[i + 2] = v; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); }),
  ];
};
window.BI_RUN = async (style, layouts, deckChecks) => {
  const DL = await import('/src/carousel/designLibrary.ts'); const PR = await import('/src/carousel/presets.ts'); const FA = await import('/src/reference/faithful.ts');
  const PK = await import('/src/carousel/designLibraryPick.ts'); const PC = await import('/src/carousel/photoContrast.ts');
  const fonts = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
  const photos = window.BI_PHOTOS();
  const url = Object.fromEntries(photos.map((p) => [p.id, p.url]));
  FA.setPictureResolver(async (ref) => url[ref.slice('picture:'.length).split('#')[0]] ?? null);
  for (const p of photos) if (!(await FA.resolvePictureRef('picture:' + p.id))) throw new Error('stand-in ' + p.id + ' cannot be read');
  const lookOf = (ps) => ({ pack: PR.presetPackFor(style, false, null), hasPhoto: true, images: ps.map((p) => ({ id: p.id, width: p.w, height: p.h, content: 'photo', label: 'stand-in photo' })), site: '' });
  const TEXT = 'Travelling slow\n\nLook up in Sintra. The palace walls are loud.\n\nSave this for your next trip.';
  const plan = (s2) => ({ title: 'Travelling slow', slides: [{ layout: 'statement', fields: { headline: 'Travelling slow' }, accents: [] }, s2, { layout: 'statement-card', fields: { headline: 'Save this for your next trip.' }, accents: [] }] });
  let calls = 0;
  const deck = (s2, ps) => DL.designLibraryDeck({ text: TEXT, slides: 3, tone: 'clear', format: 'carousel', keepEverySentence: true }, lookOf(ps), '@saycreator', { id: 'fake', write: async () => { calls++; return { text: JSON.stringify(plan(s2)), ms: 5 }; } }, new AbortController().signal);
  const itemOf = (q) => (q.role === 'recurring' ? (/^\d+\s*\/\s*\d+$/.test(q.text) ? 'counter' : /^@/.test(q.text) ? 'handle' : /swipe/i.test(q.text) ? 'swipe' : 'chrome') : q.role === 'side-label' ? 'side label' : q.role);
  const read = async (b) => (await PC.measurePhotoContrast(b)).roles.map((q) => ({ item: itemOf(q), text: q.text, ratio: q.ratio, threshold: q.threshold, pass: q.pass }));
  // the report's own reading of the slide (render.ts: the layers and the svg as stored)
  const reportRead = async (b) => (PC.hasTextOverPicture({ layers: b.layers, svg: b.svg }) ? (await PC.measurePhotoContrast({ layers: b.layers, svg: b.svg })).roles.map((q) => ({ item: itemOf(q), text: q.text, pass: q.pass })) : []);
  // one base deck: slide 2 in a text layout; each photo is put on it through the picker with a look of that photo alone
  const base = await deck({ layout: 'split-text', fields: { headline: 'Look up in Sintra', paragraph: 'The palace walls are loud.' }, accents: [] }, []);
  const lib = base.designed.library;
  const cases = [], refused = [], drawn = {}, fieldsOf = {};
  for (const p of photos) for (const L of layouts) for (const v of [0, 1]) {
    const pk = await PK.redrawLibrarySlide(lib, lookOf([p]), '@saycreator', 1, { layout: L, variant: v });
    if (!pk.ok) { refused.push(p.id + '|' + L + '|' + v + ': ' + pk.reasons[0]); continue; }
    const vv = pk.spec.pin?.variant ?? v;
    const after = await read(pk.slide.built);
    if (!after.length) continue;
    const row = (pk.library.photoContrast ?? []).find((x) => x.slide === 2) ?? null;
    const rep = await reportRead(pk.slide.built);
    drawn[p.id + '|' + pk.layout + '|' + vv] = after;
    fieldsOf[p.id + '|' + pk.layout] ??= Object.fromEntries(Object.entries(pk.spec.fields).filter(([k]) => !/^image\d?$/.test(k)));
    for (const q of after) {
      const r = rep.find((x) => x.item === q.item && x.text === q.text);
      cases.push({ key: [style, p.id, pk.layout, vv, q.item].join('|'), text: q.text, ratio: q.ratio, threshold: q.threshold, pass: q.ratio >= q.threshold, reportSays: !!r && !r.pass, rowFails: row ? row.pass === false : null });
    }
  }
  // the deck path: a new deck with slide 2 written in the layout gives the same reading as the picker
  const decks = [];
  for (const [pid, L] of deckChecks) {
    const p = photos.find((x) => x.id === pid);
    const d = await deck({ layout: L, fields: fieldsOf[pid + '|' + L], accents: [], picture: 1 }, [p]);
    const L2 = d.designed.library;
    const vv = ((L2.variants[1] ?? 1) - 1) % 2;
    const b = d.designed.slides['1']?.built;
    decks.push({ pid, asked: L, layout: L2.plan.specs[1].layout, v: vv, deck: b ? await read(b) : null, picker: drawn[pid + '|' + L2.plan.specs[1].layout + '|' + vv] ?? null });
  }
  return { calls, cases, refused, decks, photos: photos.length };
};`;

for (const style of ['style-3', 'style-1'] as const) {
  test(`BI ${style}: every item over every synthetic photo reads at its threshold, or the slide says plainly that it does not; the deck and the picker draw the same`, async ({ page }) => {
    await page.goto('/images/carousel');
    await page.addScriptTag({ content: PAGE });
    const deckChecks = style === 'style-3' ? [['warm', 'photo-card'], ['split', 'title-over-photo']] : [['nearblack', 'photo-card'], ['noise', 'title-over-photo']];
    const r: any = await page.evaluate(({ style, layouts, deckChecks }) => (window as any).BI_RUN(style, layouts, deckChecks), { style, layouts: LAYOUTS[style], deckChecks });
    // zero real model calls: the fake writer answers the base deck and each deck check (and any retry the deck asks for)
    expect(r.calls).toBeGreaterThanOrEqual(1 + deckChecks.length);
    console.log(`BI ${style}: ${r.cases.length} items over the photos, ${r.cases.filter((c: any) => !c.pass).length} under their threshold; ${r.refused.length} picks refused`);
    expect(r.photos).toBeGreaterThanOrEqual(14);
    // the counter (style-3) or the side label (style-1) over the photo is measured on every photo
    const ids = [...new Set(r.cases.map((c: any) => c.key.split('|')[1]))];
    expect(ids.length, 'every photo has a slide with text over it').toBe(r.photos);
    // (on style-3 a landscape photo sits below the top chrome in every layout, so its counter is not over the photo; every portrait and square photo puts it there)
    const item = style === 'style-3' ? '|counter' : '|side label';
    const without = ids.filter((id) => !r.cases.some((c: any) => c.key.split('|')[1] === id && c.key.endsWith(item))).sort();
    console.log(`BI ${style}: photos with no ${item.slice(1)} over the photo: ${without.join(', ') || 'none'}`);
    expect(without, `${item.slice(1)} measured over every photo but the landscape ones (style-3)`).toEqual(style === 'style-3' ? ['checker', 'midgreyl', 'noise', 'red', 'sky'] : []);
    const silent: string[] = [];
    let fail = 0;
    for (const c of r.cases) {
      if (c.pass) continue;
      fail++;
      const says = c.reportSays && c.rowFails === true;
      if (!says && !(c.key in KNOWN_SILENT)) silent.push(`${c.key} "${c.text}" ${c.ratio}:1 (needs ${c.threshold}:1)`);
    }
    expect(silent, `silent failures (under the threshold and not reported on the slide)`).toEqual([]);
    // today every case reads: a failure that is reported is allowed by the rule above, but it is listed here so it is seen
    expect(fail, r.cases.filter((c: any) => !c.pass).map((c: any) => `${c.key} ${c.ratio}`).join('; ')).toBe(0);
    for (const d of r.decks) {
      expect(d.deck, `${d.pid} ${d.asked}: the deck draws slide 2 with text over the photo`).not.toBeNull();
      expect(d.picker, `${d.pid} ${d.layout}/${d.v}: the picker drew the same layout and variant`).not.toBeNull();
      expect(d.deck, `${d.pid} ${d.layout}/${d.v}: the deck and the picker read the same`).toEqual(d.picker);
    }
  });
}
