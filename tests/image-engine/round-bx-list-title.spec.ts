// Round BX fix 1 (option B): a numbered list whose title already names the first of the list in the person's text ("My top artist was Anirudh Ravichander, then Devi Sri Prasad, Thaman S, Mani
// Sharma and Daft Punk.") numbered the other names 1 to 4, so the second one read as number 1. It is now drawn as a bullet list, the same words with dots (a style's flavour may then take its own list without numbers, as editorial-collage takes checklist). A title that introduces the list
// (a colon), items that are not in the text after the title, or a list next to another bullet list stay as they were. Through the app path the change is a plain note. FAKE writer: no model call.
import { expect, test } from '@playwright/test';

test.setTimeout(4 * 60_000);
const TEXT = 'My top genre was Tollywood. My top artist was Anirudh Ravichander, then Devi Sri Prasad, Thaman S, Mani Sharma and Daft Punk.';
const ITEMS = ['Devi Sri Prasad', 'Thaman S', 'Mani Sharma', 'Daft Punk'];

test('BX3 a list title that names the first item: a bullet list; the lists that keep their numbers', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async ({ TEXT, ITEMS }) => {
    const LT: any = await import('/src/carousel/listTitle.ts');
    const list = (title: string, items: string[], layout = 'numbered-list') => ({ layout, fields: { title, items }, accents: [] });
    const run = (text: string, specs: any[]) => { const o = LT.bulletWhenTitleNamesFirst(specs, text); return { layouts: o.specs.map((s: any) => s.layout), changed: o.changed.length, fields: o.specs.map((s: any) => s.fields) }; };
    const filler = { layout: 'statement', fields: { headline: 'My top genre was Tollywood.' }, accents: [] };
    return {
      real: run(TEXT, [filler, list('My top artist was Anirudh Ravichander', ITEMS)]),
      // a colon introduces the list: the numbers are right
      colon: run('Three things I love: apples, pears and plums.', [list('Three things I love:', ['apples', 'pears', 'plums'])]),
      colonNoMark: run('Three things I love: apples, pears and plums.', [list('Three things I love', ['apples', 'pears', 'plums'])]),
      // the items are not in the text after the title
      otherOrder: run(TEXT, [list('My top artist was Anirudh Ravichander', ['Thaman S', 'Devi Sri Prasad', 'Mani Sharma'])]),
      notInText: run(TEXT, [list('My favourite singers', ITEMS)]),
      // a bullet list next to it: no two in a row
      nextToBullets: run(TEXT, [{ layout: 'bullet-list', fields: { title: 'Other things', items: ['A thing', 'B thing', 'C thing'] }, accents: [] }, list('My top artist was Anirudh Ravichander', ITEMS)]),
      stagger: run('My picks were Rome, then Paris and Oslo.', [list('My picks were Rome', ['Paris', 'Oslo'], 'numbered-stagger')]),
    };
  }, { TEXT, ITEMS });
  expect(r.real.changed).toBe(1);
  expect(r.real.layouts).toEqual(['statement', 'bullet-list']);
  expect(r.real.fields[1]).toEqual({ title: 'My top artist was Anirudh Ravichander', items: ITEMS });
  expect(r.colon.changed).toBe(0);
  expect(r.colonNoMark.changed).toBe(0);
  expect(r.otherOrder.changed).toBe(0);
  expect(r.notInText.changed).toBe(0);
  expect(r.nextToBullets.changed).toBe(0);
  // numbered-stagger holds 2 items; bullet-list needs 3: it keeps its numbers
  expect(r.stagger.changed).toBe(0);
});

test('BX3b through the app path: the slide is drawn with dots, no numbers, every name kept, a plain note', async ({ page }) => {
  await page.goto('/images/carousel');
  const r: any = await page.evaluate(async ({ TEXT, ITEMS }) => {
    const D: any = await import('/src/carousel/designLibrary.ts');
    const PR: any = await import('/src/carousel/presets.ts');
    const slides = [
      { layout: 'statement', fields: { headline: 'My top genre was Tollywood.' }, accents: ['Tollywood'] },
      { layout: 'numbered-list', fields: { title: 'My top artist was Anirudh Ravichander', items: ITEMS }, accents: ['Anirudh Ravichander'] },
      { layout: 'cta-button', fields: { headline: 'Which artist was yours?', button: 'Comment it' }, accents: [] },
    ];
    let calls = 0;
    const provider = { id: 'dev-cli', label: 'fake', async write() { calls++; return { text: JSON.stringify({ title: 'Music', slides }), ms: 1 }; } };
    const look = { pack: PR.presetPackFor('editorial-collage', false), hasPhoto: false, images: [], brief: '', site: '' };
    const res = await D.designLibraryDeck({ text: TEXT + ' Which artist was yours? Comment it.', slides: 3, tone: 'clear', format: 'carousel', styleChoice: 'editorial-collage', styles: [], keepEverySentence: true }, look, '@saycreator', provider, new AbortController().signal);
    const b = res.designed.slides['1'].built;
    const texts = b.layers.filter((l: any) => l.kind === 'text' && !/recurring/.test(`${l.id} ${l.name}`)).map((l: any) => l.text);
    return { calls, layout: res.designed.library.layouts[1], texts, notes: res.designed.notes };
  }, { TEXT, ITEMS });
  expect(r.calls).toBe(1);
  // the pass makes it a bullet list; a style's flavour may then move it to its own list without numbers (editorial-collage: checklist)
  expect(['bullet-list', 'checklist']).toContain(r.layout);
  for (const n of ITEMS) expect(r.texts, n).toContain(n);
  expect(r.texts.filter((t: string) => /^\d+$/.test(t.trim()))).toEqual([]);
  expect(r.notes.some((n: string) => /slide 2: the title "My top artist was Anirudh Ravichander" already names the first of the list in your text/.test(n)), JSON.stringify(r.notes)).toBe(true);
});
