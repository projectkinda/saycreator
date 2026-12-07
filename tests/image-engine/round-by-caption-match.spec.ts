// Round BY fault 1: on twin-photos (and do-dont) each caption takes the picture whose description matches it (report (17) drew a phone screenshot over "a bat suit under a full moon" and
// the bat photo over "and one TV smile."). A picture already on another slide is never taken; when a caption matches no picture, or its match is on another slide, is tall, or is the other
// caption's, the slide is drawn as text (the captions joined with a space, no full stop added) with a plain note. With no descriptions the placement is as before. Through the app path every
// picture is still used. Pictures are drawn by the test (no photo of the person's). FAKE writer: no model call.
import { expect, test } from '@playwright/test';

test.setTimeout(4 * 60_000);
const TEXT = '2026 photo dump, but make it a music dump.\n\nI listened for 1,52,618 minutes this year. That\'s my 2026 in one number.\n\nMy top genre was Tollywood.\n\nMy number 1 song was Bury the Light. Number 3 was Radhimaa.\n\nSpotify says my audio twin lives close to Brussels, Belgium. Age 41, Taurus, usually listens in the early evening.\n\nAlso in the dump: a bat suit under a full moon, and one TV smile.\n\nWhat was your number 1 song of 2026? Comment it.';

test('BY1 the caption match: the pairs, the cases drawn as text, nothing without descriptions', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async () => {
    const C: any = await import('/src/carousel/captionMatch.ts');
    const pics = [
      { id: 'shot', width: 596, height: 1280, content: 'photo', label: 'phone screen showing colorful globe' },
      { id: 'bat', width: 597, height: 254, content: 'photo', label: 'person in bat costume against moon' },
      { id: 'smile', width: 607, height: 642, content: 'photo', label: 'smiling man in dark blazer' },
      { id: 'wrapped', width: 720, height: 1280, content: 'screenshot', label: 'man in sunglasses wearing white shirt' },
    ];
    const twin = (caption: string, caption2: string) => ({ layout: 'twin-photos', fields: { headline: 'Also in the dump', caption, caption2 }, accents: [] });
    const run = (specs: any[], p = pics) => { const o = C.captionPass(specs, p); return { specs: o.specs, rows: o.rows }; };
    const ref = (id: string) => String(id);
    const idOf = (v: any) => (typeof v === 'string' ? /^picture:([^#]+)/.exec(v)?.[1] ?? null : null);
    const real = run([twin('a bat suit under a full moon', 'and one TV smile.')]);
    // the smile photo is already on another slide: the slide is drawn as text, the captions joined with a space
    const usedElsewhere = run([{ layout: 'title-over-photo', fields: { headline: 'My number 1 song was Bury the Light.', image: 'picture:smile#w=607&h=642&fx=0.5&fy=0.5&z=1&k=p' }, accents: [] }, { layout: 'statement', fields: { headline: 'x y' }, accents: [] }, twin('a bat suit under a full moon', 'and one TV smile.')]);
    const noMatch = run([twin('a bat suit under a full moon', 'and one red bicycle.')]);
    const tall = run([twin('a bat suit under a full moon', 'and my phone screen.')]);
    const same = run([twin('a bat suit', 'under a full moon')]);
    const noLabels = run([twin('a bat suit under a full moon', 'and one TV smile.')], pics.map(({ label, ...p }) => p));
    const dodont = run([{ layout: 'do-dont', fields: { title: 'Two faces', wrong: 'A bat suit at night', right: 'One TV smile' }, accents: [] }]);
    const pinned = run([{ ...twin('a bat suit under a full moon', 'and one TV smile.'), pin: { picture: 'shot' } }]);
    return {
      real: { ids: [idOf(real.specs[0].fields.image), idOf(real.specs[0].fields.image2)], rows: real.rows, named: real.specs[0].named, layout: real.specs[0].layout },
      usedElsewhere: { layout: usedElsewhere.specs[2].layout, fields: usedElsewhere.specs[2].fields, row: usedElsewhere.rows[0] },
      noMatch: { layout: noMatch.specs[0].layout, row: noMatch.rows[0] },
      tall: { layout: tall.specs[0].layout, row: tall.rows[0] },
      same: { layout: same.specs[0].layout, row: same.rows[0] },
      noLabels: { rows: noLabels.rows.length, same: noLabels.specs[0].layout === 'twin-photos' && !noLabels.specs[0].fields.image },
      dodont: [idOf(dodont.specs[0].fields.image), idOf(dodont.specs[0].fields.image2)],
      pinned: pinned.rows.length,
      score: [C.captionScore('smiling man in dark blazer', 'and one TV smile.'), C.captionScore('person in bat costume against moon', 'a bat suit under a full moon'), C.captionScore('man in sunglasses wearing white shirt', 'a bat suit under a full moon')],
      ref: ref('x'),
    };
  });
  expect(r.real.layout).toBe('twin-photos');
  expect(r.real.ids).toEqual(['bat', 'smile']);
  expect(r.real.rows[0].result).toBe('matched');
  expect(r.real.named).toBe('bat');
  // the matched photo is on another slide: never taken twice; the slide is text, every word kept, no full stop added
  expect(r.usedElsewhere.layout).not.toBe('twin-photos');
  expect(JSON.stringify(r.usedElsewhere.fields)).toContain('a bat suit under a full moon and one TV smile.');
  expect(JSON.stringify(r.usedElsewhere.fields)).not.toMatch(/moon\.\s/);
  expect(r.usedElsewhere.row.why).toMatch(/matches picture 3 \("smiling man in dark blazer"\), which is on slide 1/);
  expect(r.noMatch.layout).not.toBe('twin-photos');
  expect(r.noMatch.row.why).toMatch(/"and one red bicycle\." matches no picture's description/);
  // the phone screen matches, but a tall picture never goes in a tile
  expect(r.tall.row.why).toMatch(/too tall for a tile/);
  expect(r.same.row.why).toMatch(/both captions match picture 2/);
  // no descriptions: nothing to check, the placement stays as before
  expect(r.noLabels).toEqual({ rows: 0, same: true });
  expect(r.dodont).toEqual(['bat', 'smile']);
  // the person's own pick is theirs
  expect(r.pinned).toBe(0);
  expect(r.score).toEqual([1, 2, 0]);
});

test('BY1b through the app path: the two pictures under their captions, a plain note, every picture used, one writer call', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async (TEXT) => {
    const D: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const FA: any = await import('/src/reference/faithful.ts');
    const fonts: any = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    const pic = (w: number, h: number, i: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = `hsl(${i * 70},40%,45%)`; g.fillRect(0, 0, w, h); g.fillStyle = '#eee'; g.fillRect(w * 0.3, h * 0.3, w * 0.4, h * 0.3); return c.toDataURL('image/png'); };
    const images = [
      { id: 'twin', width: 596, height: 1280, content: 'photo', label: 'phone screen showing colorful globe' },
      { id: 'bat', width: 597, height: 254, content: 'photo', label: 'person in bat costume against moon' },
      { id: 'smile', width: 607, height: 642, content: 'photo', label: 'smiling man in dark blazer' },
      { id: 'wrapped', width: 720, height: 1280, content: 'screenshot', label: 'man in sunglasses wearing white shirt' },
    ];
    const data: Record<string, string> = Object.fromEntries(images.map((p, i) => [p.id, pic(p.width, p.height, i)]));
    FA.setPictureResolver(async (ref: string) => data[ref.slice('picture:'.length).split('#')[0]] ?? null);
    // report (17)'s plan, as the writer gave it
    const slides = [
      { layout: 'statement', fields: { headline: 'I listened for 1,52,618 minutes this year.' }, accents: ['1,52,618 minutes'] },
      { layout: 'split-text', fields: { headline: '2026 photo dump, but make it a music dump.', paragraph: "That's my 2026 in one number." }, accents: ['music dump'] },
      { layout: 'statement', fields: { headline: 'My top genre was Tollywood.' }, accents: ['Tollywood'] },
      { layout: 'split-half', fields: { headline: 'My number 1 song was Bury the Light.', body: 'Number 3 was Radhimaa.' }, accents: ['Bury the Light'] },
      { layout: 'headline-body-image', fields: { headline: 'Spotify says my audio twin lives close to Brussels, Belgium.', body: 'Age 41, Taurus, usually listens in the early evening.' }, accents: ['audio twin'], picture: 1 },
      { layout: 'twin-photos', fields: { headline: 'Also in the dump', caption: 'a bat suit under a full moon', caption2: 'and one TV smile.' }, accents: [] },
      { layout: 'cta-button', fields: { headline: 'What was your number 1 song of 2026?', button: 'Comment it' }, accents: ['number 1 song'] },
    ];
    let calls = 0;
    const provider = { id: 'dev-cli', label: 'fake', async write() { calls++; return { text: JSON.stringify({ title: 'Dump', slides }), ms: 1 }; } };
    const look = { pack: PR.presetPackFor('editorial-collage', false), hasPhoto: true, images, brief: '', site: '' };
    const res = await D.designLibraryDeck({ text: TEXT, slides: 7, tone: 'clear', format: 'carousel', styleChoice: 'editorial-collage', styles: [], keepEverySentence: true }, look, '@saycreator', provider, new AbortController().signal);
    const specs = res.designed.library.plan.specs;
    const idOf = (v: any) => (typeof v === 'string' ? /^picture:([^#]+)/.exec(v)?.[1] ?? null : null);
    const twinAt = specs.findIndex((s: any) => s.fields.caption === 'a bat suit under a full moon');
    const used = new Set(specs.flatMap((s: any) => Object.values(s.fields).map(idOf).filter(Boolean)));
    return { calls, layout: specs[twinAt]?.layout, pair: twinAt < 0 ? null : [idOf(specs[twinAt].fields.image), idOf(specs[twinAt].fields.image2)], used: [...used].sort(), notes: res.designed.notes, pictureUse: res.designed.library.pictureUse };
  }, TEXT);
  expect(r.calls).toBe(1);
  expect(r.layout).toBe('twin-photos');
  expect(r.pair).toEqual(['bat', 'smile']);
  expect(r.notes.some((n: string) => /each caption is next to the picture whose description matches it: "a bat suit under a full moon" is next to picture 2/.test(n)), JSON.stringify(r.notes)).toBe(true);
  // every uploaded picture is on a slide
  expect(r.used).toEqual(['bat', 'smile', 'twin', 'wrapped']);
  expect(r.pictureUse.unused).toEqual([]);
});
