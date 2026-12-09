// Round CC: a sentence shown twice. Report 26: the writer put "My number 1 song was Bury the Light." on slide 5 (the line under the numeral) AND on slide 6 (the line under "Number 3 was
// Radhimaa."). The word check read 100% because every word is in the text, so nothing noticed. After the plan is built, a text field that is a whole sentence of the person's text, word for
// word, while that sentence is also shown whole on another slide, is taken out of the weaker slide: a headline or title keeps it over a supporting line, then the earlier slide keeps it.
// A field is only taken out when its slide stays valid for its layout and keeps some words; a sentence that would leave no slide showing it whole is never touched, so every word of the text
// stays shown at least once. A slide whose only words are a piece of a sentence shown whole elsewhere (report 26: the big-stat "1,52,618 / minutes this year" after the caption "I listened
// for 1,52,618 minutes this year.") is kept, with a plain note. Pure code: no model call.
import { validateSlideContent, type Fields } from './layouts';
import { sentencesOf, wordsOfText } from './sourceCheck';

/** The rule is on (a switch for before/after comparisons; the app never turns it off). */
export const sentenceRepeatRule = { on: true };
/** The fields that are the main words of a slide: a sentence there is kept over the same sentence in a supporting line. */
const MAIN = ['headline', 'title', 'heading', 'lead', 'statement', 'quote'];

export interface RepeatRow {
  sentence: string;
  /** The slide (1-based) that still shows the sentence whole, and the field there (absent when the sentence is inside a longer field). */
  kept: { slide: number; field?: string };
  /** The fields taken out (1-based slides). */
  removed: { slide: number; field: string }[];
  /** A field that repeats the sentence but stays: its slide would not be valid without it. */
  stays: { slide: number; field: string }[];
  /** A slide whose only words are a piece of the sentence (a figure and its label): kept, said in the note. */
  echo?: { slide: number; words: string };
}
interface Spec { layout: string; fields: Fields }

const runIn = (a: string[], b: string[]): boolean => a.length > 0 && b.some((_, at) => at + a.length <= b.length && a.every((x, k) => b[at + k] === x));
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, k) => x === b[k]);
const textFields = (f: Fields): [string, string][] => Object.entries(f).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1].trim() && !/^image\d?$/.test(e[0]) && !e[1].startsWith('picture:'));
const slideWords = (f: Fields): string[] => Object.entries(f).flatMap(([k, v]) => (/^image\d?$/.test(k) || k === 'accent' ? [] : Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !x.startsWith('picture:')) : typeof v === 'string' && !v.startsWith('picture:') ? [v] : [])).flatMap(wordsOfText);

export function dropSentenceRepeats<T extends Spec>(specs0: T[], source: string): { specs: T[]; rows: RepeatRow[] } {
  if (!sentenceRepeatRule.on || !source.trim() || specs0.length < 2) return { specs: specs0, rows: [] };
  let specs = specs0.slice();
  const rows: RepeatRow[] = [];
  for (const sentence of sentencesOf(source)) {
    const sw = wordsOfText(sentence);
    if (sw.length < 3) continue;
    // every field that IS the sentence, word for word, and every slide that shows it whole inside a longer field
    const equal: { i: number; field: string; main: boolean }[] = [];
    const inside: number[] = [];
    specs.forEach((sp, i) => {
      const eq = textFields(sp.fields).filter(([, v]) => same(wordsOfText(v), sw)).map(([k]) => ({ i, field: k, main: MAIN.includes(k) }));
      equal.push(...eq);
      if (!eq.length && runIn(sw, slideWords(sp.fields))) inside.push(i);
    });
    const places = new Set([...equal.map((e) => e.i), ...inside]);
    if (places.size < 2 || !equal.length) continue;
    // the one that stays: a slide that shows it inside a longer field (that field cannot lose it), else a main field, else the earliest slide
    const keep = inside.length ? { i: inside[0] } : [...equal].sort((a, b) => Number(b.main) - Number(a.main) || a.i - b.i)[0];
    const row: RepeatRow = { sentence, kept: { slide: keep.i + 1, ...('field' in keep ? { field: keep.field } : {}) }, removed: [], stays: [] };
    for (const e of equal) {
      if (e.i === keep.i && 'field' in keep && e.field === keep.field) continue;
      if (e.i === keep.i && !('field' in keep)) continue;
      const sp = specs[e.i];
      const { [e.field]: _gone, ...rest } = sp.fields as Record<string, unknown>;
      const ok = textFields(rest as Fields).length > 0 && validateSlideContent(sp.layout, rest as Fields).ok;
      if (!ok) { row.stays.push({ slide: e.i + 1, field: e.field }); continue; }
      specs = specs.map((s, k) => (k === e.i ? { ...s, fields: rest as Fields } : s));
      row.removed.push({ slide: e.i + 1, field: e.field });
    }
    if (row.removed.length || row.stays.length) rows.push(row);
  }
  // a slide whose only words are a piece (3 words or more) of a sentence shown whole on another slide: kept, with a note
  for (const sentence of sentencesOf(source)) {
    const sw = wordsOfText(sentence);
    specs.forEach((sp, j) => {
      const w = slideWords(sp.fields);
      if (w.length < 3 || w.length >= sw.length || !runIn(w, sw)) return;
      const whole = specs.findIndex((s, i) => i !== j && runIn(sw, slideWords(s.fields)));
      if (whole < 0) return;
      const text = textFields(sp.fields).map(([, v]) => v).join(' / ');
      const r = rows.find((x) => x.sentence === sentence);
      if (r) r.echo ??= { slide: j + 1, words: text };
      else rows.push({ sentence, kept: { slide: whole + 1 }, removed: [], stays: [], echo: { slide: j + 1, words: text } });
    });
  }
  return { specs, rows: rows.sort((a, b) => a.kept.slide - b.kept.slide) };
}

const nameOf = (f: string) => (MAIN.includes(f) ? 'headline' : 'line');
/** The plain note of a row (the report's code adjustments). */
export function repeatNote(r: RepeatRow): string {
  const parts: string[] = [];
  if (r.removed.length) parts.push(`"${r.sentence}" was on ${r.removed.length + 1} slides; it stays on slide ${r.kept.slide} and the ${r.removed.map((x) => `${nameOf(x.field)} on slide ${x.slide}`).join(' and the ')} that repeated it ${r.removed.length === 1 ? 'was' : 'were'} taken out (every word is still on a slide).`);
  if (r.stays.length) parts.push(`"${r.sentence}" is still on slide ${r.kept.slide} and on ${r.stays.map((x) => `slide ${x.slide}`).join(' and ')}: that slide's layout needs those words.`);
  if (r.echo) parts.push(`slide ${r.echo.slide} ("${r.echo.words}") repeats words of "${r.sentence}", which is whole on slide ${r.kept.slide}; it is kept.`);
  return parts.join(' ');
}
