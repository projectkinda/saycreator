// Round BY: a sentence that points back to the sentence before it ("I listened for 1,52,618 minutes this year. That's my 2026 in one number.") was put by the writer under a different sentence
// on another slide ("2026 photo dump, but make it a music dump." over "That's my 2026 in one number."), so it read as if it spoke of that one. Now such a line goes back under the sentence it
// points to:
//  - the two sentences are neighbours in one paragraph of the text, and the second opens with a pointing word (that's, that, this, it's, it, these, those, they);
//  - the pointing sentence is a whole field of its slide, not the slide's headline; the slide of the sentence before it has a free line it fits (a caption, a sub line, a paragraph ...,
//    the layout's own limit);
//  - the slide it leaves still has every rule of its layout, or is only a headline and becomes a statement or a statement card, whichever does not repeat a neighbour's layout or make a
//    third of one (the deck's variety rule; a repeat would cost a second writer call); a slide with a picture is not changed;
//  - otherwise nothing moves and a plain note says where the line is.
// A deck that moves a hook to the front keeps it there: only the pointing line follows its sentence. Word for word, nothing added or cut. Pure code: no model call.
import { layoutDef, validateSlideContent, type Fields } from './layouts';
import { parseRef } from './layouts/images';
import { wordsOfText } from './sourceCheck';

interface Spec { layout: string; fields: Fields; accents?: string[]; variant?: 0 | 1; density?: string }
export interface PointingMove { sentence: string; before: string; from: number; to: number | null; field: string | null }

/** A sentence that opens with one of these points back to the one before it. */
export const POINTING = /^(?:that['’]s|that\s+is|that|this|it['’]s|it|these|those|they)\b/i;
const HEADS = new Set(['headline', 'title', 'heading', 'question', 'lead', 'quote', 'statement']);
/** The free lines a pointing sentence may take, in this order. */
const LINES = ['caption', 'sub', 'line', 'subline', 'subtitle', 'paragraph', 'body', 'intro', 'p2'];
const norm = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase();

/** The paragraphs of a text, each as its sentences (split after . ! ? or a colon, as sourceCheck does). */
export const paragraphSentences = (text: string): string[][] =>
  text.replace(/\r/g, '').split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => l.split(/(?<=[.!?:])\s+/).map((s) => s.trim()).filter((s) => wordsOfText(s).length));

/** The words of a slide (every text field, in order). */
const slideWords = (s: Spec) => wordsOfText(Object.values(s.fields).filter((v) => !parseRef(v)).map((v) => (Array.isArray(v) ? v.join(' ') : String(v ?? ''))).join(' '));
/** Would `layout` on slide `i` repeat a neighbour's layout, or be its third use in the deck? (The deck's variety rule.) */
export const repeatsAt = (specs: { layout: string }[], i: number, layout: string): boolean =>
  specs[i - 1]?.layout === layout || specs[i + 1]?.layout === layout || specs.filter((s, k) => k !== i && s.layout === layout).length >= 2;
/** Is `w` one run of `all`? */
const hasRun = (all: string[], w: string[]) => w.length > 0 && all.some((_, i) => w.every((x, k) => all[i + k] === x));

export function keepPointingLines<T extends Spec>(specs: T[], text: string): { specs: T[]; moves: PointingMove[] } {
  let out = specs.slice();
  const moves: PointingMove[] = [];
  for (const para of paragraphSentences(text)) {
    for (let k = 1; k < para.length; k++) {
      const b = para[k], a = para[k - 1];
      if (!POINTING.test(b)) continue;
      // the pointing sentence as a whole field (not a headline) of a slide
      let j = -1, key = '';
      out.forEach((s, i) => { if (j < 0) for (const [f, v] of Object.entries(s.fields)) if (!HEADS.has(f) && typeof v === 'string' && norm(v) === norm(b)) { j = i; key = f; break; } });
      if (j < 0) continue;
      // the sentence it points to, on another slide (a slide with the two together needs nothing)
      const aw = wordsOfText(a);
      const i = out.findIndex((s) => hasRun(slideWords(s), aw));
      if (i < 0 || i === j) continue;
      const move: PointingMove = { sentence: b, before: a, from: j + 1, to: null, field: null };
      const def = layoutDef(out[i].layout);
      const free = def?.fields.find((f) => LINES.includes(f.name) && !f.image && !f.list && !(typeof out[i].fields[f.name] === 'string' && String(out[i].fields[f.name]).trim()) && f.max >= b.length && (!f.maxWords || wordsOfText(b).length <= f.maxWords));
      const there = free ? ({ ...out[i].fields, [free.name]: b } as Fields) : null;
      const left = Object.fromEntries(Object.entries(out[j].fields).filter(([f]) => f !== key)) as Fields;
      let leave: Spec | null = validateSlideContent(out[j].layout, left).ok ? { ...out[j], fields: left } : null;
      if (!leave) {
        // only a headline is left: it becomes a statement or a statement card that repeats no neighbour (never a slide with a picture)
        const texts = Object.entries(left).filter(([, v]) => typeof v === 'string' && String(v).trim());
        const hasPicture = Object.values(out[j].fields).some((v) => parseRef(v));
        if (!hasPicture && texts.length === 1 && HEADS.has(texts[0][0]) && String(texts[0][1]).length <= 60) {
          const st: Fields = { headline: String(texts[0][1]) };
          const to = ['statement', 'statement-card'].find((l) => validateSlideContent(l, st).ok && !repeatsAt(out, j, l));
          if (to) leave = { ...out[j], layout: to, fields: st, variant: undefined, density: undefined };
        }
      }
      if (there && validateSlideContent(out[i].layout, there).ok && leave) {
        out = out.map((s, n) => (n === i ? { ...s, fields: there } : n === j ? (leave as T) : s));
        move.to = i + 1;
        move.field = free!.name;
      }
      moves.push(move);
    }
  }
  return { specs: moves.some((m) => m.to !== null) ? out : specs, moves };
}
