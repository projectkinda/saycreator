// Round AT: small cleanups. Code only: no model call.
import { expect, test } from '@playwright/test';

test('AT2 the article before a tone word follows its first sound: an expert tone, a clear / bold / friendly tone; the style pick says so', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const A: any = await import('/src/carousel/article.ts');
    const PS: any = await import('/src/carousel/pickStyle.ts');
    const R: any = await import('/src/carousel/render.ts');
    const T: any = await import('/src/reference/templates.ts');
    const styles = R.carouselStyles().filter((x: any) => !T.isUserStyle(x.spec.name));
    const words = ['expert', 'clear', 'bold', 'friendly', 'honest', 'useful', 'one-off', 'urban', 'airy', 'modern', 'hour'];
    const why = (tone: string) => PS.pickStyle({ text: 'A plain note about a garden.', tone, slideTypes: [], styles }).scores.flatMap((s: any) => s.reasons).find((x: string) => /tone$/.test(x));
    return { words: Object.fromEntries(words.map((w) => [w, A.articleFor(w)])), expert: why('expert'), clear: why('clear'), bold: why('bold'), friendly: why('friendly') };
  });
  expect(r.words).toEqual({ expert: 'an', clear: 'a', bold: 'a', friendly: 'a', honest: 'an', useful: 'a', 'one-off': 'a', urban: 'an', airy: 'an', modern: 'a', hour: 'an' });
  expect(r.expert).toBe('it suits an expert tone');
  expect(r.clear).toBe('it suits a clear tone');
  expect(r.bold).toBe('it suits a bold tone');
  expect(r.friendly).toBe('it suits a friendly tone');
});

test('AT3 "Would leave out" cuts a long line by the one shared rule: at a word boundary, at most 40 letters, ending with "…"; a short line is whole', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const M: any = await import('/src/carousel/layoutMap.ts');
    const long = 'A small figure on a long path feels bigger than a close-up in every single photo.';
    const short = 'One leaf beats a forest.';
    const reasons = (body: string) => Object.values(M.layoutRefusals({ layout: 'split-half', fields: { headline: 'Leave room', body }, accents: [] }, { hasPhoto: false })).filter((x: any) => /^Would leave out/.test(x));
    return { long: reasons(long), short: reasons(short), longText: long, shortText: short };
  });
  expect(r.long.length).toBeGreaterThan(0);
  for (const why of r.long) {
    const q = /^Would leave out "(.*)"\.$/.exec(why)![1];
    expect(q.endsWith('…'), why).toBe(true);
    const head = q.slice(0, -1);
    expect(head.length, why).toBeLessThanOrEqual(40);
    expect(r.longText.startsWith(head) && /[\s,;:.]/.test(r.longText[head.length]), `cut at a word: ${why}`).toBe(true);
  }
  for (const why of r.short) expect(why).toBe(`Would leave out "${r.shortText}".`);
});
