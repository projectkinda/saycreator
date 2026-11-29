// Round AT: the last slide said the same words twice. A closing's button was the start of a line on the same slide: the button "Tell me which one" over the line "then tell me which one
// you'll try first", or the button "Save this" under the headline "Save this for your next shoot". The words now show once: a button that only repeats the start of the headline or of a line
// goes (the line, the person's whole sentence, stays). A two-button closing that keeps one button becomes a one-button closing with the same line; a closing with no button left becomes a
// statement card with the same headline and line. Every word of the slide stays visible; a change that would not fit its layout's limits is not made. Pure code: no model call.
import type { Fields } from './layouts';
import { validateSlideContent } from './layouts';
import { wordsOfText } from './sourceCheck';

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
export interface ClosingRepeat { slide: number; buttons: string[]; to: string }

const str = (f: Fields, k: string) => (typeof f[k] === 'string' ? (f[k] as string).trim() : '');
/** Every word of `before` is somewhere in `after` (as words; a repeat may go). */
const keepsEveryWord = (before: Fields, after: Fields) => {
  const have = new Set(Object.values(after).flatMap((v) => (Array.isArray(v) ? v : [v])).flatMap((x) => wordsOfText(String(x))));
  return Object.values(before).flatMap((v) => (Array.isArray(v) ? v : [v])).flatMap((x) => wordsOfText(String(x))).every((w) => have.has(w));
};

/** The closing (the last slide) with its repeating buttons gone; the slides as they were when nothing repeats or the change would not fit. */
export function dedupeClosing<T extends Spec>(specs: T[]): { specs: T[]; changed: ClosingRepeat | null } {
  const i = specs.length - 1;
  const s = specs[i];
  if (!s || (s.layout !== 'cta-button' && s.layout !== 'cta-pair')) return { specs, changed: null };
  const f = s.fields;
  const head = str(f, 'headline');
  const lines = (s.layout === 'cta-button' ? ['sub'] : ['line1', 'line2']).map((k) => str(f, k)).filter(Boolean);
  const texts = [head, ...lines];
  const buttons = (s.layout === 'cta-button' ? ['button'] : ['button1', 'button2']).map((k) => str(f, k)).filter(Boolean);
  const repeat = buttons.filter((b) => texts.some((t) => startsWithLabel(t, b)));
  if (!repeat.length) return { specs, changed: null };
  const kept = buttons.filter((b) => !repeat.includes(b));
  const line = lines.join(' ');
  let next: Spec;
  if (kept.length === 1) next = { layout: 'cta-button', fields: { headline: head, button: kept[0], ...(line ? { sub: line } : {}) }, accents: s.accents };
  else if (kept.length === 0) next = { layout: 'statement-card', fields: { headline: head, ...(line ? { caption: line } : {}) }, accents: s.accents };
  else return { specs, changed: null };
  if (!validateSlideContent(next.layout, next.fields).ok || !keepsEveryWord(f, next.fields)) return { specs, changed: null };
  const out = specs.map((x, k) => (k === i ? ({ ...x, layout: next.layout, fields: next.fields, accents: next.accents, variant: undefined, density: undefined } as T) : x));
  return { specs: out, changed: { slide: i + 1, buttons: repeat, to: next.layout } };
}
