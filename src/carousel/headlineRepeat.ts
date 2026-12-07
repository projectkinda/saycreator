// Round BX: a slide whose headline is a piece of the sentence under it said those words twice: the headline "A bat suit under a full moon" over the intro "Also in the dump: a bat suit
// under a full moon, and one TV smile." The repeat check of the deck (dropRepeats) only takes out a short line that repeats the headline; it never read an intro, a body or a paragraph,
// and never the other way round (the headline inside the sentence). Now the sentence is shown once, in its own order: the headline becomes the sentence up to the end of the headline's
// words ("Also in the dump: a bat suit under a full moon") and the text field keeps the rest ("and one TV smile."). Both are copied exactly from the writer's sentence, so every word stays
// and none is added; the highlight words were in the headline and still are. Nothing changes when the field holds more than one sentence, when the headline's words are not one run of it,
// when nothing would be left under the headline, or when the new fields break the layout's limits (then both are kept, as before). Pure code: no model call.
import { validateSlideContent, type Fields } from './layouts';
import { wordsOfText } from './sourceCheck';

/** The headline fields, and the text fields under a headline that can hold the whole sentence. */
const HEAD = ['headline', 'title', 'heading', 'question'];
const BODY = ['intro', 'body', 'paragraph', 'p1', 'card'];

interface Spec { layout: string; fields: Fields; accents?: string[] }
export interface HeadlineSplit { slide: number; field: string; headline: string; text: string; newHeadline: string; newText: string }

/** One sentence: no end mark (. ! ? …) with more words after it (a colon inside the sentence is part of it: "Also in the dump: a bat suit ..."). */
const oneSentence = (text: string) => !/[.!?…]+["'”’)]*\s+\S/.test(text.trim());
/** The words of `text` with where each starts and ends (the same words as wordsOfText). */
const tokensOf = (text: string) => [...text.replace(/[‘’]/g, "'").matchAll(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu)].map((m) => ({ w: m[0].toLowerCase(), at: m.index!, end: m.index! + m[0].length }));

/**
 * The headline and the field's sentence split in reading order, or null: `headline`'s words must be one run of `text`'s words (two words at least), `text` one sentence, and something must
 * be left after the run.
 */
export function splitAt(headline: string, text: string): { headline: string; text: string } | null {
  const hw = wordsOfText(headline);
  if (hw.length < 2 || !oneSentence(text)) return null;
  const toks = tokensOf(text);
  for (let i = 0; i + hw.length <= toks.length; i++) {
    if (!hw.every((w, k) => toks[i + k].w === w)) continue;
    const end = toks[i + hw.length - 1].end;
    const head = text.slice(0, end).trim();
    const rest = text.slice(end).replace(/^[\s,;:–—-]+/, '').trim();
    // nothing after the headline's words but an end mark: the field only repeats; this pass leaves it (it is not a sentence cut in two)
    if (!wordsOfText(rest).length) return null;
    return { headline: head, text: rest };
  }
  return null;
}

/** Each slide whose headline sits inside its one-sentence text field shows the sentence once, in order (see the top of the file). The closing is left to closingRepeat. */
export function splitRepeatedHeadlines<T extends Spec>(specs: T[]): { specs: T[]; changed: HeadlineSplit[] } {
  const changed: HeadlineSplit[] = [];
  const out = specs.map((s, i) => {
    if (/^cta-/.test(s.layout)) return s;
    const hk = HEAD.find((k) => typeof s.fields[k] === 'string' && (s.fields[k] as string).trim());
    if (!hk) return s;
    const head = String(s.fields[hk]).trim();
    for (const bk of BODY) {
      const v = s.fields[bk];
      if (typeof v !== 'string' || !v.trim()) continue;
      const sp = splitAt(head, v.trim());
      if (!sp) continue;
      const fields = { ...s.fields, [hk]: sp.headline, [bk]: sp.text } as Fields;
      if (!validateSlideContent(s.layout, fields).ok) continue;
      // every highlight is still a phrase of the headline
      const low = sp.headline.toLowerCase();
      if ((s.accents ?? []).some((a) => !low.includes(a.toLowerCase()))) continue;
      changed.push({ slide: i + 1, field: bk, headline: head, text: v.trim(), newHeadline: sp.headline, newText: sp.text });
      return { ...s, fields };
    }
    return s;
  });
  return { specs: changed.length ? out : specs, changed };
}
