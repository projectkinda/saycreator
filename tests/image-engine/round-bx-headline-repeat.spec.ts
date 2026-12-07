// Round BX fix 3: a headline that is a piece of the one-sentence text under it (photo-cover's "A bat suit under a full moon" over "Also in the dump: a bat suit under a full moon, and one TV
// smile.") said those words twice. The sentence is now shown once, in its own order: the headline is the sentence up to the end of the headline's words and the text keeps the rest, both
// copied from the writer's sentence. Nothing changes when the text is more than one sentence, when the headline is not one run of it, when nothing would be left under it, when the layout's
// limits would break or a highlight would leave the headline. Through the app path the change is a plain note and every sentence of the text stays on the slides. FAKE writer: no model call.
import { expect, test } from '@playwright/test';

test.setTimeout(4 * 60_000);
const SENT = 'Also in the dump: a bat suit under a full moon, and one TV smile.';

test('BX2 a headline inside the sentence under it: the sentence shown once, in order; the cases that must not change', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async (SENT) => {
    const HR: any = await import('/src/carousel/headlineRepeat.ts');
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const one = (layout: string, fields: any, accents: string[] = []) => HR.splitRepeatedHeadlines([{ layout, fields, accents }]);
    const real = one('photo-cover', { headline: 'A bat suit under a full moon', intro: SENT }, ['full moon']);
    const f = real.specs[0].fields;
    return {
      real: { headline: f.headline, intro: f.intro, changed: real.changed.length, words: SC.wordsOfText(`${f.headline} ${f.intro}`), sentence: SC.wordsOfText(SENT) },
      // the headline at the start of the sentence: the rest stays under it
      atStart: one('headline-body-image', { headline: 'Spotify says my audio twin', body: 'Spotify says my audio twin lives close to Brussels.' }).specs[0].fields,
      // must not change
      twoSentences: one('photo-cover', { headline: 'A bat suit under a full moon', intro: 'A bat suit under a full moon. And one TV smile.' }).changed.length,
      notARun: one('photo-cover', { headline: 'A bat suit and a moon', intro: SENT }).changed.length,
      nothingLeft: one('photo-cover', { headline: 'one TV smile', intro: 'Also one TV smile.' }).changed.length,
      oneWord: one('photo-cover', { headline: 'Moon', intro: 'A full moon over the bay.' }).changed.length,
      // photo-cover's headline holds 60 characters: the sentence start would be longer
      tooLong: one('photo-cover', { headline: 'a bat suit under a full moon', intro: 'Also in the big messy unsorted camera roll dump of this year: a bat suit under a full moon, and a smile.' }).changed.length,
      closing: one('cta-button', { headline: 'Tell me which one', sub: 'Then tell me which one you liked.', button: 'Comment' }).changed.length,
    };
  }, SENT);
  expect(r.real.changed).toBe(1);
  expect(r.real.headline).toBe('Also in the dump: a bat suit under a full moon');
  expect(r.real.intro).toBe('and one TV smile.');
  // every word of the sentence once, in its order
  expect(r.real.words).toEqual(r.real.sentence);
  expect(r.atStart).toEqual({ headline: 'Spotify says my audio twin', body: 'lives close to Brussels.' });
  expect(r.twoSentences).toBe(0);
  expect(r.notARun).toBe(0);
  expect(r.nothingLeft).toBe(0);
  expect(r.oneWord).toBe(0);
  expect(r.tooLong).toBe(0);
  expect(r.closing).toBe(0);
});

test('BX2b through the app path: the slide shows the sentence once, a plain note says so, no sentence of the text is lost', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async (SENT) => {
    const D: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const text = `2026 photo dump, but make it a music dump.\n\n${SENT}\n\nWhat was your number 1 song of 2026? Comment it.`;
    const slides = [
      { layout: 'lead-statement', fields: { lead: '2026 photo dump, but', headline: 'make it a music dump.' }, accents: ['music dump'] },
      { layout: 'photo-cover', fields: { headline: 'A bat suit under a full moon', intro: SENT }, accents: ['full moon'] },
      { layout: 'cta-button', fields: { headline: 'What was your number 1 song of 2026?', button: 'Comment it' }, accents: ['number 1 song'] },
    ];
    let calls = 0;
    const provider = { id: 'dev-cli', label: 'fake', async write() { calls++; return { text: JSON.stringify({ title: 'Dump', slides }), ms: 1 }; } };
    const look = { pack: PR.presetPackFor('editorial-collage', false), hasPhoto: false, images: [], brief: '', site: '' };
    const res = await D.designLibraryDeck({ text, slides: 3, tone: 'clear', format: 'carousel', styleChoice: 'editorial-collage', styles: [], keepEverySentence: true }, look, '@saycreator', provider, new AbortController().signal);
    const ids = Object.keys(res.designed.slides).sort((a, b) => Number(a) - Number(b));
    const texts = ids.map((id) => SC.visibleTextOf(res.designed.slides[id].built.layers));
    const two = texts[1].toLowerCase();
    return { calls, plan: res.designed.library.plan.specs[1], two, notes: res.designed.notes, twice: (two.match(/bat suit under a full moon/g) ?? []).length, missing: SC.sourceNotOnSlidesOf(text, texts).sentences };
  }, SENT);
  expect(r.calls).toBe(1);
  // (with no pictures a later pass may give the slide a text-only layout: the headline field is the sentence's start, the slide shows the rest after it)
  const f = r.plan.fields;
  expect(f.headline ?? f.heading, JSON.stringify(r.plan)).toBe('Also in the dump: a bat suit under a full moon');
  expect(r.two.indexOf('and one tv smile.'), r.two).toBeGreaterThan(r.two.indexOf('a full moon'));
  expect(r.twice).toBe(1);
  expect(r.missing).toEqual([]);
  expect(r.notes.some((n: string) => /slide 2: the headline "A bat suit under a full moon" repeated words of the sentence under it/.test(n)), JSON.stringify(r.notes)).toBe(true);
});
