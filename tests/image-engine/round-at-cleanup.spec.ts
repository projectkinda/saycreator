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
