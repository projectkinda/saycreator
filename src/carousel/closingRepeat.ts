// Round AT: the last slide said the same words twice. A closing's button was the start of a line on the same slide: the button "Tell me which one" over the line "then tell me which one
// you'll try first", or the button "Save this" under the headline "Save this for your next shoot". The words now show once: a button that only repeats the start of the headline or of a line
// goes (the line, the person's whole sentence, stays). A two-button closing that keeps one button becomes a one-button closing with the same line; a closing with no button left becomes a
// statement card with the same headline and line. Every word of the slide stays visible; a change that would not fit its layout's limits is not made. Pure code: no model call.
// Round BG: with the person's text, a button and the line under it that are ONE clause of the text cut in two (the button "Tell me which stop" and the line "you'd pick first" of "Save this
// for your next trip, then tell me which stop you'd pick first.") become that clause, copied exactly from the text: the line is the whole clause (a word the writer dropped between them, or the
// "then" before the button, comes back), so the button only repeats the line's start and goes by the rule above. And a change never reads the text in a worse order than the slide did: a
// one-button closing draws its line ABOVE the button, so a line that came after a button in the text is never moved there.
import type { Fields } from './layouts';
import { validateSlideContent } from './layouts';
import { sentencesOf, wordsOfText } from './sourceCheck';

/** Words that may lead a line before the button's words ("then tell me which one ..."). */
const LEAD = new Set(['then', 'and', 'so', 'now', 'also', 'or', 'please', 'just']);

/** True when `line` starts with the words of `label` (case and punctuation aside; a leading "then", "and" ... is passed over). */
export function startsWithLabel(line: string, label: string): boolean {
  let l = wordsOfText(line);
  const b = wordsOfText(label);
  if (!b.length) return false;
  while (l.length && LEAD.has(l[0]) && l[0] !== b[0]) l = l.slice(1);
  return b.length <= l.length && b.every((w, k) => l[k] === w);
}

interface Spec { layout: string; fields: Fields; accents?: string[] }
export interface ClosingRepeat { slide: number; buttons: string[]; to: string; /** Round BG: words of the text the writer had dropped between a button and its line, now back on the slide. */ restored?: string[] }

const str = (f: Fields, k: string) => (typeof f[k] === 'string' ? (f[k] as string).trim() : '');
/** Every word of `before` is somewhere in `after` (as words; a repeat may go). */
const keepsEveryWord = (before: Fields, after: Fields) => {
  const have = new Set(Object.values(after).flatMap((v) => (Array.isArray(v) ? v : [v])).flatMap((x) => wordsOfText(String(x))));
  return Object.values(before).flatMap((v) => (Array.isArray(v) ? v : [v])).flatMap((x) => wordsOfText(String(x))).every((w) => have.has(w));
};

/** Round BG: the order a closing layout draws its text in (the closing look of a one-button closing draws its line under the headline, above the button). */
const DRAWN: Record<string, string[]> = { 'cta-button': ['headline', 'sub', 'button'], 'cta-pair': ['headline', 'button1', 'line1', 'button2', 'line2'], 'statement-card': ['headline', 'caption'] };
/** Round BG: each button with the line drawn under it. */
const BUTTON_LINE: Record<string, [string, string][]> = { 'cta-button': [['button', 'sub']], 'cta-pair': [['button1', 'line1'], ['button2', 'line2']] };
/** How many words of `a` appear in `b` in the same order. */
function inOrder(a: string[], b: string[]): number {
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return prev[b.length];
}
const drawnWords = (layout: string, f: Fields) => wordsOfText((DRAWN[layout] ?? Object.keys(f)).map((k) => str(f, k)).filter(Boolean).join(' '));
/** Round BG: the sentence of the text the closing comes from: the one with the most of its words on the slide in the order drawn (at least 2); null when there is none. */
export function closingSentenceOf(text: string, layout: string, f: Fields): string | null {
  const have = drawnWords(layout, f);
  let best: { s: string; n: number } | null = null;
  for (const s of sentencesOf(text)) {
    const n = inOrder(wordsOfText(s), have);
    if (n >= 2 && (!best || n > best.n)) best = { s, n };
  }
  return best?.s ?? null;
}
/**
 * Round BG: a button and its line that are one clause of `sentence` cut in two: the clause copied exactly from the sentence, from the button's first word (a "then", "and" ... right before it
 * included) to the line's last word and the sentence's end mark after it ("then tell me which stop you'd pick first."). Up to 2 dropped words between the button and the line come back too.
 * Null when the button's words are not followed by the line's words in the sentence.
 */
export function clauseOf(sentence: string, button: string, line: string): string | null {
  return clauseSplitOf(sentence, button, line)?.clause ?? null;
}
/** Round BW: clauseOf with the words of the text that sat BETWEEN the button and the line (empty when the line goes straight on from the button). */
function clauseSplitOf(sentence: string, button: string, line: string): { clause: string; between: string[] } | null {
  const plain = sentence.replace(/[‘’]/g, "'");
  const toks = [...plain.matchAll(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu)].map((m) => ({ w: m[0].toLowerCase(), at: m.index!, end: m.index! + m[0].length }));
  const bw = wordsOfText(button);
  const lw = wordsOfText(line);
  if (!bw.length || !lw.length) return null;
  for (let i = 0; i + bw.length <= toks.length; i++) {
    if (!bw.every((w, k) => toks[i + k].w === w)) continue;
    for (let gap = 0; gap <= 2; gap++) {
      const j = i + bw.length + gap;
      if (j + lw.length > toks.length) break;
      if (!lw.every((w, k) => toks[j + k].w === w)) continue;
      let from = i;
      while (from > 0 && LEAD.has(toks[from - 1].w)) from--;
      let end = toks[j + lw.length - 1].end;
      end += /^[.!?…]*/.exec(sentence.slice(end))![0].length;
      return { clause: sentence.slice(toks[from].at, end), between: toks.slice(i + bw.length, j).map((t) => t.w) };
    }
  }
  return null;
}

/**
 * The closing (the last slide) with its repeating buttons gone; the slides as they were when nothing repeats or the change would not fit. Round BG: with the person's `text`, a button and its
 * line that are one clause of the text are joined first (clauseOf), and a change must read the closing's sentence in at least the order the slide drew it.
 */
export function dedupeClosing<T extends Spec>(specs: T[], text?: string): { specs: T[]; changed: ClosingRepeat | null } {
  const i = specs.length - 1;
  const s = specs[i];
  if (!s || (s.layout !== 'cta-button' && s.layout !== 'cta-pair')) return { specs, changed: null };
  const f = s.fields;
  const sentence = text ? closingSentenceOf(text, s.layout, f) : null;
  const order = (layout: string, g: Fields) => (sentence ? inOrder(wordsOfText(sentence), drawnWords(layout, g)) : 0);
  // Round BG: each button's line made its whole clause of the text; tried first, then the fields as the writer gave them
  const joined: Fields = { ...f };
  const restored: string[] = [];
  let anyJoin = false;
  if (sentence) {
    for (const [b, l] of BUTTON_LINE[s.layout]) {
      const split = str(f, b) && str(f, l) ? clauseSplitOf(sentence, str(f, b), str(f, l)) : null;
      // Round BW: a real button and its line in the order of the text with only a joining word ("and", "then" ...) left out between them are two parts of the sentence:
      // the button stays a button ("Comment brain" over "I'll send you the document."). Only a clause cut in two (the line goes straight on from the button) is joined.
      if (split && split.between.length && split.between.every((w) => LEAD.has(w))) continue;
      const c = split?.clause ?? null;
      if (!c || c === str(f, l)) continue;
      const before = new Set(wordsOfText(`${str(f, b)} ${str(f, l)}`));
      restored.push(...wordsOfText(c).filter((w) => !before.has(w)));
      joined[l] = c;
      anyJoin = true;
    }
  }
  for (const g of anyJoin ? [joined, f] : [f]) {
    const head = str(g, 'headline');
    const lines = (s.layout === 'cta-button' ? ['sub'] : ['line1', 'line2']).map((k) => str(g, k)).filter(Boolean);
    const texts = [head, ...lines];
    const buttons = (s.layout === 'cta-button' ? ['button'] : ['button1', 'button2']).map((k) => str(g, k)).filter(Boolean);
    const repeat = buttons.filter((b) => texts.some((t) => startsWithLabel(t, b)));
    if (!repeat.length) continue;
    const kept = buttons.filter((b) => !repeat.includes(b));
    const line = lines.join(' ');
    let next: Spec;
    if (kept.length === 1) next = { layout: 'cta-button', fields: { headline: head, button: kept[0], ...(line ? { sub: line } : {}) }, accents: s.accents };
    else if (kept.length === 0) next = { layout: 'statement-card', fields: { headline: head, ...(line ? { caption: line } : {}) }, accents: s.accents };
    else continue;
    if (!validateSlideContent(next.layout, next.fields).ok || !keepsEveryWord(f, next.fields)) continue;
    // Round BG: never a worse reading order of the closing's sentence than the slide had
    if (order(next.layout, next.fields) < order(s.layout, f)) continue;
    const out = specs.map((x, k) => (k === i ? ({ ...x, layout: next.layout, fields: next.fields, accents: next.accents, variant: undefined, density: undefined } as T) : x));
    return { specs: out, changed: { slide: i + 1, buttons: repeat, to: next.layout, ...(g === joined && restored.length ? { restored } : {}) } };
  }
  return { specs, changed: null };
}
