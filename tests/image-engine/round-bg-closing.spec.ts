// Round BG: the closing broke the person's last sentence. The writer split "Save this for your next trip, then tell me which stop you'd pick first." over a two-button closing (the headline,
// the button "Save this", the button "Tell me which stop" and the line "you'd pick first" under it; "then" left out), and the Round AT rule (closingRepeat.ts) dropped the repeating "Save this"
// and made a one-button closing whose line is drawn ABOVE its button: "you'd pick first" read before "Tell me which stop" and "then" was gone. Now, with the person's text, a button and its
// line that are one clause of the text become that clause, copied exactly from the text ("then tell me which stop you'd pick first."), the button then only repeats the line's start and goes,
// and no change reads the sentence in a worse order than the slide did. When every word still cannot be kept, the closing's row in the report says which words are missing or out of order.
// FAKE writers and stand-in pictures: ZERO real model calls.
import { expect, test } from '@playwright/test';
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
const LAST = "Save this for your next trip, then tell me which stop you'd pick first.";
const HEAD = 'Save this for your next trip';
const CLAUSE = "then tell me which stop you'd pick first.";
const S = (layout: string, fields: Record<string, unknown>, accents: string[] = []) => ({ layout, fields, accents });
// the writer's closing of the real deck (report 10), and the closing as that report shows it
const PAIR = S('cta-pair', { headline: HEAD, button1: 'Save this', button2: 'Tell me which stop', line2: "you'd pick first" }, ['next trip']);
const SHOWN = S('cta-button', { headline: HEAD, button: 'Tell me which stop', sub: "you'd pick first" }, ['next trip']);
// the deck of report 10 (style-3, 9 slides, 5 photos: 4 portrait, 1 landscape); the pictures are stand-ins of the same sizes
const PLAN = { title: 'Portugal taught me about travelling slow', slides: [
  S('cover-sticker', { headline: '5 things Portugal taught me about travelling slow' }),
  S('photo-card', { headline: '1. Look up in Sintra', body: 'The yellow palace walls are loud, but the best moment is the small orange cone standing in the pool of light under the arch.', image: 'picture:p-kx12ttxfv' }),
  S('statement', { headline: 'Details beat landmarks.' }),
  S('split-half', { headline: '2. Say yes to the strange ride', body: "We crossed a river in a yellow 2CV with the doors open and the water splashing. Nothing on the plan, and it's the story everyone asks about.", image: 'picture:p-gce457x3v' }),
  S('headline-body-image', { headline: 'See the coast from the water', body: 'From a small boat the Algarve cliffs look twice as tall. Go early, when the golden rock glows against a soft blue sky.', num: '3', image: 'picture:p-q4lbk5x76' }),
  S('photo-full-caption', { headline: '4. Chase the last light in Porto', image: 'picture:p-er684nx9z' }),
  S('prose', { p1: 'At sunset the narrow street frames the river and the hills across it. Walk down to the water slowly and let the evening do the work.' }),
  S('split-half', { headline: '5. Peek into the hidden cave', body: 'Looking down into the cave at the green water and three little boats, I finally understood how big the coast really is.', image: 'picture:p-ilz16nxcx' }),
  PAIR,
] };
const SIZES: Record<string, [number, number]> = { 'p-kx12ttxfv': [1600, 2400], 'p-gce457x3v': [1600, 2400], 'p-q4lbk5x76': [1600, 2400], 'p-er684nx9z': [2400, 1600], 'p-ilz16nxcx': [1600, 2400] };

test('BG1 the closing rule with the text: the split clause comes back whole and in order ("then" included), nothing invented; the Round AT cases are unchanged; a worse order is refused', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async ({ TEXT, PAIR, SHOWN }) => {
    const C: any = await import('/src/carousel/closingRepeat.ts');
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const deck = (last: any) => [{ layout: 'statement', fields: { headline: 'Five tips' } }, { layout: 'statement', fields: { headline: 'A tip' } }, last];
    const one = (last: any, text?: string) => { const o = C.dedupeClosing(deck(last), text); return { last: o.specs[2], changed: o.changed }; };
    // the Round AT cases (AT5), without the text as before and with a text they come from
    const at = {
      button: { layout: 'cta-button', fields: { headline: 'Save this for your next shoot', button: 'Save this', sub: "then tell me which one you'll try first" }, accents: ['Save this'] },
      pair: { layout: 'cta-pair', fields: { headline: 'Save this for your next shoot', button1: 'Save this', button2: 'Tell me which one', line2: "then tell me which one you'll try first." }, accents: [] },
      half: { layout: 'cta-pair', fields: { headline: 'Back Quick Flip today', button1: 'Back it now', button2: 'See how it works', line2: 'See how it works in ten seconds.' }, accents: [] },
      none: { layout: 'cta-button', fields: { headline: 'Back Quick Flip today', button: 'Back it now', sub: 'Early backers save 30%.' }, accents: [] },
    };
    const atText: Record<string, string> = { button: "Save this for your next shoot, then tell me which one you'll try first.", pair: "Save this for your next shoot, then tell me which one you'll try first.", half: 'Back Quick Flip today. Back it now. See how it works in ten seconds.', none: 'Back Quick Flip today. Back it now. Early backers save 30%.' };
    const atCases = Object.fromEntries(Object.entries(at).map(([k, v]) => [k, { plain: one(v), withText: one(v, atText[k]) }]));
    // a line after a button in the text is never drawn above another button: the joined clause would read before "Book a call", so nothing changes
    const guardText = 'Back Quick Flip today. Book a call, then tell me which stop you would pick first.';
    const guard = one({ layout: 'cta-pair', fields: { headline: 'Back Quick Flip today', button1: 'Book a call', button2: 'Tell me which stop', line2: 'you would pick first' }, accents: [] }, guardText);
    // every word cannot be kept: the whole clause is 63 letters, over the 60 a card's caption holds, and the closing as it is reads the line before the button
    const longText = "Save this for your next trip, then tell me which stop along the whole coast you'd pick first.";
    const longSlide = { layout: 'cta-button', fields: { headline: 'Save this for your next trip', button: 'Tell me which stop', sub: "along the whole coast you'd pick first" }, accents: [] };
    const long = one(longSlide, longText);
    const drawn = (s: any) => (s.layout === 'statement-card' ? [s.fields.headline, s.fields.caption] : s.layout === 'cta-button' ? [s.fields.headline, s.fields.sub, s.fields.button] : []).filter(Boolean);
    const pair = one(PAIR, TEXT);
    const shown = one(SHOWN, TEXT);
    const allWords = new Set(SC.wordsOfText(TEXT));
    return {
      pair, shown, atCases, guard, long,
      pairDrawn: drawn(pair.last), shownDrawn: drawn(shown.last),
      pairPart: SC.sentencesInPartOf(TEXT, drawn(pair.last).join(' ')), pairMiss: SC.sourceNotOnSlidesOf(TEXT, [drawn(pair.last).join(' ')]).sentences,
      invented: SC.wordsOfText(drawn(pair.last).join(' ')).filter((w: string) => !allWords.has(w)),
      clause: C.clauseOf("Save this for your next trip, then tell me which stop you'd pick first.", 'Tell me which stop', "you'd pick first"),
      longPart: SC.sentencesInPartOf(longText, drawn(long.last).join(' ')), longNote: SC.sentencesInPartOf(longText, drawn(long.last).join(' ')).map(SC.inPartNote),
    };
  }, { TEXT, PAIR, SHOWN });
  // the writer's two-button closing: the line is the whole clause of the text, both buttons only repeated the words, so the closing is a card with the headline and that line
  expect(r.clause).toBe(CLAUSE);
  expect(r.pair.last).toMatchObject({ layout: 'statement-card', fields: { headline: HEAD, caption: CLAUSE } });
  expect(r.pair.changed).toEqual({ slide: 3, buttons: ['Save this', 'Tell me which stop'], to: 'statement-card', restored: ['then'] });
  // the closing as report 10 showed it gets the same answer
  expect(r.shown.last).toMatchObject({ layout: 'statement-card', fields: { headline: HEAD, caption: CLAUSE } });
  expect(r.shown.changed.restored).toEqual(['then']);
  // reading order: the slide reads the sentence as the text has it, "then" included, every word kept, nothing invented
  expect(r.pairDrawn).toEqual([HEAD, CLAUSE]);
  expect(r.shownDrawn).toEqual([HEAD, CLAUSE]);
  expect(r.pairDrawn.join(' ')).toContain('then tell me which stop');
  expect(r.pairPart).toEqual([]);
  expect(r.pairMiss).not.toContain(LAST);
  expect(r.invented).toEqual([]);
  // the Round AT cases behave the same with the text as without it
  for (const [k, c] of Object.entries(r.atCases) as [string, any][]) expect(c.withText, k).toEqual(c.plain);
  expect(r.atCases.button.plain.last).toMatchObject({ layout: 'statement-card', fields: { headline: 'Save this for your next shoot', caption: "then tell me which one you'll try first" } });
  expect(r.atCases.pair.plain.changed.buttons).toEqual(['Save this', 'Tell me which one']);
  expect(r.atCases.half.plain.last).toMatchObject({ layout: 'cta-button', fields: { headline: 'Back Quick Flip today', button: 'Back it now', sub: 'See how it works in ten seconds.' } });
  expect(r.atCases.none.plain.changed).toBeNull();
  // a worse order is refused: the slide stays as it is
  expect(r.guard.changed).toBeNull();
  expect(r.guard.last.layout).toBe('cta-pair');
  // a word that cannot be kept: nothing is changed, and the plain note names the words missing or out of order
  expect(r.long.changed).toBeNull();
  expect(r.longPart.length).toBe(1);
  expect(r.longPart[0].missing).toContain('then');
  expect(r.longNote[0]).toMatch(/^Your sentence "Save this for your next trip, then tell me which stop along the whole coast you'd pick first\." is not on this slide word for word: ".*then.*" are missing or out of the order of your text\.$/);
});

test('BG2 the real deck (report 10, stand-in pictures): slide 9 shows the last sentence whole and in order, one writer call, and the report notes say what the code did', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async ({ TEXT, PLAN, SIZES }) => {
    const DL: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const FA: any = await import('/src/reference/faithful.ts');
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    // stand-ins set AFTER the imports above (presets.ts loads the picture library, which sets its own resolver)
    const data: Record<string, string> = {};
    const pic = (i: number, w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = `hsl(${i * 70},40%,40%)`; g.fillRect(0, 0, w, h); g.fillStyle = '#ddd'; g.fillRect(w * 0.3, h * 0.35, w * 0.4, h * 0.3); return c.toDataURL('image/jpeg', 0.9); };
    const images = Object.entries(SIZES as Record<string, [number, number]>).map(([id, [w, h]], i) => { data[id] = pic(i, w, h); return { id, width: w, height: h, content: 'photo' }; });
    FA.setPictureResolver(async (ref: string) => data[ref.slice('picture:'.length).split('#')[0]] ?? null);
    for (const id of Object.keys(data)) if (!(await FA.resolvePictureRef(`picture:${id}`))) throw new Error(`stand-in ${id} cannot be read`);
    let calls = 0;
    const p = { id: 'fake', write: async () => { calls++; return { text: JSON.stringify(PLAN), ms: 5 }; } };
    const out = await DL.designLibraryDeck({ text: TEXT, slides: 9, tone: 'clear', format: 'carousel', keepEverySentence: true }, { pack: PR.presetPackFor('style-3', false, null), hasPhoto: true, images, site: '' }, '@saycreator', p, new AbortController().signal);
    const L = out.designed.library;
    const n = L.plan.specs.length;
    const texts = L.plan.specs.map((_: any, i: number) => SC.visibleTextOf(out.designed.slides[String(i)]?.built?.layers ?? []));
    return { calls, n, last: L.plan.specs[n - 1], drawn: SC.visibleTextsOf(out.designed.slides[String(n - 1)]?.built?.layers ?? []), built: !!out.designed.slides[String(n - 1)]?.built, miss: SC.sourceNotOnSlidesOf(TEXT, texts), part: SC.sentencesInPartOf(TEXT, texts[n - 1]), notes: L.codeAdjustments as string[] };
  }, { TEXT, PLAN, SIZES });
  expect(r.calls).toBe(1);
  expect(r.n).toBe(9);
  expect(r.built).toBe(true);
  expect(r.last).toMatchObject({ layout: 'statement-card', fields: { headline: HEAD, caption: CLAUSE } });
  // drawn in the order of the text: the headline, then the clause ("then" included)
  expect(r.drawn).toEqual([HEAD, CLAUSE]);
  expect(r.miss.sentences).not.toContain(LAST);
  expect(r.part).toEqual([]);
  expect(r.notes).toContain('slide 9: the buttons "Save this" and "Tell me which stop" only repeated the start of the words above or below, so they are shown once (the closing has no button now); every word is still on the slide.');
  expect(r.notes).toContain(`slide 9: the writer split your sentence between the button and the line under it and left out "then", so the code shows that part as one line in the order of your text, with every word: "${CLAUSE}"`);
});

// a closing whose words cannot all be kept (the whole clause is over a card caption's 60 letters): the report's row for the closing says which words are missing or out of order
const LONG = "Save this for your next trip, then tell me which stop along the whole coast you'd pick first.";
const LONG_TEXT = `Three habits for travelling slow

Walk more than you ride. Eat where the locals queue. Stay a second night in the town you like.

${LONG}`;
const LONG_PLAN = { title: 'Travelling slow', slides: [
  S('statement', { headline: 'Three habits for travelling slow' }),
  S('prose', { p1: 'Walk more than you ride. Eat where the locals queue. Stay a second night in the town you like.' }),
  S('cta-button', { headline: HEAD, button: 'Tell me which stop', sub: "along the whole coast you'd pick first" }),
] };
test('BG3 in the app: a closing word that cannot be kept is named on the closing\'s row of the report', async ({ page }) => {
  await page.route('**/__carousel/status', (r) => r.fulfill({ json: { available: true } }));
  await page.route('**/api/carousel/status', (r) => r.fulfill({ json: { available: false, reason: 'no key' } }));
  let calls = 0;
  const write = (r: any) => { calls += 1; return r.fulfill({ json: { text: JSON.stringify(LONG_PLAN), ms: 5 } }); };
  await page.route('**/__carousel/write', write);
  await page.route('**/api/carousel/write', write);
  await page.goto('/images/carousel');
  await page.getByLabel('Your text or topic').fill(LONG_TEXT);
  await toStep(page, 2);
  await page.getByTestId('options').getByRole('combobox').first().selectOption('3');
  await toStep(page, 3);
  await page.getByRole('list', { name: 'Styles' }).getByRole('button', { name: /Warm editorial collage/ }).first().click();
  await page.getByRole('button', { name: 'Make carousel', exact: true }).click();
  await expect(page.locator('.cr-film img')).toHaveCount(3, { timeout: 120_000 });
  await page.waitForTimeout(1500);
  expect(calls).toBe(1);
  const rp: any = await page.evaluate(async () => {
    const RP: any = await import('/src/reference/report.ts');
    const d = JSON.parse(localStorage.getItem('creator.carousel.project.v1') ?? '{}').project?.doc;
    return JSON.parse((await RP.buildReport({ doc: d, includeRefs: false, verdicts: {}, note: '' })).json);
  });
  const last = rp.slides[rp.slides.length - 1];
  expect(last.layout).toBe('cta-button');
  const note = last.notes.find((x: string) => x.startsWith('Your sentence'));
  expect(note, JSON.stringify(last.notes)).toBeTruthy();
  expect(note).toContain(`"${LONG}"`);
  expect(note).toMatch(/"then"/);
  expect(note).toMatch(/missing or out of the order of your text\.$/);
  // the other slides show their sentences whole: no such note there
  for (const s of rp.slides.slice(0, -1)) expect(s.notes.some((x: string) => x.startsWith('Your sentence'))).toBe(false);
});
