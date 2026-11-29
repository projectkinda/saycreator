// Round AS: "Pick for me" varies with the text. The default tone, untouched, gave the 6 presets that list "clear" a 3-point head start (only they could win), and Warm editorial collage
// counted "i", "my", "we", "our" and "me" as topic words, so a first-person post went to it. Now a tone counts only when the person chose one (chosenTone), and those pronouns are no longer
// its keywords. The pick is still the same for the same text. Code only: no model call.
import { expect, test } from '@playwright/test';

const DIARY = 'Sunday, slow and unplanned. I woke without an alarm and made coffee in my small moka pot. We walked to the market, then I called my sister. Our dinner was soup and a candle. Tell me how your week went.';

test('style-pick-variety: the default tone gives no tone points, a chosen tone keeps +3, a first-person post does not auto-win editorial-collage, the same text gets the same style', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async (DIARY) => {
    const PS: any = await import('/src/carousel/pickStyle.ts');
    const R: any = await import('/src/carousel/render.ts');
    const T: any = await import('/src/reference/templates.ts');
    const D: any = await import('/src/carousel/doc.ts');
    const styles = R.carouselStyles().filter((x: any) => !T.isUserStyle(x.spec.name));
    const score = (p: any, name: string) => p.scores.find((s: any) => s.name === name);
    const text = 'A plain note about a garden.';
    const untouched = PS.pickStyle({ text, tone: D.chosenTone(D.DEFAULT_OPTIONS), slideTypes: [], styles });
    const clearChosen = PS.pickStyle({ text, tone: D.chosenTone({ tone: 'clear', toneChosen: true }), slideTypes: [], styles });
    const bold = PS.pickStyle({ text, tone: D.chosenTone({ tone: 'bold' }), slideTypes: [], styles });
    const diary = PS.pickStyle({ text: DIARY, tone: D.chosenTone(D.DEFAULT_OPTIONS), slideTypes: [], styles });
    const again = PS.pickStyle({ text: DIARY, tone: D.chosenTone(D.DEFAULT_OPTIONS), slideTypes: [], styles });
    return {
      count: styles.length,
      tones: { untouched: D.chosenTone(D.DEFAULT_OPTIONS), saved: D.chosenTone({ tone: 'clear' }), clicked: D.chosenTone({ tone: 'clear', toneChosen: true }), bold: D.chosenTone({ tone: 'bold' }) },
      untouchedMax: Math.max(...untouched.scores.map((s: any) => s.score)),
      untouchedReasons: untouched.scores.flatMap((s: any) => s.reasons),
      clearEditorial: score(clearChosen, 'editorial-collage'),
      clearHotFlat: score(clearChosen, 'hot-flat').score,
      boldHotFlat: score(bold, 'hot-flat'),
      diary: { name: diary.name, editorial: score(diary, 'editorial-collage') },
      again: again.name,
      keywords: styles.find((s: any) => s.spec.name === 'editorial-collage').spec.suits.keywords,
    };
  }, DIARY);
  expect(r.count).toBe(15);
  // how "chosen" is told: a tone other than the default, or a click on a tone (toneChosen); the default untouched (or saved with no click) is not a choice
  expect(r.tones).toEqual({ untouched: null, saved: null, clicked: 'clear', bold: 'bold' });
  // the default tone: no style gets tone points
  expect(r.untouchedMax).toBe(0);
  expect(r.untouchedReasons.join(' ')).not.toMatch(/tone/);
  // a chosen tone: +3 for the styles that list it, none for the others
  expect(r.clearEditorial.score).toBe(3);
  expect(r.clearEditorial.reasons).toContain('it suits a clear tone');
  expect(r.clearHotFlat).toBe(0);
  expect(r.boldHotFlat.score).toBe(3);
  // a first-person post: the pronouns are not topic words any more
  expect(r.keywords).not.toEqual(expect.arrayContaining(['i']));
  for (const w of ['i', 'my', 'we', 'our', 'me']) expect(r.keywords).not.toContain(w);
  expect(r.diary.editorial.reasons.join(' ')).not.toMatch(/\b(i|my|we|our|me)\b,|\((i|my|we|our|me)[,)]/);
  expect(r.diary.name).not.toBe('editorial-collage');
  // the same text: the same style
  expect(r.again).toBe(r.diary.name);
});

test('style-pick-variety: clicking a tone in the Style step marks it chosen, even the default "Clear"', async ({ page }) => {
  await page.goto('/images/carousel');
  await page.getByLabel('Your text or topic').fill('A plain note about a garden.');
  await page.locator('.cr-wiz-steps button').nth(2).click();
  const opts = () => page.evaluate(() => JSON.parse(localStorage.getItem('creator.carousel.project.v1') ?? '{}').project?.doc?.options ?? null);
  expect((await opts())?.toneChosen).toBeFalsy();
  await page.getByRole('group', { name: 'Tone' }).getByRole('button', { name: 'Clear' }).click();
  await expect.poll(async () => (await opts())?.toneChosen).toBe(true);
  expect((await opts()).tone).toBe('clear');
  await expect(page.getByText('Pick for me chooses a style that suits your text and tone. Or choose one yourself.')).toBeVisible();
});
