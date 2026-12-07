// Round BX fix 1b (measure only): the deck report's wording check read every drawn word, so the numbers a list layout draws by itself (numbered-list's 1 to 4) were listed as words not in
// the text ("2" and "4"). Those marks (text layers holding only a number, numbered exactly 1 to n on the slide) are no longer read; a number the writer wrote (a lone stat, a list not numbered
// 1 to n) still is. No slide changes. No model call.
import { expect, test } from '@playwright/test';

test.setTimeout(3 * 60_000);

test('BX4 the wording check skips the numbers a list layout draws, and still reads a number the writer wrote', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const RP: any = await import('/src/reference/report.ts');
    const SC: any = await import('/src/carousel/sourceCheck.ts');
    const D: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const text = 'My top artists were Devi Sri Prasad, Thaman S, Mani Sharma and Daft Punk. Age 41, Taurus.';
    const { style } = D.styleFromPack(structuredClone(PR.presetPackFor('editorial-collage', false)));
    const draw = async (layout: string, fields: any) => (await D.drawOne({ layout, fields, accents: [] }, 0, style, { handle: '@saycreator', index: 1, total: 3, cut: 'plain', invert: false, density: 'normal' })).built.layers;
    const list = await draw('numbered-list', { title: 'My top artists were', items: ['Devi Sri Prasad', 'Thaman S', 'Mani Sharma', 'Daft Punk'] });
    const steps = await draw('stepper', { title: 'My top artists were', steps: ['Devi Sri Prasad', 'Thaman S', 'Mani Sharma'] });
    const stat = await draw('big-stat', { number: '41', label: 'Age 41, Taurus.' });
    const check = (layers: any[]) => RP.wordingCheckOf(text, [SC.visibleTextOf(RP.withoutListNumerals(layers))]).wordsNotInSource;
    const t = (s: string) => ({ kind: 'text', text: s });
    return {
      before: RP.wordingCheckOf(text, [SC.visibleTextOf(list)]).wordsNotInSource,
      list: check(list),
      steps: check(steps),
      statLayers: stat.filter((l: any) => l.kind === 'text').map((l: any) => l.text),
      stat: RP.withoutListNumerals(stat).length === stat.length,
      // numbers that are not 1 to n, or a single number, are read
      gap: RP.withoutListNumerals([t('1'), t('3'), t('words')]).length,
      single: RP.withoutListNumerals([t('7'), t('words')]).length,
      run: RP.withoutListNumerals([t('1'), t('2'), t('3'), t('words')]).length,
    };
  });
  // the old check listed the drawn numbers 1 to 4 (none of them is in the text)
  expect(r.before).toEqual(expect.arrayContaining(['1', '2', '3', '4']));
  expect(r.list).toEqual([]);
  expect(r.steps).toEqual([]);
  expect(r.stat, JSON.stringify(r.statLayers)).toBe(true);
  expect(r.gap).toBe(3);
  expect(r.single).toBe(2);
  expect(r.run).toBe(1);
});
