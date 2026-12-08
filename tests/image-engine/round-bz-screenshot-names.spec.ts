// Round BZ: the automatic picture name says what a screenshot is. The describer's instruction text asks for the app or website name and the kind of screen ("weather app forecast screen")
// when the picture is a screenshot, and keeps every privacy rule: never a real person's name, never any other text of the picture (no names, handles, emails, phone numbers, ages, dates,
// amounts, ratings, places or messages). Photos are described as before. The names kept in the browser under the old store (captions.v1) were made by the old text and are not read again.
// No model call: the texts are read as code, and the describer is a counting stand-in.
import { expect, test } from '@playwright/test';
import { DESCRIBE_NOTHING_PERSONAL, DESCRIBE_SCREENSHOT, DESCRIBE_SYSTEM, describePrompt } from '../../server/picture-describe';

test('BZ1 the instruction texts: the screenshot rule, the privacy rules kept, photos as before', () => {
  const one = describePrompt([{ mime: 'image/jpeg', base64: 'AA==' }]);
  const two = describePrompt([{ mime: 'image/jpeg', base64: 'AA==' }, { mime: 'image/png', base64: 'AA==' }]);
  for (const t of [DESCRIBE_SYSTEM, one, two]) {
    // a screenshot: the app or website name and the kind of screen
    expect(t).toContain(DESCRIBE_SCREENSHOT);
    expect(t).toMatch(/screenshot of an app or website, write the app or website name and the kind of screen in 3 to 6 words/);
    // the only text that may be read out is the app or website name; nothing personal
    expect(t).toContain(`except the app or website name of a screenshot: ${DESCRIBE_NOTHING_PERSONAL}.`);
    for (const w of ['names of people', 'handles', 'emails', 'phone numbers', 'ages', 'dates', 'amounts', 'ratings', 'places', 'messages']) expect(DESCRIBE_NOTHING_PERSONAL).toContain(w);
    // never a real person, only what is visible; a photo still gets 3 to 6 plain words of what is visible
    expect(t).toMatch(/Never name a real person or guess who (anyone|someone) is/);
    expect(t).toMatch(/Describe only what is visible/);
    expect(t).toMatch(/3 to 6 plain lowercase words/);
    // the examples are not from a test deck of the person's (no app of the experiment is named)
    expect(t.toLowerCase()).not.toContain('spotify');
  }
  expect(one).toMatch(/JSON array of 1 string/);
  expect(two).toMatch(/JSON array of 2 strings/);
});

test('BZ2 the names kept under the old store are not read: a picture is described once more, then kept under v2', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const PC: any = await import('/src/carousel/pictureCaptions.ts');
    const c = document.createElement('canvas'); c.width = 40; c.height = 80; const g = c.getContext('2d')!; g.fillStyle = '#4a8'; g.fillRect(0, 0, 40, 80);
    const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
    const key = await PC.contentKey(blob);
    localStorage.removeItem(PC.CACHE_KEY);
    localStorage.setItem('creator.carousel.captions.v1', JSON.stringify({ [key]: 'dark phone screen with glowing globe' }));
    let calls = 0;
    const fake = (async () => { calls++; return new Response(JSON.stringify({ captions: ['weather app forecast screen'] }), { status: 200 }); }) as typeof fetch;
    const first = await PC.describePictures([{ id: 'p1', blob }], fake);
    const callsFirst = calls;
    const second = await PC.describePictures([{ id: 'p1', blob }], fake);
    const kept = JSON.parse(localStorage.getItem(PC.CACHE_KEY) ?? '{}')[key] ?? null;
    const old = JSON.parse(localStorage.getItem('creator.carousel.captions.v1') ?? '{}')[key] ?? null;
    localStorage.removeItem(PC.CACHE_KEY); localStorage.removeItem('creator.carousel.captions.v1');
    return { key: PC.CACHE_KEY, first, callsFirst, second, callsAfter: calls, kept, old };
  });
  expect(r.key).toBe('creator.carousel.captions.v2');
  // the old name is not used: the picture is described with the new text
  expect(r.callsFirst).toBe(1);
  expect(r.first).toEqual({ p1: 'weather app forecast screen' });
  // the new name is kept: no second call
  expect(r.second).toEqual({ p1: 'weather app forecast screen' });
  expect(r.callsAfter).toBe(1);
  expect(r.kept).toBe('weather app forecast screen');
  // the old store is left as it was (it is only not read)
  expect(r.old).toBe('dark phone screen with glowing globe');
});
