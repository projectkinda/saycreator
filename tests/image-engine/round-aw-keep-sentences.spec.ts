// Round AW part 1: with "Keep every sentence" on, a sentence the writer cut short (its trailing clause dropped: the prompt allows it) goes back whole, copied from the text, when the slide
// still fits (its layout's field limits and a real draw in its place: the margins, the field bottom, title 48 / body 44 / chrome 36); otherwise the slide moves to a layout that shows every
// word and keeps its picture; with none, the shortened words stay and the notes, the report and the line under the slide count say so. The first answer is checked the way a retry is, and
// a retry gets the same check. The report's copy of the saved record names the switch keepEverySentenceAsked. A closing caption is cut only when it cannot fit, and always noted.
// The deck is a real one (a travel post, 5 tips, 5 photos, style-3) whose first answer cut two sentences. FAKE writers: ZERO real model calls.
import { expect, test, type Page, type Route } from '@playwright/test';
import { toStep } from './ui';

test.setTimeout(4 * 60_000);
test.use({ viewport: { width: 1280, height: 900 } });

const TEXT = `5 things Portugal taught me about travelling slow

1. Look up in Sintra
The yellow palace walls are loud, but the best moment is the small orange cone standing in the pool of light under the arch. Details beat landmarks.

2. Say yes to the strange ride
We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan, and it's the story everyone asks about.

3. See the coast from the water
From a small boat the Algarve cliffs look twice as tall. Go early, when the golden rock glows against a soft blue sky.

4. Chase the last light in Porto
At sunset the narrow street frames the river and the hills across it. Walk down to the water slowly and let the evening do the work.

5. Peek into the hidden cave
Looking down into the cave at the green water and three little boats, I finally understood how big the coast really is.

Save this for your next trip, then tell me which stop you'd pick first.`;
const CUT4 = "Nothing on the plan, and it's the story everyone asks about.";
const CUT6 = 'Walk down to the water slowly and let the evening do the work.';
const S = (layout: string, fields: Record<string, unknown>, picture?: number) => ({ layout, fields, accents: [] as string[], ...(picture ? { picture } : {}) });
// the writer's first answer of the real deck (before the code's passes): slide 4 and slide 6 end their sentences early
const FIRST = { title: 'Travelling slow in Portugal', slides: [
  S('statement', { kicker: '5 things', headline: 'Portugal taught me about travelling slow' }),
  S('split-half', { headline: 'Look up in Sintra', body: 'The yellow palace walls are loud, but the best moment is the small orange cone standing in the pool of light under the arch.' }, 5),
  S('statement', { headline: 'Details beat landmarks.' }),
  S('headline-body-image', { num: '2', headline: 'Say yes to the strange ride', body: 'We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan.' }, 1),
  S('split-half', { headline: 'See the coast from the water', body: 'From a small boat the Algarve cliffs look twice as tall. Go early, when the golden rock glows against a soft blue sky.' }, 2),
  S('photo-cover', { headline: 'Chase the last light in Porto', intro: 'At sunset the narrow street frames the river and the hills across it. Walk down to the water slowly.' }, 3),
  S('headline-body-image', { num: '5', headline: 'Peek into the hidden cave', body: 'Looking down into the cave at the green water and three little boats, I finally understood how big the coast really is.' }, 4),
  S('cta-pair', { headline: 'Save this for your next trip', button1: 'Save this', button2: 'Tell me which stop', line2: "Then tell me which stop you'd pick first." }),
] };
// the five photos of the deck (4 portrait, 1 landscape), in upload order
const IMAGES = [['p1', 1600, 2400, 'yellow car crossing rushing river'], ['p2', 1600, 2400, 'golden rock cliffs over calm sea'], ['p3', 2400, 1600, 'old town street leading to river'], ['p4', 1600, 2400, 'boats in green sea cave'], ['p5', 1600, 2400, 'yellow building with stone archway']].map(([id, width, height, label]) => ({ id, width, height, label, content: 'photo' }));

/** Runs the deck code with a fake writer: `answers` in order (the first answer, then the retry). */
async function deck(page: Page, o: { text?: string; answers: unknown[]; keep?: boolean; pictures?: boolean }) {
  await page.goto('/images/carousel');
  return page.evaluate(async ({ text, answers, keep, images }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const prompts: string[] = [];
    const p = { id: 'fake', write: async (prompt: string) => { prompts.push(prompt); return { text: JSON.stringify(answers[Math.min(prompts.length, answers.length) - 1]), ms: 5 }; } };
    const out = await DL.designLibraryDeck({ text, slides: 7, tone: 'clear', format: 'carousel', keepEverySentence: keep }, { pack: PR.presetPackFor('style-3', false, null), hasPhoto: !!images, ...(images ? { images } : {}), site: '' }, '', p, new AbortController().signal);
    const lib = out.designed.library;
    const texts = lib.plan.specs.map((_: any, i: number) => SC.visibleTextOf(out.designed.slides[String(i)]?.built?.layers ?? []));
    return { calls: prompts.length, layouts: lib.layouts, specs: lib.plan.specs, rows: lib.sentenceRestore ?? [], notes: lib.codeAdjustments as string[], allNotes: out.designed.notes as string[], texts, miss: SC.sourceNotOnSlidesOf(text, texts), drawn: lib.plan.specs.map((_: any, i: number) => !!out.designed.slides[String(i)]?.built) };
  }, { text: o.text ?? TEXT, answers: o.answers, keep: o.keep !== false, images: o.pictures === false ? null : IMAGES });
}
const norm = (t: string) => t.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ');

test('AW1 the real deck: both cut sentences are back whole (slide 4 in place, slide 6 on a layout with room and its photo), the notes say so, one writer call', async ({ page }) => {
  const r: any = await deck(page, { answers: [FIRST] });
  expect(r.calls).toBe(1);
  expect(r.miss.count, r.miss.sentences.join(' | ')).toBe(0);
  // slide 4: the sentence word for word, in the writer's layout
  expect(r.layouts[3]).toBe('headline-body-image');
  expect(String(r.specs[3].fields.body)).toBe('We crossed a river in a yellow 2CV with the doors open and the water splashing. ' + CUT4);
  expect(norm(r.texts[3])).toContain(norm(CUT4));
  // slide 6: photo-cover holds 110 letters, the whole intro is 132: the slide moved to a layout that shows every word, with its photo
  expect(r.layouts[5]).not.toBe('photo-cover');
  expect(norm(r.texts[5])).toContain(norm(CUT6));
  expect(norm(r.texts[5])).toContain(norm('At sunset the narrow street frames the river and the hills across it.'));
  expect(Object.values(r.specs[5].fields).some((v: any) => String(v).startsWith('picture:p3')), 'slide 6 keeps its photo').toBe(true);
  expect(r.drawn.every(Boolean)).toBe(true);
  expect(r.rows).toEqual([
    { slide: 4, sentence: CUT4, shown: 'Nothing on the plan.', result: 'restored', layout: 'headline-body-image' },
    { slide: 6, sentence: CUT6, shown: 'Walk down to the water slowly.', result: 'moved', layout: 'photo-cover', to: r.layouts[5] },
  ]);
  expect(r.notes).toContain(`slide 4: the writer cut the end of the sentence "${CUT4}" (the slide showed "Nothing on the plan."); the code put the whole sentence back from your text, and it fits on the slide.`);
  expect(r.notes).toContain(`slide 6: the writer cut the end of the sentence "${CUT6}" (the slide showed "Walk down to the water slowly."); the whole sentence does not fit "photo-cover", so the code put it back and moved the slide to "${r.layouts[5]}", which shows every word.`);
});

// a sentence too long for any layout (over prose's 300 letters), cut by the writer at its first comma
const LONG = 'Pack your bag light, because every extra bag you carry through a narrow old town turns a slow walk into a chore, keeps you from taking the small ferry or the night bus when the plan changes, makes every hill and staircase feel twice as steep, and leaves you standing guard over your luggage at every cafe instead of watching the light move across the square.';
const TEXT2 = `Three things I learned on the road\n\n${LONG}\n\nDetails beat landmarks.\n\nSay yes to the strange ride.`;
const KEPT = { title: 'On the road', slides: [
  S('statement', { headline: 'Three things I learned on the road' }),
  S('statement', { headline: 'Pack your bag light.' }),
  S('statement-card', { headline: 'Details beat landmarks.' }),
  S('prose', { p1: 'Say yes to the strange ride.' }),
] };
test('AW2 a cut sentence that fits no layout: the slide keeps the shortened words, and the notes, the row and the line under the slide count say so plainly', async ({ page }) => {
  expect(LONG.length).toBeGreaterThan(300);
  const r: any = await deck(page, { text: TEXT2, answers: [KEPT], pictures: false });
  expect(r.calls).toBe(1);
  expect(r.rows).toEqual([{ slide: 2, sentence: LONG, shown: 'Pack your bag light.', result: 'kept', layout: 'statement' }]);
  expect(String(r.specs[1].fields.headline)).toBe('Pack your bag light.');
  expect(r.miss.sentences).toEqual([LONG]);
  expect(r.notes).toContain(`slide 2: the writer cut the end of the sentence "${LONG}" (the slide showed "Pack your bag light."); the whole sentence does not fit this slide or any layout that keeps its words and its picture, so the slide keeps the shortened words and the sentence is listed under the slide count.`);
  // the UI lines (pure): tried and kept; a deck made before this round (nothing tried); put back
  const lines: any = await page.evaluate(async () => {
    const SR: any = await import('/src/carousel/sentenceRestore.ts');
    const PS: any = await import('/src/carousel/photoSlides.ts');
    return {
      kept: SR.restoreLine([], [{ slide: 2, tried: true }]),
      untried: SR.restoreLine([], [{ slide: 4, tried: false }, { slide: 6, tried: false }]),
      back: SR.restoreLine([{ slide: 4, moved: false }, { slide: 6, moved: true }], []),
      none: SR.restoreLine([], []),
      countUntried: PS.slideCountLine({ asked: 7, total: 8, photo: 0, keep: true, missing: 2, cutShort: 2 }),
      countMixed: PS.slideCountLine({ asked: 7, total: 8, photo: 0, keep: true, missing: 3, cutShort: 1 }),
      countTried: PS.slideCountLine({ asked: 7, total: 8, photo: 0, keep: true, missing: 2, cutShort: 0 }),
    };
  });
  expect(lines.kept).toBe('1 sentence the writer cut short does not fit whole on slide 2 or on another layout, so the shortened words are kept; the whole sentence is listed below.');
  expect(lines.untried).toBe('2 sentences were cut short by the writer on slides 4 and 6; the whole sentences are listed below.');
  expect(lines.back).toBe('2 sentences the writer had cut short were put back whole from your text (slides 4 and 6). Slide 6 uses another layout so every word fits.');
  expect(lines.none).toBeNull();
  // the slide-count line no longer says "did not fit" for a sentence that was cut short and never tried
  expect(lines.countUntried).toBe('Your text needed 8 slides instead of 7, but 2 sentences were cut short by the writer; they are listed below.');
  expect(lines.countMixed).toBe('Your text needed 8 slides instead of 7, but 3 sentences are not whole on any slide (1 cut short by the writer); they are listed below.');
  expect(lines.countTried).toBe('Your text needed 8 slides instead of 7, but 2 sentences still did not fit; they are listed below.');
});

test('AW3 with "Keep every sentence" off nothing is put back: the two cuts stay, no row, no note', async ({ page }) => {
  const r: any = await deck(page, { answers: [FIRST], keep: false });
  expect(r.rows).toEqual([]);
  expect(r.miss.sentences).toEqual([CUT4, CUT6]);
  expect(r.notes.filter((n: string) => n.includes('the writer cut the end'))).toEqual([]);
  expect(String(r.specs[3].fields.body)).toMatch(/Nothing on the plan\.$/);
});

test('AW4 the retry gets the same check: a redone slide whose answer cuts the sentence short gets it back; a redone slide that loses a sentence its slide showed is refused', async ({ page }) => {
  // slide 4 comes in an unknown layout, so the code asks the writer again for it; the second answer cuts the same sentence short
  const first = structuredClone(FIRST);
  first.slides[3] = S('photo-wall', { headline: 'Say yes to the strange ride', body: 'We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan.' });
  const second = { slides: { 4: S('prose', { heading: 'Say yes to the strange ride', p1: 'We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan.' }) } };
  const r: any = await deck(page, { answers: [first, second] });
  expect(r.calls).toBe(2);
  expect(r.layouts[3]).toBe('prose');
  expect(String(r.specs[3].fields.p1)).toBe('We crossed a river in a yellow 2CV with the doors open and the water splashing. ' + CUT4);
  expect(r.rows.find((x: any) => x.slide === 4)).toEqual({ slide: 4, sentence: CUT4, shown: 'Nothing on the plan.', result: 'restored', layout: 'prose' });
  expect(r.miss.count, r.miss.sentences.join(' | ')).toBe(0);
  // the guard: a redone slide may not lose a sentence the slide it replaces showed whole
  const g: any = await page.evaluate(async (TEXT) => {
    const G: any = await import('/src/carousel/retryGuard.ts');
    const whole = { headline: 'Say yes to the strange ride', body: "We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan, and it's the story everyone asks about." };
    return G.retryKeepsWords(whole, { headline: 'Say yes to the strange ride', paragraph: 'We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan.' }, TEXT, true);
  }, TEXT);
  expect(g.ok).toBe(false);
  expect(g.why).toContain('"Nothing on the plan, and it\'s the story everyone asks about."'.slice(0, 40));
});

// the same deck as the app makes it with no photos (text layouts only), so the first answer is used as it is: slide 4 (prose) and slide 7 (a card) end their sentences early
const FIRST_TEXT = { title: 'Travelling slow in Portugal', slides: [
  FIRST.slides[0],
  S('headline-card', { headline: 'Look up in Sintra', card: 'The yellow palace walls are loud, but the best moment is the small orange cone standing in the pool of light under the arch.' }),
  FIRST.slides[2],
  S('prose', { num: '2', heading: 'Say yes to the strange ride', p1: 'We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan.' }),
  S('split-text', { headline: 'See the coast from the water', paragraph: 'From a small boat the Algarve cliffs look twice as tall.' }),
  S('statement-card', { headline: 'Go early, when the golden rock glows against a soft blue sky.' }),
  S('headline-card', { headline: 'Chase the last light in Porto', card: 'At sunset the narrow street frames the river and the hills across it. Walk down to the water slowly.' }),
  S('prose', { num: '5', heading: 'Peek into the hidden cave', p1: 'Looking down into the cave at the green water and three little boats, I finally understood how big the coast really is.' }),
  FIRST.slides[7],
] };
test('AW5 in the app: the line under the slide count says what was put back, and the report says the same true thing in both places (keepEverySentenceAsked)', async ({ page }) => {
  await page.route('**/__carousel/status', (r) => r.fulfill({ json: { available: true } }));
  await page.route('**/api/carousel/status', (r) => r.fulfill({ json: { available: false, reason: 'no key' } }));
  let calls = 0;
  const write = (r: Route) => { calls += 1; return r.fulfill({ json: { text: JSON.stringify(FIRST_TEXT), ms: 5 } }); };
  await page.route('**/__carousel/write', write);
  await page.route('**/api/carousel/write', write);
  await page.goto('/images/carousel');
  await page.getByLabel('Your text or topic').fill(TEXT);
  await toStep(page, 2);
  await page.getByTestId('options').getByRole('combobox').first().selectOption('7');
  await expect(page.getByTestId('keep-sentences-switch')).toBeChecked();
  await toStep(page, 3);
  await page.getByRole('list', { name: 'Styles' }).getByRole('button', { name: /Warm editorial collage/ }).first().click();
  await page.getByRole('button', { name: 'Make carousel', exact: true }).click();
  await expect(page.locator('.cr-film img')).toHaveCount(9, { timeout: 120_000 });
  await page.waitForTimeout(1500);
  expect(calls).toBe(1);
  await expect(page.getByTestId('restore-line')).toHaveText('2 sentences the writer had cut short were put back whole from your text (slides 4 and 7).');
  await expect(page.getByTestId('slide-count-line')).toHaveText('Your text needed 9 slides instead of 7 so no sentence is lost.');
  await expect(page.getByTestId('not-on-slides')).toHaveCount(0);
  const rp: any = await page.evaluate(async () => {
    const RP: any = await import('/src/reference/report.ts');
    const d = JSON.parse(localStorage.getItem('creator.carousel.project.v1') ?? '{}').project?.doc;
    return JSON.parse((await RP.buildReport({ doc: d, includeRefs: false, verdicts: {}, note: '' })).json);
  });
  expect(rp.sourceNotOnSlides.count).toBe(0);
  expect(rp.keepEverySentence).toBe(true);
  expect(rp.keepEverySentenceAsked).toBe(true);
  expect(rp.designed.library.keepEverySentenceAsked).toBe(true);
  expect('keepEverySentence' in rp.designed.library, 'no field name carries two values').toBe(false);
  expect(rp.designed.library.sentenceRestore.map((x: any) => [x.slide, x.result])).toEqual([[4, 'restored'], [7, 'restored']]);
  // the saved deck itself keeps its field (the app reads it)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('creator.carousel.project.v1') ?? '{}').project?.doc?.designed?.library?.keepEverySentence);
  expect(saved).toBe(true);
});

test('AW6 a closing that loses its button: the line under it is the caption whole when it fits, cut at a word with "…" only when it cannot, and noted both ways', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const fits = "Then tell me which stop you'd pick first.";
    const long = 'Then tell me which stop you would pick first and which one you would happily skip next time.';
    const mk = (sub: string) => [{ layout: 'cta-button', fields: { headline: 'Save this for your next trip', button: 'Click here now please?', sub }, accents: [] }];
    const a = DL.dropBadButtons(mk(fits));
    const b = DL.dropBadButtons(mk(long));
    return { a: { fields: a.specs[0].fields, layout: a.specs[0].layout, notes: a.trims.map(DL.trimNote) }, b: { fields: b.specs[0].fields, notes: b.trims.map(DL.trimNote) }, long };
  });
  expect(r.a.layout).toBe('statement-card');
  expect(r.a.fields.caption).toBe("Then tell me which stop you'd pick first.");
  expect(r.a.notes).toContain(`slide 1: the line under the closing headline, "Then tell me which stop you'd pick first.", is now the card's caption, whole: nothing of it was cut.`);
  expect(r.long.length).toBeGreaterThan(60);
  expect(r.b.fields.caption).toBe('Then tell me which stop you would pick…');
  expect(r.b.notes).toContain(`slide 1: the line under the closing headline, "${r.long}", is ${r.long.length} letters, longer than the 60 a card's caption holds, so it is shown cut at a word: "Then tell me which stop you would pick…" (the words after it are not on the slide).`);
  // every note of a closing that loses its button says what became of it: the button note is still there
  expect(r.b.notes.some((n: string) => n.includes('is not an action phrase'))).toBe(true);
});
