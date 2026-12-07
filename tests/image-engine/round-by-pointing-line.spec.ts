// Round BY fault 2: a sentence that points back to the one before it ("That's my 2026 in one number." after "I listened for 1,52,618 minutes this year.") goes under that sentence when the writer
// put it on another slide, under a different sentence. The hook the writer moved to the front stays there; a slide that has no free line for it keeps it where it is (a plain note says so); a
// slide with a picture is not turned into a statement; nothing moves when the two are already together. Through the app path: a note, one writer call, every sentence on the slides.
// FAKE writer: no model call.
import { expect, test } from '@playwright/test';

test.setTimeout(4 * 60_000);
const TEXT = '2026 photo dump, but make it a music dump.\n\nI listened for 1,52,618 minutes this year. That\'s my 2026 in one number.\n\nMy top genre was Tollywood.';
const HOOK = '2026 photo dump, but make it a music dump.';
const MIN = 'I listened for 1,52,618 minutes this year.';
const THAT = "That's my 2026 in one number.";

test('BY2 a pointing line goes back under its sentence; the cases that stay', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async ({ TEXT, HOOK, MIN, THAT }) => {
    const P: any = await import('/src/carousel/pointingLine.ts');
    const s = (layout: string, fields: any) => ({ layout, fields, accents: [] });
    const run = (specs: any[], text = TEXT) => { const o = P.keepPointingLines(specs, text); return { specs: o.specs.map((x: any) => ({ layout: x.layout, fields: x.fields })), moves: o.moves }; };
    return {
      // report (17): the minutes first, the hook with the pointing line under it
      real: run([s('statement', { headline: MIN }), s('split-text', { headline: HOOK, paragraph: THAT }), s('statement', { headline: 'My top genre was Tollywood.' })]),
      // report (16): the minutes first with the pointing line under it: nothing to do
      together: run([s('statement', { headline: MIN, caption: THAT }), s('lead-statement', { lead: '2026 photo dump, but', headline: 'make it a music dump.' })]),
      // the slide of the minutes has no free line (its caption is taken): the line stays, a note says so
      noRoom: run([s('statement', { headline: MIN, caption: 'Every single day.' }), s('split-text', { headline: HOOK, paragraph: THAT })]),
      // the slide it leaves holds a picture: it is not turned into a statement
      picture: run([s('statement', { headline: MIN }), s('split-half', { headline: HOOK, body: THAT, image: 'picture:p1#w=1000&h=1000&fx=0.5&fy=0.5&z=1&k=p' })]),
      // not a pointing word
      plain: run([s('statement', { headline: 'I ran today.' }), s('split-text', { headline: 'I rested.', paragraph: 'My legs were fine.' })], 'I ran today. My legs were fine.\n\nI rested.'),
      pointing: ["That's it.", 'This is it.', 'It was good.', 'Those were days.', 'Thanks a lot.', 'Thinking of it.'].map((x) => P.POINTING.test(x)),
    };
  }, { TEXT, HOOK, MIN, THAT });
  expect(r.real.moves).toEqual([{ sentence: THAT, before: MIN, from: 2, to: 1, field: 'caption' }]);
  expect(r.real.specs[0].fields).toEqual({ headline: MIN, caption: THAT });
  // the hook stays on slide 2, a headline alone: a statement card (a statement would repeat its neighbours)
  expect(r.real.specs[1]).toEqual({ layout: 'statement-card', fields: { headline: HOOK } });
  expect(r.together.moves).toEqual([]);
  expect(r.noRoom.moves.length).toBe(1);
  expect(r.noRoom.moves[0].to).toBe(null);
  expect(r.noRoom.specs[1].fields.paragraph).toBe(THAT);
  expect(r.picture.moves[0].to).toBe(null);
  expect(r.picture.specs[1].fields.body).toBe(THAT);
  expect(r.plain.moves).toEqual([]);
  expect(r.pointing).toEqual([true, true, true, true, false, false]);
});

test('BY2b through the app path: the line under the minutes, a plain note, one writer call, no sentence lost', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async ({ TEXT, HOOK, MIN, THAT }) => {
    const D: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const slides = [
      { layout: 'statement', fields: { headline: MIN }, accents: ['1,52,618 minutes'] },
      { layout: 'split-text', fields: { headline: HOOK, paragraph: THAT }, accents: ['music dump'] },
      { layout: 'statement', fields: { headline: 'My top genre was Tollywood.' }, accents: ['Tollywood'] },
    ];
    let calls = 0;
    const provider = { id: 'dev-cli', label: 'fake', async write() { calls++; return { text: JSON.stringify({ title: 'Dump', slides }), ms: 1 }; } };
    const look = { pack: PR.presetPackFor('editorial-collage', false), hasPhoto: false, images: [], brief: '', site: '' };
    const res = await D.designLibraryDeck({ text: TEXT, slides: 3, tone: 'clear', format: 'carousel', styleChoice: 'editorial-collage', styles: [], keepEverySentence: true }, look, '@saycreator', provider, new AbortController().signal);
    const ids = Object.keys(res.designed.slides).sort((a, b) => Number(a) - Number(b));
    const texts = ids.map((id) => SC.visibleTextOf(res.designed.slides[id].built.layers));
    return { calls, texts, notes: res.designed.notes, missing: SC.sourceNotOnSlidesOf(TEXT, texts).sentences };
  }, { TEXT, HOOK, MIN, THAT });
  expect(r.calls).toBe(1);
  const one = r.texts[0].toLowerCase();
  expect(one).toContain('1,52,618 minutes');
  expect(one).toContain("that's my 2026 in one number.");
  expect(r.texts[1].toLowerCase()).not.toContain("that's my 2026");
  expect(r.missing).toEqual([]);
  expect(r.notes.some((n: string) => /slide 2: "That's my 2026 in one number\." points back to the sentence before it in your text \("I listened for 1,52,618 minutes this year\."\), which is on slide 1/.test(n)), JSON.stringify(r.notes)).toBe(true);
});
