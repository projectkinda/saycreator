// Round CB: a SAVED copy of an uploaded style takes the same route as a fresh upload. Report 25: the saved copy went through the old template route ("No reference style is active"):
// words the text never had, 11 of 12 sentences missing, the 4 pictures unused, the closing slide failing overlap and contrast. Now a Mine style whose pack was read slide by slide from
// reference slides is drawn by the layout library (one writer call, the pictures placed, every sentence kept), like the uploaded style on the page. A ready-made colour set recolours an
// uploaded style (on the page or saved) and keeps it as the style in use. A Mine style that is a template pack keeps the template route.
// The reference slides and the pictures are drawn in code; the reader and the writer are FAKE: zero model calls. Nothing under out/ is read.
import { expect, test, type Page, type Route } from '@playwright/test';
import { toStep } from './ui';

test.setTimeout(5 * 60_000);
test.use({ viewport: { width: 1280, height: 900 } });

const TITLE = 'Saved habits';
const TEXT = [
  'Small habits beat big plans.',
  'I walk for ten minutes every morning.',
  'I read one page before bed. I drink water before coffee.',
  'The street is quiet before eight.',
  'My phone stays in the kitchen at night.',
  'Which habit will you start this week? Comment below.',
].join('\n\n');
// the writer's answer: every sentence word for word, the 4 pictures by number
const PLAN = { title: 'Small habits', slides: [
  { layout: 'statement', fields: { headline: 'Small habits beat big plans.' }, accents: ['Small habits'] },
  { layout: 'title-over-photo', fields: { headline: 'I walk for ten minutes every morning.' }, accents: [], picture: 1 },
  { layout: 'headline-body-image', fields: { headline: 'I read one page before bed.', body: 'I drink water before coffee.' }, accents: [], picture: 2 },
  { layout: 'title-over-photo', fields: { headline: 'The street is quiet before eight.' }, accents: [], picture: 3 },
  { layout: 'photo-full-caption', fields: { headline: 'My phone stays in the kitchen at night.' }, accents: [], picture: 4 },
  { layout: 'cta-button', fields: { headline: 'Which habit will you start this week?', button: 'Comment below' }, accents: ['this week'] },
] };
const NAMES = ['person walking at sunrise', 'open book on a bed', 'empty street at dawn', 'phone on a kitchen counter'];

async function fakeWriter(page: Page) {
  const f = { calls: 0, prompts: [] as string[] };
  await page.route('**/__carousel/status', (r) => r.fulfill({ json: { available: true } }));
  await page.route('**/api/carousel/status', (r) => r.fulfill({ json: { available: false, reason: 'no key' } }));
  const write = (r: Route) => { f.calls++; f.prompts.push((r.request().postDataJSON() as { prompt: string }).prompt); return r.fulfill({ json: { text: JSON.stringify(PLAN), ms: 5 } }); };
  await page.route('**/__carousel/write', write);
  await page.route('**/api/carousel/write', write);
  return f;
}

/**
 * A style read from 4 small reference slides drawn in code (dark ground, light text): the whole-slide read with a FAKE reader, the same read the upload runs. `save`: kept as a Mine style
 * (the saved copy); otherwise put on the page as the uploaded style. Returns the style's name.
 */
const readStyle = (page: Page, o: { save: boolean }) => page.evaluate(async ({ save, title }) => {
  const W: any = await import('/src/reference/wholeRead.ts');
  const T: any = await import('/src/reference/templates.ts');
  const B: any = await import('/src/reference/blank.ts');
  const A: any = await import('/src/reference/active.ts');
  const types = ['cover', 'content', 'list', 'cta'];
  const slides = types.map((t, i) => {
    const c = document.createElement('canvas'); c.width = 216; c.height = 270; const g = c.getContext('2d')!;
    g.fillStyle = '#100B0A'; g.fillRect(0, 0, 216, 270);
    g.fillStyle = '#FEFEFD'; for (let k = 0; k < 3; k++) g.fillRect(20, 60 + k * 22 + i * 4, 150 - k * 30, 12);
    g.fillStyle = '#E0B04A'; g.fillRect(20, 220, 60, 18);
    return { name: `ref-${t}.jpg`, image: { name: `ref${i + 1}.jpg`, mime: 'image/jpeg', base64: c.toDataURL('image/jpeg', 0.8).split(',')[1] } };
  });
  const svg = (type: string) => `<inventory>title, body, bar</inventory><svg viewBox="0 0 1080 1350" data-type="${type}" data-palette='{"bg":"#100B0A","text":"#FEFEFD","accent":"#E0B04A","muted":"#9A9A9A","surface":"#1E1715"}'><rect x="0" y="0" width="1080" height="1350" fill="$bg"/><rect x="96" y="1100" width="300" height="90" fill="$accent"/><text data-role="title" data-min-size="48" data-max-lines="3" x="96" y="420" font-family="Schibsted Grotesk" font-size="96" fill="$text">Title words</text><text data-role="body" data-min-size="32" data-max-lines="4" x="96" y="800" font-family="Instrument Sans" font-size="40" fill="$muted">Body words</text></svg>`;
  let reads = 0;
  const reader = { id: 'api', label: 'fake', async read(call: any) { reads++; const n = Number(call.images[0].name.replace(/\D/g, '')); return { text: svg(types[n - 1]), ms: 1 }; } };
  const r = await W.readWholeSlides({ reader, slides, signal: new AbortController().signal, name: title });
  const pack = r.pack;
  if (!save) {
    A.setActiveReference({ spec: { ...B.blankStyle(), name: 'pack', title: 'Reference' }, thumb: '', learn: 'everything', target: 'carousel', ratioNote: null, photoRegion: null, source: 'pack', pack });
    return { name: A.ACTIVE_STYLE, reads, variants: Object.keys(pack.variants ?? {}).length };
  }
  const t = await T.saveTemplate({ name: title, target: 'carousel', spec: { ...B.blankStyle(), name: T.styleNameFor(title), title }, preview: '', pack });
  return { name: t.spec.name as string, reads, variants: Object.keys(pack.variants ?? {}).length };
}, { save: o.save, title: TITLE });

/** 4 photo-like pictures drawn in code, added through the page, with the names typed. */
async function addPictures(page: Page) {
  const files: { name: string; mimeType: string; buffer: Buffer }[] = [];
  for (let i = 0; i < 4; i++) {
    const b64 = await page.evaluate(async (i) => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d')!;
      const img = g.createImageData(900, 1200); let seed = 7 + i;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      for (let k = 0; k < img.data.length; k += 4) { const y = Math.floor(k / 4 / 900); const v = 60 + 120 * (y / 1200) + (rnd() - 0.5) * 50; img.data[k] = v * (0.6 + 0.1 * i); img.data[k + 1] = v * 0.8; img.data[k + 2] = v * (1 - 0.1 * i); img.data[k + 3] = 255; }
      g.putImageData(img, 0, 0);
      return c.toDataURL('image/jpeg', 0.9).split(',')[1];
    }, i);
    files.push({ name: `pic${i + 1}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  }
  await page.getByLabel('Choose images for the slides').setInputFiles(files);
  await expect(page.getByTestId(/^image-\d+$/)).toHaveCount(4, { timeout: 60_000 });
  for (let i = 0; i < 4; i++) {
    const chip = page.getByTestId(`image-${i}-content`);
    if ((await chip.getAttribute('data-content')) === 'screenshot') await chip.click();
    const box = page.getByTestId(`image-${i}-label`);
    await box.fill(NAMES[i]); await box.blur();
  }
}

const styleButton = (page: Page, title: string) => page.getByRole('list', { name: 'Styles' }).getByRole('button').filter({ has: page.locator('strong', { hasText: new RegExp(`^${title}$`) }) }).first();

async function make(page: Page, title: string) {
  await toStep(page, 1);
  await page.getByLabel('Your text or topic').fill(TEXT);
  await toStep(page, 2);
  await page.getByTestId('options').getByRole('combobox').first().selectOption('6');
  await toStep(page, 3);
  await styleButton(page, title).click();
  await page.getByRole('button', { name: 'Make carousel', exact: true }).click();
  await expect(page.locator('.cr-film img')).toHaveCount(6, { timeout: 90_000 });
  await page.waitForTimeout(1500);
}

/** The deck as the project and report.json have it. */
const state = (page: Page) => page.evaluate(async () => {
  const RP: any = await import('/src/reference/report.ts');
  const d = JSON.parse(localStorage.getItem('creator.carousel.project.v1') ?? '{}').project?.doc;
  const rep = JSON.parse((await RP.buildReport({ doc: d, includeRefs: false, verdicts: {}, note: '' })).json);
  const specs = d.designed?.library?.plan?.specs ?? [];
  const used = new Set(JSON.stringify(specs.map((s: any) => s.fields)).match(/picture:[^#"]+/g)?.map((x: string) => x.slice(8)) ?? []);
  const photos = (d.photos ?? []).filter((p: any) => p.kind !== 'object');
  const last = rep.slides[rep.slides.length - 1];
  return {
    style: d.style, scheme: d.scheme ?? null, route: d.route?.route ?? null, reason: d.route?.reason ?? '', source: d.designed?.library?.source ?? null,
    layouts: specs.map((s: any) => s.layout), photos: photos.length, unusedIds: photos.filter((p: any) => !used.has(p.id)).map((p: any) => p.id),
    bg0: d.designed?.slides?.['0']?.built?.bg ?? null,
    report: { route: rep.route, picturesUnused: rep.picturesUnused, wording: { pct: rep.wordingCheck?.matchPercent, notIn: rep.wordingCheck?.wordsNotInSource }, notOn: rep.sourceNotOnSlides?.sentences ?? [], closing: { type: last?.type, failed: last?.failedChecks ?? [], checks: (last?.checks ?? []).filter((c: any) => c.id === 'overlap' || c.id === 'contrast') }, failed: rep.slides.map((s: any) => s.failedChecks ?? []) },
  };
});

const expectGoodDeck = (s: any, what: string) => {
  // every picture used
  expect(s.photos, what).toBe(4);
  expect(s.unusedIds, what).toEqual([]);
  expect(s.report.picturesUnused, what).toEqual({ count: 0, total: 4, names: [] });
  // every word kept and none invented
  expect(s.report.wording, what).toEqual({ pct: 100, notIn: [] });
  expect(s.report.notOn, what).toEqual([]);
  // the closing slide passes overlap and contrast
  expect(s.report.closing.checks.map((c: any) => c.id).sort(), what).toEqual(['contrast', 'overlap']);
  for (const c of s.report.closing.checks) expect(c.pass, `${what}: closing ${c.id}: ${c.reason}`).toBe(true);
};

test('CB1 a saved uploaded style takes the designed route: one writer call, 4 pictures used, every word kept, closing slide readable', async ({ page }) => {
  const f = await fakeWriter(page);
  await page.goto('/images/carousel');
  const st = await readStyle(page, { save: true });
  expect(st.reads, 'one fake read per reference slide').toBe(4);
  expect(st.variants).toBeGreaterThan(0);
  expect(st.name).toMatch(/^mine-/);
  await addPictures(page);
  await make(page, TITLE);
  const s = await state(page);
  expect(f.calls, 'one writer call').toBe(1);
  expect(s.style).toBe(st.name);
  expect(s.route).toBe('designed');
  expect(s.reason).toContain(`Your saved style ("${st.name}") was read from your reference slides, so it is drawn like a fresh upload: Designed mode.`);
  expect(s.reason).not.toMatch(/No reference style is active/);
  expect(s.source, 'the deck remembers the saved style it was drawn from').toBe(st.name);
  expect(s.report.route).toBe('designed');
  expect(s.layouts.length).toBe(PLAN.slides.length);
  expect(s.layouts[s.layouts.length - 1]).toBe('cta-button');
  // the writer was asked with the saved style's colours, and no reference picture travels with the call (the layout library sends none)
  expect(f.prompts[0]).toContain('#100B0A');
  expectGoodDeck(s, 'saved style');
  // chooseRoute itself (the page puts the style id in brackets in the reason it keeps)
  const route = await page.evaluate(async (name) => {
    const D: any = await import('/src/carousel/designed.ts');
    const SP: any = await import('/src/carousel/stylePacks.ts');
    const pack = SP.uploadedPackFor(name, null);
    return D.chooseRoute({ style: name, activeStyle: 'mine-reference-active', pack, saved: true, format: 'carousel' }).route;
  }, st.name);
  expect(route).toBe('designed');
});

test('CB2 a ready-made colour set on the saved uploaded style keeps that style, redraws with no writer call and keeps every word and picture', async ({ page }) => {
  const f = await fakeWriter(page);
  await page.goto('/images/carousel');
  const st = await readStyle(page, { save: true });
  await addPictures(page);
  await make(page, TITLE);
  const before = await state(page);
  // the Colours row is open for an uploaded style
  const combo = await page.evaluate(async () => (await import('/src/image-engine/styles/colourCombinations.ts')).COLOUR_COMBINATIONS[0]);
  await toStep(page, 3);
  const btn = page.getByTestId(`combo-${combo.id}`);
  await expect(btn).toBeEnabled();
  await btn.click();
  await expect.poll(async () => (await state(page)).scheme?.id ?? null, { timeout: 30_000 }).toBe(combo.id);
  await page.waitForTimeout(1000);
  const after = await state(page);
  expect(f.calls, 'no writer call for a colour change').toBe(1);
  expect(after.style, 'the uploaded style stays the style in use').toBe(st.name);
  expect(after.source).toBe(st.name);
  expect(after.route).toBe('designed');
  expect(after.layouts).toEqual(before.layouts);
  expect(after.bg0, 'the slides are drawn in the new colours').not.toBe(before.bg0);
  expectGoodDeck(after, 'after the colour set');
});

test('CB3 the uploaded style on the page: a colour set keeps it; a new upload starts with its own colours', async ({ page }) => {
  await fakeWriter(page);
  await page.goto('/images/carousel');
  // a colour set chosen on a built-in style first
  await toStep(page, 3);
  const combo = await page.evaluate(async () => (await import('/src/image-engine/styles/colourCombinations.ts')).COLOUR_COMBINATIONS[1]);
  await page.getByTestId(`combo-${combo.id}`).click();
  await expect.poll(async () => (await state(page)).scheme?.id ?? null).toBe(combo.id);
  // the uploaded style is picked: it starts with its own colours
  const st = await readStyle(page, { save: false });
  await styleButton(page, 'Reference').click();
  await expect.poll(async () => (await state(page)).style).toBe(st.name);
  expect((await state(page)).scheme, 'an uploaded style starts with its own colours').toBe(null);
  // a colour set keeps the uploaded style in use
  const btn = page.getByTestId(`combo-${combo.id}`);
  await expect(btn).toBeEnabled();
  await btn.click();
  await expect.poll(async () => (await state(page)).scheme?.id ?? null).toBe(combo.id);
  const s = await state(page);
  expect(s.style).toBe('mine-reference-active');
  // and the colours reach the pack the layout library draws with
  const pal = await page.evaluate(async () => {
    const SP: any = await import('/src/carousel/stylePacks.ts');
    return { own: SP.uploadedPackFor('mine-reference-active', null).palette.bg, now: SP.uploadedPackFor('mine-reference-active').palette.bg };
  });
  expect(pal.own).toBe('#100B0A');
  expect(pal.now).not.toBe(pal.own);
});

test('CB4 only a pack read from reference slides is a saved upload: a template pack, a recipe and the rule switched off keep the template route', async ({ page }) => {
  await page.goto('/images/carousel');
  const st = await readStyle(page, { save: true });
  const r = await page.evaluate(async (name) => {
    const D: any = await import('/src/carousel/designed.ts');
    const SP: any = await import('/src/carousel/stylePacks.ts');
    const P: any = await import('/src/carousel/presets.ts');
    const T: any = await import('/src/reference/templates.ts');
    const B: any = await import('/src/reference/blank.ts');
    const RP: any = await import('/src/reference/pack.ts');
    const C: any = await import('/src/carousel/render.ts');
    const A = 'mine-reference-active';
    // a basic pack (a built-in style's colours and fonts) saved as Mine, and a style with no pack
    const basicPack = RP.packFromStyle(C.styleByName('editorial-collage').spec);
    const basic = await T.saveTemplate({ name: 'Basic copy', target: 'carousel', spec: { ...B.blankStyle(), name: T.styleNameFor('Basic copy'), title: 'Basic copy' }, preview: '', pack: basicPack });
    const recipe = await T.saveTemplate({ name: 'Recipe', target: 'carousel', spec: { ...B.blankStyle(), name: T.styleNameFor('Recipe'), title: 'Recipe' }, preview: '' });
    const route = (n: string) => { const pack = SP.savedUploadPack(n); return D.chooseRoute({ style: n, activeStyle: A, pack, saved: !!pack, presetPack: P.presetPackFor(n), format: 'carousel' }); };
    const out: any = { saved: route(name), basic: route(basic.spec.name), recipe: route(recipe.spec.name), quick: D.chooseRoute({ style: name, activeStyle: A, pack: SP.savedUploadPack(name), saved: true, mode: 'quick' }).route, presetMine: P.presetPackFor(name) };
    SP.savedStyleRule.on = false;
    try { out.off = route(name); } finally { SP.savedStyleRule.on = true; }
    return out;
  }, st.name);
  expect(r.saved.route).toBe('designed');
  expect(r.basic).toEqual({ route: 'pack', reason: expect.stringMatching(/No reference style is active/) });
  expect(r.recipe.route).toBe('pack');
  expect(r.quick, 'Quick still fills the templates').toBe('pack');
  expect(r.presetMine, 'a Mine style is never a preset').toBe(null);
  expect(r.off, 'the rule switched off: the old route').toEqual({ route: 'pack', reason: expect.stringMatching(/No reference style is active/) });
});
