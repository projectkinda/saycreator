// Round CC: a sentence shown twice, and a tall screenshot shrunk to a thumbnail.
// Report 26: the writer put "My number 1 song was Bury the Light." on slide 5 and again on slide 6; nothing noticed (every word is in the text). Now a field that repeats a whole sentence shown
// whole on another slide is taken out of the weaker slide (sentenceRepeat.ts), every word still shown once; a slide that only repeats a piece of a sentence (the big-stat figure) is kept, noted.
// Report 27: the writer split "…under a full moon, and one TV smile." over slides 7 and 8; the restore put the end back on slide 7 and it showed twice. A sentence whose opening words end one
// slide and whose rest starts the next slide, word for word, now counts as shown (sourceCheck.splitAcrossOf): nothing is restored.
// Report 27: the photo-variety rule moved the 720x1280 screenshot from phone-frame (37% of the slide's width) to a band of about a quarter. A move may never draw a tall picture smaller.
// A tall picture read as a photo is cut no more than a screenshot (10%): report 27 replayed drew the Wrapped screenshot in cover-art with 22% cut (photoShape.tallCropRule).
// Pictures drawn in code (596x1280, 597x335, 607x642, 720x1280); FAKE writer: no model call. Nothing under out/ is read.
import { expect, test } from '@playwright/test';

test.setTimeout(5 * 60_000);

const TEXT = [
  "I listened for 1,52,618 minutes this year. That's my 2026 in one number.",
  'My top genre was Tollywood. My top artist was Anirudh Ravichander, then Devi Sri Prasad, Thaman S, Mani Sharma and Daft Punk.',
  'My number 1 song was Bury the Light. Number 3 was Radhimaa.',
  'Spotify says my audio twin lives close to Brussels, Belgium. Age 41, Taurus, usually listens in the early evening.',
  'Also in the dump: a bat suit under a full moon, and one TV smile.',
  'What was your number 1 song of 2026? Comment it.',
].join('\n\n');
const SONG = 'My number 1 song was Bury the Light.';
const MOON = 'a bat suit under a full moon, and one TV smile.';
// the writer's answer of report 26 (the layouts and words it wrote; the pictures by number)
const W26 = [
  { layout: 'statement', fields: { headline: "That's my 2026 in one number.", caption: 'I listened for 1,52,618 minutes this year.' }, accents: ['one number'] },
  { layout: 'big-stat', fields: { number: '1,52,618', label: 'minutes this year' }, accents: [] },
  { layout: 'statement', fields: { headline: 'My top genre was Tollywood.' }, accents: ['Tollywood'] },
  { layout: 'headline-body-image', fields: { headline: 'My top artist was', body: 'Anirudh Ravichander, then Devi Sri Prasad, Thaman S, Mani Sharma and Daft Punk.' }, accents: ['top artist'], picture: 4 },
  { layout: 'listicle-numeral', fields: { numeral: '1', title: 'Bury the Light', body: SONG }, accents: ['Bury the Light'] },
  { layout: 'title-over-photo', fields: { headline: 'Number 3 was Radhimaa.', line: SONG }, accents: ['Radhimaa'], picture: 3 },
  { layout: 'headline-body-image', fields: { headline: 'Spotify says my audio twin lives close to Brussels, Belgium.', body: 'Age 41, Taurus, usually listens in the early evening.' }, accents: ['audio twin'], picture: 1 },
  { layout: 'photo-full-caption', fields: { headline: 'Also in the dump: a bat suit under a full moon', line: 'and one TV smile.' }, accents: ['bat suit'], picture: 2 },
  { layout: 'cta-button', fields: { headline: 'What was your number 1 song of 2026?', button: 'Comment it' }, accents: ['number 1 song'] },
];
// the writer's answer of report 27
const W27 = [
  { layout: 'statement', fields: { headline: 'I listened for 1,52,618 minutes this year.', caption: "That's my 2026 in one number." }, accents: ['1,52,618 minutes'] },
  { layout: 'statement-card', fields: { headline: 'My top genre was Tollywood.' }, accents: ['Tollywood'] },
  { layout: 'headline-body-image', fields: { headline: 'My top artist was Anirudh Ravichander', body: 'then Devi Sri Prasad, Thaman S, Mani Sharma and Daft Punk.' }, accents: ['Anirudh Ravichander'], picture: 4 },
  { layout: 'split-text', fields: { headline: SONG, paragraph: 'Number 3 was Radhimaa.' }, accents: ['Bury the Light'] },
  { layout: 'phone-frame', fields: { headline: 'Spotify says my audio twin lives close to', body: 'Brussels, Belgium.' }, accents: ['audio twin'], picture: 1 },
  { layout: 'statement-pill', fields: { headline: 'Age 41, Taurus', caption: 'usually listens in the early evening.' }, accents: ['Taurus'] },
  { layout: 'photo-full-caption', fields: { headline: 'Also in the dump: a bat suit under a full moon' }, accents: ['bat suit'], picture: 2 },
  { layout: 'cover-art', fields: { headline: 'and one TV smile' }, accents: ['TV smile'], picture: 3 },
  { layout: 'cta-button', fields: { headline: 'What was your number 1 song of 2026?', button: 'Comment it' }, accents: ['number 1 song'] },
];
const IMAGES = [
  { id: 'p1', width: 596, height: 1280, content: 'photo', label: 'spotify app audio twin story screen' },
  { id: 'p2', width: 597, height: 335, content: 'photo', label: 'caped figure before large glowing moon' },
  { id: 'p3', width: 607, height: 642, content: 'photo', label: 'smiling man pointing with dark jacket' },
  { id: 'p4', width: 720, height: 1280, content: 'photo', label: 'spotify wrapped top artists summary' },
];
type Off = { repeat?: boolean; across?: boolean; tall?: boolean; crop?: boolean };

// one deck through the app path (the library route), with the pictures drawn in code
const runDeck = async (page: any, a: { slides: any[]; images: any[]; asked: number; style?: string; off?: Off; text?: string }) =>
  page.evaluate(async ({ slides, images, asked, style, off, text }: any) => {
    const D: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const FA: any = await import('/src/reference/faithful.ts');
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const SR: any = await import('/src/carousel/sentenceRepeat.ts');
    const PV: any = await import('/src/carousel/photoVariety.ts');
    const PS: any = await import('/src/carousel/photoShape.ts');
    PS.tallCropRule.on = !off?.crop;
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const pic = (w: number, h: number, i: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = `hsl(${i * 70},40%,45%)`; g.fillRect(0, 0, w, h); g.fillStyle = '#eee'; g.fillRect(w * 0.3, h * 0.3, w * 0.4, h * 0.3); return c.toDataURL('image/png'); };
    const data: Record<string, string> = {};
    images.forEach((p: any, i: number) => { data[p.id] = pic(p.width, p.height, i); });
    FA.setPictureResolver(async (ref: string) => data[ref.slice('picture:'.length).split('#')[0]] ?? null);
    let calls = 0;
    const provider = { id: 'dev-cli', label: 'fake', async write() { calls++; return { text: JSON.stringify({ title: 'My 2026 in one number', slides }), ms: 1 }; } };
    // 'read': a style read from 4 reference slides drawn in code (fake reader), like an upload
    let pack = style === 'read' ? null : PR.presetPackFor(style, false);
    if (style === 'read') {
      const W: any = await import('/src/reference/wholeRead.ts');
      const types = ['cover', 'content', 'list', 'cta'];
      const refs = types.map((t, i) => { const c = document.createElement('canvas'); c.width = 216; c.height = 270; const g = c.getContext('2d')!; g.fillStyle = '#100B0A'; g.fillRect(0, 0, 216, 270); g.fillStyle = '#FEFEFD'; for (let k = 0; k < 3; k++) g.fillRect(20, 60 + k * 22, 150 - k * 30, 12); return { name: `ref-${t}.jpg`, image: { name: `ref${i + 1}.jpg`, mime: 'image/jpeg', base64: c.toDataURL('image/jpeg', 0.8).split(',')[1] } }; });
      const svg = (type: string) => `<inventory>title, body</inventory><svg viewBox="0 0 1080 1350" data-type="${type}" data-palette='{"bg":"#100B0A","text":"#FEFEFD","accent":"#E0B04A","muted":"#9A9A9A","surface":"#1E1715"}'><rect x="0" y="0" width="1080" height="1350" fill="$bg"/><rect x="96" y="1100" width="300" height="90" fill="$accent"/><text data-role="title" data-min-size="48" data-max-lines="3" x="96" y="420" font-family="Schibsted Grotesk" font-size="96" fill="$text">Title words</text><text data-role="body" data-min-size="32" data-max-lines="4" x="96" y="800" font-family="Instrument Sans" font-size="40" fill="$muted">Body words</text></svg>`;
      const reader = { id: 'api', label: 'fake', async read(call: any) { const n = Number(call.images[0].name.replace(/D/g, '')); return { text: svg(types[n - 1]), ms: 1 }; } };
      pack = (await W.readWholeSlides({ reader, slides: refs, signal: new AbortController().signal, name: 'Read' })).pack;
    }
    const look = { pack, hasPhoto: images.length > 0, images, brief: '', site: '' };
    SR.sentenceRepeatRule.on = !off?.repeat; SC.splitAcrossRule.on = !off?.across; PV.tallKeepRule.on = !off?.tall;
    try {
      const res = await D.designLibraryDeck({ text, slides: asked, tone: 'clear', format: 'carousel', styleChoice: style === 'read' ? 'mine-reference-active' : style, styles: [], keepEverySentence: true }, look, '@saycreator', provider, new AbortController().signal);
      const ids = Object.keys(res.designed.slides).sort((x, y) => Number(x) - Number(y));
      const texts = ids.map((id) => SC.visibleTextOf(res.designed.slides[id].built.layers));
      const specs = res.designed.library.plan.specs.map((s: any) => ({ layout: s.layout, fields: s.fields }));
      // the share of the slide's width each picture is drawn at
      const widths: Record<string, number> = {};
      const crops: Record<string, number> = {};
      specs.forEach((s: any, k: number) => {
        const b = res.designed.slides[ids[k]].built;
        const imgs = (b.images ?? []).map((p: any, n: number) => { const fl = (b.fills ?? []).find((x: any) => x.fill && x.index === n); return fl ? { ...p, filledCut: fl.cut } : p; });
        for (const v of Object.values(s.fields)) if (typeof v === 'string' && v.startsWith('picture:')) { const id = v.slice(8).split('#')[0]; const fit = PS.photoFitOf(imgs, id, s.layout, 0); if (fit) { widths[id] = fit.widthShare; crops[id] = fit.crop; } }
      });
      return { calls, texts, specs, widths, crops, missing: SC.sourceNotOnSlidesOf(text, texts).sentences, unused: res.designed.library.pictureUse?.unused ?? null, repeats: res.designed.library.sentenceRepeats ?? [], restore: res.designed.library.sentenceRestore ?? [], variety: res.designed.library.photoVariety ?? [], adjustments: res.designed.library.codeAdjustments ?? [], retries: res.designed.library.retries ?? [] };
    } finally { PS.tallCropRule.on = true; SR.sentenceRepeatRule.on = true; SC.splitAcrossRule.on = true; PV.tallKeepRule.on = true; }
  }, { style: 'dark-quiet', off: {}, text: TEXT, ...a });

const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, ' ').trim();
const slidesWith = (texts: string[], s: string) => texts.map((t, k) => (` ${flat(t)} `.includes(` ${flat(s)} `) ? k + 1 : 0)).filter(Boolean);
const scriptWords = flat(TEXT).split(' ');
const lostWords = (texts: string[]) => { const on = new Set(flat(texts.join(' ')).split(' ')); return [...new Set(scriptWords.filter((w) => !on.has(w)))]; };

test('CC1 a sentence the writer gave twice (report 26) is shown once; no word of the script is lost; the big-stat piece is kept with a note', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await runDeck(page, { slides: W26, images: IMAGES, asked: 7 });
  expect(r.calls, JSON.stringify(r.retries)).toBe(1);
  expect(slidesWith(r.texts, SONG), JSON.stringify(r.texts)).toHaveLength(1);
  // the listicle keeps it (the earlier slide); the line under "Number 3 was Radhimaa." is taken out
  const radh = r.specs.find((s: any) => /Radhimaa/.test(JSON.stringify(s.fields)));
  expect(JSON.stringify(radh.fields)).not.toContain(SONG);
  expect(r.repeats).toEqual(expect.arrayContaining([expect.objectContaining({ sentence: SONG, removed: [expect.objectContaining({ field: 'line' })], stays: [] })]));
  expect(r.adjustments.join(' ')).toContain(`"${SONG}" was on 2 slides`);
  // every sentence and every word of the script is still on the slides; every picture used
  expect(r.missing).toEqual([]);
  expect(lostWords(r.texts)).toEqual([]);
  expect(r.unused).toEqual([]);
  // the big-stat that repeats a piece of the first sentence stays, with a note
  const stat = r.repeats.find((x: any) => x.echo);
  expect(stat?.sentence).toBe('I listened for 1,52,618 minutes this year.');
  expect(r.specs.some((s: any) => s.layout === 'big-stat')).toBe(true);
  // before: the sentence on two slides
  const off: any = await runDeck(page, { slides: W26, images: IMAGES, asked: 7, off: { repeat: true } });
  expect(slidesWith(off.texts, SONG)).toHaveLength(2);
});

test('CC2 a sentence the writer split over two neighbouring slides (report 27) is read once: no restore, not on two slides, not missing', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await runDeck(page, { slides: W27, images: IMAGES, asked: 7 });
  expect(r.calls, JSON.stringify(r.retries)).toBe(1);
  expect(slidesWith(r.texts, 'and one TV smile'), JSON.stringify(r.texts)).toHaveLength(1);
  expect(r.restore.filter((x: any) => x.sentence === MOON)).toEqual([]);
  expect(r.missing).toEqual([]);
  expect(lostWords(r.texts)).toEqual([]);
  // the two halves stay in the script's order on neighbouring slides
  const a = slidesWith(r.texts, 'a bat suit under a full moon')[0], b = slidesWith(r.texts, 'and one TV smile')[0];
  expect(b).toBe(a + 1);
  // the check itself
  const sc = await page.evaluate(async (moon: string) => {
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const w = SC.wordsOfText;
    return {
      across: SC.splitAcrossOf(moon, [w('Also in the dump: a bat suit under a full moon,'), w('and one TV smile')]),
      notStart: SC.splitAcrossOf(moon, [w('a bat suit under a full moon,'), w('Look: and one TV smile')]),
      notNext: SC.splitAcrossOf(moon, [w('a bat suit under a full moon,'), w('other words'), w('and one TV smile')]),
      notBreak: SC.splitAcrossOf('My top artist was Anirudh Ravichander then more.', [w('My top artist was Anirudh'), w('Ravichander then more')]),
    };
  }, MOON);
  expect(sc).toEqual({ across: 0, notStart: null, notNext: null, notBreak: null });
  // before: the restore put the end back on the first slide, so it showed twice
  const off: any = await runDeck(page, { slides: W27, images: IMAGES, asked: 7, off: { across: true } });
  expect(slidesWith(off.texts, 'and one TV smile')).toHaveLength(2);
});

test('CC3 the 720x1280 picture keeps its size (at least the 22% floor) when three picture slides have the side split', async ({ page }) => {
  await page.goto('/images/carousel');
  // before (report 27 replayed): 3 of the 4 photo slides had the side split, so the rule moved the screenshot from phone-frame to the band under the text, just over the floor
  const off: any = await runDeck(page, { slides: W27, images: IMAGES, asked: 7, off: { tall: true } });
  const k0 = off.specs.findIndex((s: any) => JSON.stringify(s.fields).includes('picture:p4'));
  expect(off.specs[k0].layout).toBe('art-side-text');
  expect(off.variety).toEqual(expect.arrayContaining([expect.objectContaining({ slide: k0 + 1, from: expect.objectContaining({ layout: 'phone-frame' }), to: expect.objectContaining({ layout: 'art-side-text' }) })]));
  expect(off.widths.p4).toBeLessThan(0.3);
  // now: that move is refused; the screenshot keeps its phone-frame size, and both tall pictures stay over the floor
  const r: any = await runDeck(page, { slides: W27, images: IMAGES, asked: 7 });
  const k = r.specs.findIndex((s: any) => JSON.stringify(s.fields).includes('picture:p4'));
  expect(r.specs[k].layout, 'not the band under the text').not.toBe('art-side-text');
  expect(r.widths.p4, 'at least as wide as in phone-frame (37%)').toBeGreaterThanOrEqual(0.37);
  expect(r.widths.p1).toBeGreaterThanOrEqual(0.22);
  // the refused move is said in plain words when no slide of the family could move
  expect(r.variety.every((v: any) => !v.to || v.to.layout !== 'art-side-text')).toBe(true);
  expect(r.unused).toEqual([]);
  expect(lostWords(r.texts)).toEqual([]);
});

test('CC5 a tall picture read as a photo is cut no more than a screenshot (10%): its words at the edge stay', async ({ page }) => {
  await page.goto('/images/carousel');
  // report 27 replayed in the app (the pictures without names, an uploaded style read from 4 slides): the 720x1280 Wrapped screenshot, read as a photo, landed on slide 8,
  // cover-art "and one TV smile", with 22% of its width cut, so its words were cut at the edge
  const pics = IMAGES.map(({ label: _l, ...p }) => p);
  const off: any = await runDeck(page, { slides: W27, images: pics, asked: 7, style: 'read', off: { crop: true } });
  const r: any = await runDeck(page, { slides: W27, images: pics, asked: 7, style: 'read' });
  expect(off.crops.p4, 'before: cut past the screenshot budget').toBeGreaterThan(0.1);
  expect(r.crops.p4, 'now: within the screenshot budget').toBeLessThanOrEqual(0.1 + 1e-6);
  expect(lostWords(r.texts)).toEqual([]);
  expect(r.widths.p4).toBeGreaterThanOrEqual(0.22);
  expect(r.unused).toEqual([]);
});

test('CC4 a deck with no picture and no repeat is unchanged by the three rules', async ({ page }) => {
  await page.goto('/images/carousel');
  const slides = W27.filter((s: any) => !s.picture);
  const on: any = await runDeck(page, { slides, images: [], asked: 6 });
  const off: any = await runDeck(page, { slides, images: [], asked: 6, off: { repeat: true, across: true, tall: true, crop: true } });
  expect(on.specs).toEqual(off.specs);
  expect(on.texts).toEqual(off.texts);
  expect(on.repeats).toEqual([]);
});
