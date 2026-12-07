// Round BX: a numbered list whose title already names the first of the list in the person's text. "My top artist was Anirudh Ravichander, then Devi Sri Prasad, Thaman S, Mani Sharma and
// Daft Punk." became the title "My top artist was Anirudh Ravichander" over the items numbered 1 to 4, so Devi Sri Prasad read as number 1 (and the word check listed the drawn "2" and "4").
// The layout cannot know the title holds item 1. This pass reads it from the text: the title's words and then every item's words, in order, in one sentence, with only a comma or a joining
// word ("then", "and", "followed by" ...) between the title and the first item (a colon, as in "Three things I love: ...", introduces the list and is not one of it). Such a slide is drawn as
// a bullet list instead (option B of Round BX: the same words, dots in place of numbers), when that layout takes the fields and does not sit next to another bullet list or make a third
// one. Otherwise the slide is left as it was. Pure code: no model call; every word kept.
import { validateSlideContent, type Fields } from './layouts';
import { sentencesOf, wordsOfText } from './sourceCheck';

/** The layouts that number their items 1, 2, 3 and have a list title. */
const NUMBERED = ['numbered-list', 'numbered-stagger'];
const TO = 'bullet-list';
/** Words that may join the title's last name to the first item ("..., then Devi Sri Prasad"). */
const JOIN = new Set(['then', 'and', 'followed', 'by', 'next', 'after', 'that']);

interface Spec { layout: string; fields: Fields; accents?: string[]; variant?: unknown; density?: unknown }
export interface ListTitleSwap { slide: number; from: string; title: string; sentence: string }

const tokensOf = (text: string) => [...text.replace(/[‘’]/g, "'").matchAll(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu)].map((m) => ({ w: m[0].toLowerCase(), at: m.index!, end: m.index! + m[0].length }));
/** The first index at or after `from` where `ws` stand as a run of `toks`, or -1. */
const runAt = (toks: { w: string }[], ws: string[], from: number) => {
  for (let i = from; i + ws.length <= toks.length; i++) if (ws.every((w, k) => toks[i + k].w === w)) return i;
  return -1;
};

/** The sentence of `text` in which the list title names the first item (see the top of the file), or null. */
export function titleNamesFirst(text: string, title: string, items: string[]): string | null {
  const tw = wordsOfText(title);
  if (tw.length < 2 || !items.length || /[:–—]\s*$/.test(title.trim())) return null;
  for (const s of sentencesOf(text)) {
    const toks = tokensOf(s);
    const t = runAt(toks, tw, 0);
    if (t < 0) continue;
    let at = t + tw.length;
    let ok = true;
    let first = -1;
    for (const it of items) {
      const iw = wordsOfText(it);
      const k = iw.length ? runAt(toks, iw, at) : -1;
      if (k < 0) { ok = false; break; }
      if (first < 0) first = k;
      at = k + iw.length;
    }
    if (!ok) continue;
    // between the title and the first item: only joining words, and no colon or dash
    const gapWords = toks.slice(t + tw.length, first).map((x) => x.w);
    const gapText = s.slice(toks[t + tw.length - 1].end, toks[first].at);
    if (gapWords.every((w) => JOIN.has(w)) && !/[:–—]/.test(gapText)) return s;
  }
  return null;
}

/** Each numbered list whose title already names the first item becomes a bullet list with the same words (see the top of the file). */
export function bulletWhenTitleNamesFirst<T extends Spec>(specs: T[], text: string): { specs: T[]; changed: ListTitleSwap[] } {
  if (!text.trim()) return { specs, changed: [] };
  const changed: ListTitleSwap[] = [];
  let out = specs;
  specs.forEach((s, i) => {
    if (!NUMBERED.includes(s.layout)) return;
    const title = typeof s.fields.title === 'string' ? s.fields.title : '';
    const items = Array.isArray(s.fields.items) ? (s.fields.items as unknown[]).map(String) : [];
    const sentence = titleNamesFirst(text, title, items);
    if (!sentence) return;
    const fields = { title, items } as Fields;
    if (!validateSlideContent(TO, fields).ok) return;
    if (out[i - 1]?.layout === TO || out[i + 1]?.layout === TO || out.filter((x) => x.layout === TO).length >= 2) return;
    out = out.map((x, k) => (k === i ? ({ ...x, layout: TO, fields: { ...x.fields, ...fields }, variant: undefined, density: undefined } as T) : x));
    changed.push({ slide: i + 1, from: s.layout, title, sentence });
  });
  return { specs: out, changed };
}
