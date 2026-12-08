// Round AW part 1: with "Keep every sentence" on, the writer may still shorten a sentence by dropping its trailing clause (the prompt allows it), and a real deck lost the ends of two
// sentences that way with no check catching it ("Nothing on the plan, and it's the story everyone asks about." showed as "Nothing on the plan."). This module finds such cuts: a
// sentence of the person's text that no slide shows (the sentences notice's 80%-in-order rule), whose opening words end a text field of a slide, cut where the sentence has a comma or
// "and", "but" or "which". The whole sentence, copied exactly from the text, is what goes back (designLibrary.applySentenceRestore decides whether it fits). Pure code: no model call.
import { sentencesOf, sourceNotOnSlidesOf } from './sourceCheck';

/** One text field of a slide: its key (a list item is "items.2") and its text. */
export interface FieldText { key: string; text: string }
export interface CutSentence {
  /** The slide (0-based). */
  slide: number;
  /** The field that holds the cut sentence ("body", "items.2"). */
  key: string;
  /** The whole sentence, exactly as the person's text has it. */
  sentence: string;
  /** The cut piece as the slide shows it ("Nothing on the plan."). */
  shown: string;
  /** The field's text with the whole sentence in place of the cut piece. */
  restored: string;
}

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu;
const norm = (w: string) => w.toLowerCase().replace(/[‘’]/g, "'");
/** The cut sits at a clause boundary of the sentence: a comma (or ; — –) or the words "and", "but", "which". */
const CLAUSE = /^\s*[,;–—]|^\s+(?:and|but|which)\b/i;

/** Where the opening words of `sentence` end a sentence of `text`: the piece to replace and how many words it has; null when there is none. */
export function cutPieceOf(text: string, sentence: string): { start: number; end: number; words: number } | null {
  const sw = [...sentence.matchAll(WORD)];
  const tw = [...text.matchAll(WORD)];
  if (sw.length < 3) return null;
  let best: { start: number; end: number; words: number } | null = null;
  for (let j = 0; j < tw.length; j++) {
    if (norm(tw[j][0]) !== norm(sw[0][0])) continue;
    // the piece starts a sentence of the field (its start, or after . ! ? : and an optional list number)
    const before = text.slice(0, tw[j].index).replace(/[\s"“‘(]+$/u, '');
    if (before && !/[.!?:…]$/.test(before)) continue;
    let k = 0;
    while (k < sw.length - 1 && j + k < tw.length && norm(tw[j + k][0]) === norm(sw[k][0])) k++;
    if (k < 2) continue;
    // the field's sentence ends right after those words (end punctuation, then the end of the field or a space)
    const endW = tw[j + k - 1].index! + tw[j + k - 1][0].length;
    const after = text.slice(endW);
    const m = /^[.!?…]*["”’)]*/u.exec(after)!;
    const rest = after.slice(m[0].length);
    if (rest.trim() && !(m[0].length && /^\s/.test(rest))) continue;
    // and the sentence of the text goes on there at a clause boundary
    const sEnd = sw[k - 1].index! + sw[k - 1][0].length;
    if (!CLAUSE.test(sentence.slice(sEnd))) continue;
    if (!best || k > best.words) best = { start: tw[j].index!, end: endW + m[0].length, words: k };
  }
  return best;
}

/**
 * Round CA: a cut sentence in two lines of one slide: `head` is the sentence up to the cut (its first `words` words and the comma, dash or semicolon that ends that clause), `tail` the rest
 * of the sentence ("then Devi Sri Prasad, Thaman S, Mani Sharma and Daft Punk."). Word for word: head + " " + tail is the sentence. Null when the cut is not at a clause boundary.
 */
export function splitAtCut(sentence: string, words: number): { head: string; tail: string } | null {
  const sw = [...sentence.matchAll(WORD)];
  if (words < 1 || words >= sw.length) return null;
  const end = sw[words - 1].index! + sw[words - 1][0].length;
  const rest = sentence.slice(end);
  if (!CLAUSE.test(rest)) return null;
  const p = /^\s*[,;–—]?/.exec(rest)![0];
  const head = (sentence.slice(0, end) + p.trim()).trim();
  const tail = rest.slice(p.length).trim();
  return head && tail ? { head, tail } : null;
}
/** Round CA: the lower-case words of a text, as the cut finder reads them. */
export const wordsOf = (t: string): string[] => [...t.matchAll(WORD)].map((m) => norm(m[0]));
/** Round CA: is every text field of a slide (a list's items one by one) a run of words of `tail`, in the order of `tail`? Then the slide only holds the rest of a cut sentence. */
export function onlyPiecesOf(fields: Record<string, unknown>, tail: string): boolean {
  const tw = wordsOf(tail);
  const fs = fieldTexts(fields);
  if (!fs.length) return false;
  let from = 0;
  for (const f of fs) {
    const w = wordsOf(f.text);
    if (!w.length) return false;
    let at = -1;
    for (let i = from; i + w.length <= tw.length && at < 0; i++) if (w.every((x, k) => tw[i + k] === x)) at = i;
    if (at < 0) return false;
    from = at + w.length;
  }
  return true;
}

/** The text fields of a slide's fields (no picture field, no accent list, no picture reference); a list's items are fields of their own. */
export function fieldTexts(fields: Record<string, unknown>): FieldText[] {
  const out: FieldText[] = [];
  for (const [k, v] of Object.entries(fields)) {
    if (/^image\d?$/.test(k) || k === 'accent') continue;
    if (Array.isArray(v)) v.forEach((x, n) => typeof x === 'string' && x.trim() && !x.startsWith('picture:') && out.push({ key: `${k}.${n}`, text: x }));
    else if (typeof v === 'string' && v.trim() && !v.startsWith('picture:')) out.push({ key: k, text: v });
  }
  return out;
}

/** A slide's fields with one field (or list item, "items.2") set to `text`. */
export function withField<F extends Record<string, unknown>>(fields: F, key: string, text: string): F {
  const m = /^(.+)\.(\d+)$/.exec(key);
  if (m && Array.isArray(fields[m[1]])) return { ...fields, [m[1]]: (fields[m[1]] as unknown[]).map((x, n) => (n === Number(m[2]) ? text : x)) };
  return { ...fields, [key]: text };
}

const slidesWord = (ns: number[]): string => {
  const u = [...new Set(ns)].sort((a, b) => a - b);
  return u.length === 1 ? `slide ${u[0]}` : `slides ${u.slice(0, -1).join(', ')} and ${u[u.length - 1]}`;
};
const nSentences = (n: number) => (n === 1 ? '1 sentence' : `${n} sentences`);
/**
 * Round AW: the plain line under the slide count. `back`: the sentences the code put back (the slide that shows each now, 1-based, and whether the slide moved to another layout);
 * `cut`: the sentences that are still cut short on a slide (that slide, and whether the code tried and the whole sentence did not fit). Null when there is nothing to say.
 */
export function restoreLine(back: { slide: number; moved: boolean }[], cut: { slide: number; tried: boolean }[]): string | null {
  const parts: string[] = [];
  if (back.length) {
    const moved = back.filter((b) => b.moved).map((b) => b.slide);
    parts.push(`${nSentences(back.length)} the writer had cut short ${back.length === 1 ? 'was' : 'were'} put back whole from your text (${slidesWord(back.map((b) => b.slide))}).${moved.length ? ` ${slidesWord(moved).replace(/^s/, 'S')} ${moved.length === 1 ? 'uses' : 'use'} another layout so every word fits.` : ''}`);
  }
  const tried = cut.filter((c) => c.tried), untried = cut.filter((c) => !c.tried);
  if (tried.length) parts.push(`${nSentences(tried.length)} the writer cut short ${tried.length === 1 ? 'does' : 'do'} not fit whole on ${slidesWord(tried.map((c) => c.slide))} or on another layout, so the shortened words are kept; the whole ${tried.length === 1 ? 'sentence is' : 'sentences are'} listed below.`);
  if (untried.length) parts.push(`${nSentences(untried.length)} ${untried.length === 1 ? 'was' : 'were'} cut short by the writer on ${slidesWord(untried.map((c) => c.slide))}; the whole ${untried.length === 1 ? 'sentence is' : 'sentences are'} listed below.`);
  return parts.length ? parts.join(' ') : null;
}

/**
 * The sentences of `source` that no slide shows but whose opening words end a field of a slide, cut at a clause boundary: one per sentence (the field with the longest opening, the
 * first slide on a tie), in slide order. `slides`: each slide's text fields.
 */
export function cutSentencesOf(source: string, slides: FieldText[][]): CutSentence[] {
  if (!source.trim() || !slides.length) return [];
  const missing = new Set(sourceNotOnSlidesOf(source, slides.map((s) => s.map((f) => f.text).join('\n'))).sentences);
  const out: CutSentence[] = [];
  for (const sentence of sentencesOf(source)) {
    if (!missing.has(sentence)) continue;
    let best: (CutSentence & { words: number }) | null = null;
    slides.forEach((fs, slide) => {
      for (const f of fs) {
        const p = cutPieceOf(f.text, sentence);
        if (p && (!best || p.words > best.words)) best = { slide, key: f.key, sentence, shown: f.text.slice(p.start, p.end), restored: f.text.slice(0, p.start) + sentence + f.text.slice(p.end), words: p.words };
      }
    });
    if (best) {
      const { words: _w, ...c } = best as CutSentence & { words: number };
      out.push(c);
    }
  }
  return out.sort((a, b) => a.slide - b.slide);
}
