// Round CA: one sentence on one slide, and a name in a highlight stays whole.
// Fault 1 (report 22): the writer put "My top artist was Anirudh Ravichander" in the headline of a picture slide and "then Devi Sri Prasad" with three bullets on the next slide. The whole
// sentence did not fit the headline (phone-frame: 50 characters), so it stayed split. Now, on a slide with a picture, the headline keeps the words up to the break and the empty line under it
// takes the rest, word for word, same layout and picture; the next slide that only held the rest of the sentence is taken out. A sentence that fits nowhere stays listed; a slide with no
// picture is unchanged.
// Fault 2: a highlight longer than its limit kept its last words ("Devi Sri Prasad" became "Sri Prasad"). A name (a run of capitalised words) now stays whole up to 3 words; a longer name
// is not highlighted; other highlights are trimmed as before.
// Pictures are drawn by the test (596x1280, 597x335, 607x642, 720x1280). FAKE writer: no model call. Nothing under out/ is read.
import { expect, test } from '@playwright/test';

test.setTimeout(5 * 60_000);

const ARTISTS = 'My top artist was Anirudh Ravichander, then Devi Sri Prasad, Thaman S, Mani Sharma and Daft Punk.';
const TEXT = [
  "I listened for 1,52,618 minutes this year. That's my 2026 in one number.",
  'My top genre was Tollywood. ' + ARTISTS,
  'My number 1 song was Bury the Light. Number 3 was Radhimaa.',
  'Spotify says my audio twin lives close to Brussels, Belgium. Age 41, Taurus, usually listens in the early evening.',
  'Also in the dump: a bat suit under a full moon, and one TV smile.',
  'What was your number 1 song of 2026? Comment it.',
].join('\n\n');
// the writer's answer of report 22 (the layouts and words it wrote; the pictures by number)
const WRITER = [
  { layout: 'statement', variant: 0, fields: { headline: 'I listened for 1,52,618 minutes this year.' }, accents: ['1,52,618'] },
  { layout: 'title-over-photo', fields: { headline: "That's my 2026 in one number." }, accents: ['one number'], picture: 3 },
  { layout: 'statement-card', fields: { headline: 'My top genre was Tollywood.' }, accents: ['Tollywood'] },
  { layout: 'title-over-photo', fields: { headline: 'My top artist was Anirudh Ravichander' }, accents: ['Anirudh Ravichander'], picture: 4 },
  { layout: 'bullet-list', fields: { title: 'then Devi Sri Prasad', items: ['Thaman S', 'Mani Sharma', 'Daft Punk'] }, accents: ['Devi Sri Prasad'] },
  { layout: 'comparison', fields: { title: 'My number 1 song was Bury the Light', leftLabel: 'Number 1', leftText: 'Bury the Light', rightLabel: 'Number 3', rightText: 'Radhimaa' }, accents: ['Bury the Light'] },
  { layout: 'headline-body-image', fields: { headline: 'Spotify says my audio twin lives close to Brussels, Belgium.', body: 'Age 41, Taurus, usually listens in the early evening.' }, accents: ['audio twin'], picture: 1 },
  { layout: 'photo-full-caption', fields: { headline: 'Also in the dump: a bat suit under a full moon', line: 'and one TV smile.' }, accents: [], picture: 2 },
  { layout: 'cta-button', fields: { headline: 'What was your number 1 song of 2026?', button: 'Comment it' }, accents: ['number 1 song'] },
];
const IMAGES = [
  { id: 'p1', width: 596, height: 1280, content: 'screenshot', label: 'spotify app audio twin story' },
  { id: 'p2', width: 597, height: 335, content: 'photo', label: 'caped figure before large glowing moon' },
  { id: 'p3', width: 607, height: 642, content: 'photo', label: 'smiling man pointing with dark jacket' },
  { id: 'p4', width: 720, height: 1280, content: 'screenshot', label: 'spotify app wrapped top artists summary' },
];

// one deck through the app path (the library route), with the pictures drawn in code
const runDeck = async (page: any, a: { text: string; slides: any[]; images: any[]; asked: number; style?: string; off?: boolean }) =>
  page.evaluate(async ({ text, slides, images, asked, style, off }: any) => {
    const D: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const FA: any = await import('/src/reference/faithful.ts');
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const pic = (w: number, h: number, i: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = `hsl(${i * 70},40%,45%)`; g.fillRect(0, 0, w, h); g.fillStyle = '#eee'; g.fillRect(w * 0.3, h * 0.3, w * 0.4, h * 0.3); return c.toDataURL('image/png'); };
    const data: Record<string, string> = {};
    images.forEach((p: any, i: number) => { data[p.id] = pic(p.width, p.height, i); });
    FA.setPictureResolver(async (ref: string) => data[ref.slice('picture:'.length).split('#')[0]] ?? null);
    let calls = 0;
    const provider = { id: 'dev-cli', label: 'fake', async write() { calls++; return { text: JSON.stringify({ title: 'My 2026 in one number', slides }), ms: 1 }; } };
    const look = { pack: PR.presetPackFor(style, false), hasPhoto: images.length > 0, images, brief: '', site: '' };
    D.splitRule.on = !off;
    try {
      const res = await D.designLibraryDeck({ text, slides: asked, tone: 'clear', format: 'carousel', styleChoice: style, styles: [], keepEverySentence: true }, look, '@saycreator', provider, new AbortController().signal);
      const ids = Object.keys(res.designed.slides).sort((x, y) => Number(x) - Number(y));
      const texts = ids.map((id) => SC.visibleTextOf(res.designed.slides[id].built.layers));
      const specs = res.designed.library.plan.specs.map((s: any) => ({ layout: s.layout, fields: s.fields, accents: s.accents }));
      return { calls, texts, specs, rows: res.designed.library.sentenceRestore ?? [], missing: SC.sourceNotOnSlidesOf(text, texts).sentences, unused: res.designed.library.pictureUse?.unused ?? null, notes: res.designed.notes, trims: res.designed.library.trims ?? [], retries: res.designed.library.retries ?? [] };
    } finally { D.splitRule.on = true; }
  }, { style: 'dark-quiet', ...a });

// the words only (a style may drop the end punctuation of a headline when it draws it)
const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, ' ').trim();
const heads = (specs: any[]) => specs.map((s) => String(s.fields.headline ?? s.fields.title ?? s.fields.heading ?? s.fields.lead ?? s.fields.statement ?? '')).filter(Boolean);

test('CA1 the artists sentence of report 22 is whole on the picture slide; no slide starts with "then"', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await runDeck(page, { text: TEXT, slides: WRITER, images: IMAGES, asked: 7 });
  expect(r.calls, JSON.stringify(r.retries)).toBe(1);
  // the whole sentence on ONE slide, and that slide has the 720x1280 picture
  const on = r.texts.map((t: string, k: number) => (flat(t).includes(flat(ARTISTS)) ? k : -1)).filter((k: number) => k >= 0);
  expect(on.length, JSON.stringify(r.texts)).toBe(1);
  const sp = r.specs[on[0]];
  expect(Object.values(sp.fields).some((v: any) => String(v).startsWith('picture:p4')), JSON.stringify(sp)).toBe(true);
  // the headline keeps the words up to the comma, the line under it the rest
  expect(sp.fields.headline).toBe('My top artist was Anirudh Ravichander,');
  expect(sp.fields.body).toBe('then Devi Sri Prasad, Thaman S, Mani Sharma and Daft Punk.');
  // no slide starts with a lower-case "then"; the slide that only held the rest of the sentence is gone
  for (const h of heads(r.specs)) expect(h, h).not.toMatch(/^then\b/);
  expect(r.specs.some((s: any) => s.layout === 'bullet-list' && /Devi Sri Prasad/.test(JSON.stringify(s.fields)))).toBe(false);
  expect(r.specs.length).toBe(WRITER.length - 1);
  // the artists sentence is no longer listed; every picture is used. (The comparison slide shows "Number 3" and "Radhimaa" apart, as in report 22: not this round's fault, still listed.)
  expect(r.missing).toEqual(['Number 3 was Radhimaa.']);
  expect(r.unused).toEqual([]);
  // the row and its plain note
  expect(r.rows).toEqual([expect.objectContaining({ slide: on[0] + 1, sentence: ARTISTS, result: 'split', line: 'body', removed: on[0] + 2 })]);
  expect(r.notes.some((n: string) => n.includes('put it back on the same slide with the same picture') && n.includes('so it was taken out')), JSON.stringify(r.notes)).toBe(true);
  // nothing said of the slide taken out remains (its highlight trim) and no note names a slide past the end
  expect(r.notes.some((n: string) => /Sri Prasad/.test(n) && /highlight/.test(n))).toBe(false);
  for (const n of r.notes) { const m = /^slide (\d+):/.exec(n); if (m) expect(Number(m[1]), n).toBeLessThanOrEqual(r.specs.length); }
});

test('CA2 a highlight that is a name stays whole; a long name is not highlighted; other highlights as before', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const D: any = await import('/src/carousel/designLibrary.ts');
    const s = (title: string, accents: string[]) => ({ layout: 'bullet-list', fields: { title, items: ['Thaman S', 'Mani Sharma', 'Daft Punk'] }, accents });
    const run = (specs: any[]) => { const o = D.clampAccents(specs); return { accents: o.specs.map((x: any) => x.accents), trims: o.trims, notes: o.trims.map(D.trimNote ?? (() => '')) }; };
    const name = run([s('then Devi Sri Prasad', ['Devi Sri Prasad'])]);
    const long = run([s('Next came A R Rahman Kumar and more', ['A R Rahman Kumar'])]);
    const plain = run([s('The big long promise here', ['big long promise'])]);
    const lower = run([s('then devi sri prasad', ['devi sri prasad'])]);
    D.nameAccentRule.on = false;
    const off = run([s('then Devi Sri Prasad', ['Devi Sri Prasad'])]);
    D.nameAccentRule.on = true;
    return { name, long, plain, lower, off };
  });
  // the name stays whole: no trim
  expect(r.name.accents).toEqual([['Devi Sri Prasad']]);
  expect(r.name.trims).toEqual([]);
  // a name longer than 3 words is never cut: the slide has no highlight there, and the report says so
  expect(r.long.accents).toEqual([[]]);
  expect(r.long.trims).toEqual([{ slide: 1, field: 'highlight name', from: 'A R Rahman Kumar', to: '(not highlighted)', max: 3 }]);
  // a highlight that is not a name keeps its last words, as before
  expect(r.plain.accents).toEqual([['long promise']]);
  expect(r.lower.accents).toEqual([['sri prasad']]);
  // without the rule: the old trim
  expect(r.off.accents).toEqual([['Sri Prasad']]);
});

test('CA2b through the app path: the name is highlighted whole on its slide', async ({ page }) => {
  await page.goto('/images/carousel');
  const text = 'My top genre was Tollywood.\n\nNext on my list was Devi Sri Prasad.\n\nWhat was yours? Comment it.';
  const r: any = await runDeck(page, { text, images: [], asked: 3, slides: [
    { layout: 'statement', fields: { headline: 'My top genre was Tollywood.' }, accents: ['Tollywood'] },
    { layout: 'statement-card', fields: { headline: 'Next on my list was Devi Sri Prasad.' }, accents: ['Devi Sri Prasad'] },
    { layout: 'cta-button', fields: { headline: 'What was yours?', button: 'Comment it' }, accents: [] },
  ] });
  expect(r.calls, JSON.stringify(r.retries)).toBe(1);
  expect(r.specs[1].accents).toEqual(['Devi Sri Prasad']);
  expect(r.trims.filter((t: any) => /highlight/.test(t.field))).toEqual([]);
  expect(r.missing).toEqual([]);
});

test('CA3 a sentence that fits nowhere stays listed honestly; the next slide is not taken out', async ({ page }) => {
  await page.goto('/images/carousel');
  const LONG = 'My top artist was Anirudh Ravichander, then Devi Sri Prasad, Thaman S, Mani Sharma, Daft Punk, Ilaiyaraaja, Yuvan Shankar Raja, Harris Jayaraj, Santhosh Narayanan, Sid Sriram, Shreya Ghoshal, Arijit Singh, Pritam, Vishal Shekhar, Amit Trivedi and a few more I keep coming back to.';
  const text = 'My top genre was Tollywood. ' + LONG + '\n\nWhat was yours? Comment it.';
  const slides = [
    { layout: 'statement', fields: { headline: 'My top genre was Tollywood.' }, accents: ['Tollywood'] },
    { layout: 'title-over-photo', fields: { headline: 'My top artist was Anirudh Ravichander' }, accents: [], picture: 1 },
    { layout: 'bullet-list', fields: { title: 'then Devi Sri Prasad', items: ['Thaman S', 'Mani Sharma', 'Daft Punk'] }, accents: [] },
    { layout: 'cta-button', fields: { headline: 'What was yours?', button: 'Comment it' }, accents: [] },
  ];
  const r: any = await runDeck(page, { text, slides, images: [IMAGES[3]], asked: 4 });
  expect(r.calls, JSON.stringify(r.retries)).toBe(1);
  // the writer cut it and left out most of the rest; no layout holds it: the slide keeps the shortened words, and the sentence is listed (nothing silently lost)
  expect(r.rows.map((x: any) => x.result)).toEqual(['kept']);
  expect(r.missing).toContain(LONG);
  expect(r.notes.some((n: string) => n.includes('does not fit this slide or any layout')), JSON.stringify(r.notes)).toBe(true);
  // the slide with part of the rest stays: its words are still on the slides
  expect(r.specs.length).toBe(4);
  expect(r.texts.some((t: string) => flat(t).includes('devi sri prasad'))).toBe(true);
});

test('CA4 the same sentence with no picture is unchanged', async ({ page }) => {
  await page.goto('/images/carousel');
  const text = 'My top genre was Tollywood. ' + ARTISTS + '\n\nWhat was yours? Comment it.';
  const slides = [
    { layout: 'statement', fields: { headline: 'My top genre was Tollywood.' }, accents: ['Tollywood'] },
    { layout: 'statement-card', fields: { headline: 'My top artist was Anirudh Ravichander' }, accents: ['Anirudh Ravichander'] },
    { layout: 'bullet-list', fields: { title: 'then Devi Sri Prasad', items: ['Thaman S', 'Mani Sharma', 'Daft Punk'] }, accents: [] },
    { layout: 'cta-button', fields: { headline: 'What was yours?', button: 'Comment it' }, accents: [] },
  ];
  const on: any = await runDeck(page, { text, slides, images: [], asked: 4 });
  const off: any = await runDeck(page, { text, slides, images: [], asked: 4, off: true });
  expect(on.calls, JSON.stringify(on.retries)).toBe(1);
  // the rule is only for a slide with a picture: the deck is the deck the old code made
  expect(on.specs).toEqual(off.specs);
  expect(on.rows).toEqual(off.rows);
  expect(on.rows.some((x: any) => x.result === 'split')).toBe(false);
  // a sentence the writer wrote whole on a text slide stays as it is
  const whole: any = await runDeck(page, { text, images: [], asked: 3, slides: [
    { layout: 'statement', fields: { headline: 'My top genre was Tollywood.' }, accents: ['Tollywood'] },
    { layout: 'prose', fields: { p1: ARTISTS }, accents: [] },
    { layout: 'cta-button', fields: { headline: 'What was yours?', button: 'Comment it' }, accents: [] },
  ] });
  expect(whole.specs[1]).toEqual({ layout: 'prose', fields: { p1: ARTISTS }, accents: [] });
  expect(whole.rows).toEqual([]);
  expect(whole.missing).toEqual([]);
});
