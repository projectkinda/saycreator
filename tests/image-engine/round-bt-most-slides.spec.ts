// Round BT: the most slides a request allows is a rule of the writer's answer, not only a request in the prompt. With "Keep every sentence" on, the picked N is the target and the answer
// may have up to N + 2 slides (mostSlidesFor); with it off, exactly N. An answer with more is not used: the writer is asked once more with the reason, as for any other unusable answer.
// The prompt itself does not change. A FAKE writer that counts every call: ZERO real model calls.
import { expect, test, type Page, type Route } from '@playwright/test';
import { toStep } from './ui';

test.setTimeout(4 * 60_000);
test.use({ viewport: { width: 1280, height: 900 } });

const TEXT = "Most creators don't have a design problem. They have a time problem. You write a good post. Then the evening goes to dragging text boxes. The idea took ten minutes. The slides took the rest of the night. Paste your text and pick a look. Nothing reruns when you edit. Try it on your next post.";
const S = (layout: string, fields: Record<string, unknown>) => ({ layout, fields, accents: [] });
// 7 slides: every sentence on a slide (the most 5 asked allows)
const SEVEN = { title: 'Design problem', slides: [
  S('statement', { headline: "Most creators don't have a design problem.", caption: 'They have a time problem.' }),
  S('split-text', { headline: 'You write a good post', paragraph: 'Then the evening goes to dragging text boxes.' }),
  S('prose', { p1: 'The idea took ten minutes.' }),
  S('split-text', { headline: 'The slides took the rest', paragraph: 'The slides took the rest of the night.' }),
  S('statement', { headline: 'Paste your text and pick a look.' }),
  S('prose', { p1: 'Nothing reruns when you edit.' }),
  S('cta-button', { headline: 'Try it on your next post.', button: 'Follow for more' }),
] };
// 8 slides: one more than 5 asked allows
const EIGHT = { title: 'Design problem', slides: [
  S('statement', { headline: "Most creators don't have a design problem." }),
  S('statement', { headline: 'They have a time problem.' }),
  ...SEVEN.slides.slice(1),
] };

/** A fake writer that gives the answers in turn (the last one again after that). */
async function fake(page: Page, plans: unknown[]) {
  const f = { calls: 0, prompts: [] as string[] };
  await page.route('**/__carousel/status', (r) => r.fulfill({ json: { available: true } }));
  await page.route('**/api/carousel/status', (r) => r.fulfill({ json: { available: false, reason: 'no key' } }));
  const write = (r: Route) => { const plan = plans[Math.min(f.calls, plans.length - 1)]; f.calls++; f.prompts.push(String(JSON.parse(r.request().postData() ?? '{}').prompt ?? '')); return r.fulfill({ json: { text: JSON.stringify(plan), ms: 5 } }); };
  await page.route('**/__carousel/write', write);
  await page.route('**/api/carousel/write', write);
  return f;
}
const report = (page: Page) => page.evaluate(async () => {
  const RP: any = await import('/src/reference/report.ts');
  const d = JSON.parse(localStorage.getItem('creator.carousel.project.v1') ?? '{}').project?.doc;
  return JSON.parse((await RP.buildReport({ doc: d, includeRefs: false, verdicts: {}, note: '' })).json);
});

test('BT1: the answer check: more than the most allowed is an error with the reason; at the most, or with no most given (3 to 10), it is not', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async ({ SEVEN, EIGHT }) => {
    const D: any = await import('/src/carousel/designLibrary.ts');
    const p = (plan: unknown, most?: number) => D.parseLibraryAnswer(JSON.stringify(plan), most).errors;
    return { eightAt7: p(EIGHT, 7), sevenAt7: p(SEVEN, 7), eightNoMost: p(EIGHT), sevenAt5: p(SEVEN, 5), most5on: D.mostSlidesFor(5, true), most5off: D.mostSlidesFor(5, false) };
  }, { SEVEN, EIGHT });
  expect(r.eightAt7).toEqual(['This answer has 8 slides; the most this carousel allows is 7. Write at most 7 slides and keep every sentence (a slide may carry two short sentences).']);
  expect(r.sevenAt7).toEqual([]);
  expect(r.eightNoMost).toEqual([]);
  expect(r.sevenAt5).toHaveLength(1);
  expect([r.most5on, r.most5off]).toEqual([7, 5]);
});

test('BT2: 5 asked, "Keep every sentence" on: an answer of 8 is not used, the writer is asked again with the reason, and the deck is the 7 of the second answer', async ({ page }) => {
  const f = await fake(page, [EIGHT, SEVEN]);
  await page.goto('/images/carousel');
  await page.getByLabel('Your text or topic').fill(TEXT);
  await toStep(page, 2);
  await page.getByTestId('options').getByRole('combobox').first().selectOption('5');
  await expect(page.getByTestId('keep-sentences-switch')).toBeChecked();
  await toStep(page, 3);
  await page.getByRole('list', { name: 'Styles' }).getByRole('button', { name: /Warm editorial collage/ }).first().click();
  await page.getByRole('button', { name: 'Make carousel', exact: true }).click();
  await expect(page.locator('.cr-film img')).toHaveCount(7, { timeout: 90_000 });
  await page.waitForTimeout(1500);
  expect(f.calls, 'one retry').toBe(2);
  expect(f.prompts[0], 'the prompt is unchanged: up to 7').toContain('use up to 7 slides (never more than 7)');
  expect(f.prompts[1]).toContain('- This answer has 8 slides; the most this carousel allows is 7.');
  const rp = await report(page);
  expect([rp.slidesRequested, rp.slidesMade]).toEqual([5, 7]);
});
