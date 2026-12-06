// Round BV: the helpers every layout list uses (str, arr, place, mk, withAccent, accentMeasureOf, kickerOf), moved word for word out of library.ts. They load no layout, so
// images.ts, more.ts, covers.ts, photoOnly.ts and closingLooks.ts no longer import library.ts, and library.ts (which imports all of them) is no longer part of a loop: whichever
// of these files loads first, every list is ready before library.ts builds the layout table.
import { Draw, setScale } from './draw';
import { readingOrder } from '../designed';
import type { Cx, Fields, LayoutStyle, Plan } from './types';

export const str = (f: Fields, k: string) => (typeof f[k] === 'string' ? (f[k] as string).trim() : '');
export const arr = (f: Fields, k: string) => (Array.isArray(f[k]) ? (f[k] as string[]).map((x) => x.trim()).filter(Boolean) : []);
export const lastWord = (t: string) => t.replace(/[^\p{L}\p{N}%$\s'-]/gu, '').trim().split(/\s+/).pop() ?? '';

const KS = [1, 1.15, 1.3225, 1.5209, 1.749];
/** The share of the free height a drawing must fill: the type scale first, then the gaps. */
export const FILL = 0.65;
/** What place() aims for: a little over FILL, so the measured fill (the boxes' extent, rounded) is at least FILL. */
const AIM = FILL + 0.02;
/**
 * Plans a drawing in the free field. A short drawing is first scaled up in the type scale (1.15 steps, each text up to its own largest size) until it fills 65% of the free
 * height, then centred; only when every text has reached its largest size and it is still short are the gaps spread (to 65%). Part A (above part()) is centred in the
 * field, part B starts where the engine put the plane.
 */
export function place(st: LayoutStyle, cx: Cx, anchor: 'center' | 'top' | 'bottom', fn: (d: Draw) => void): Draw {
  const f = cx.field;
  const fieldH = f.y1 - f.y0;
  const plan = (k: number) => {
    setScale(k);
    const d = new Draw(st, f, cx);
    fn(d);
    return d;
  };
  const span = (d: Draw) => Math.max(0, d.maxY - Math.min(0, d.minY));
  try {
    let k = cx.k ?? 1;
    if (cx.k === undefined && anchor !== 'top') {
      let prev = span(plan(1));
      if (prev < AIM * fieldH)
        for (const nk of KS.slice(1)) {
          const t = span(plan(nk));
          if (t > 0.92 * fieldH) break;
          k = nk;
          if (t >= AIM * fieldH || Math.abs(t - prev) < 2) break; // filled, or every text is at its largest size
          prev = t;
        }
    }
    const dry = plan(k);
    const part = dry.partFrom !== undefined;
    const total = part ? dry.partFrom! - Math.min(0, dry.minY) : span(dry);
    const gaps = part ? dry.gapSumA : dry.gapSum;
    const scale = anchor !== 'top' && total < AIM * fieldH && gaps > 0 ? Math.min(2.8, 1 + (AIM * fieldH - total) / gaps) : 1;
    const sized = total + (scale - 1) * gaps;
    const start = anchor === 'top' ? f.y0 : anchor === 'bottom' && !part ? Math.max(f.y0, f.y1 - sized - 24) : Math.max(f.y0, Math.round((f.y0 + f.y1) / 2 - sized / 2));
    setScale(k);
    const d = new Draw(st, f, cx);
    d.real = true;
    d.k = k;
    d.gapScale = scale;
    d.y = start;
    fn(d);
    return d;
  } finally {
    setScale(1);
  }
}
/** An accent phrase never starts with an article ("a result" accents "result", "the hoodie" accents "hoodie"); a phrase that is only an article stays as it is. */
export const stripArticle = (p: string): string => {
  const t = p.trim().replace(/[.,;:]+$/, '');
  const out = t.replace(/^(?:(?:a|an|the)\s+)+/i, '');
  return out || t;
};
/** The accent phrases of a slide: the layout's own `accent` field (one phrase or up to 3), else the last word of the headline. */
export const withAccent = (slide0: Record<string, unknown>, headline: string, f: Fields, st: LayoutStyle): Record<string, unknown> => {
  let slide = slide0;
  const list = Array.isArray(f.accent) ? arr(f, 'accent').slice(0, 3) : str(f, 'accent') ? [str(f, 'accent')] : [lastWord(headline)];
  // Round AQ: a phrase that lost its article keeps the phrase as written (`within`), so the highlight goes where the writer meant it ("a frame" is the second "frame")
  const items = list.map((p) => { const t = p.trim().replace(/[.,;:]+$/, ''); const phrase = stripArticle(p); return { phrase, ...(phrase && phrase !== t ? { within: t } : {}) }; }).filter((x) => x.phrase);
  if (!items.length) return slide;
  // a marker bar is matched word by word: a trailing full stop on the headline would stop it from matching the last accent word
  if (st.accentStyle === 'marker' && typeof slide.headline === 'string') slide = { ...slide, headline: slide.headline.replace(/[.,;:]+$/, '') };
  // Round AX D: a style whose accent device is the italic (and not a marker) marks the accent with the italic face on every ground (devices.accentDevices)
  const italic = !!st.deco?.italicAccent && !st.devices.marker && st.accentStyle === 'text' ? { italic: true } : {};
  return { ...slide, accent: items.length === 1 ? { ...items[0], style: st.accentStyle, ...italic } : items.map((x) => ({ ...x, style: st.accentStyle, ...italic })) };
};
/**
 * Round BR: the highlighted phrases of a slide (the `accent` withAccent gives it) in the form the text measure takes (lineTexts, Draw.text's `acc`): the planner measures a headline the way the
 * drawing lays it out, each phrase kept whole on one line with a marker bar's padding. Undefined when the slide has no highlight.
 */
export const accentMeasureOf = (accent: unknown, st: LayoutStyle): { phrases: string[]; within: (string | undefined)[]; marker: boolean } | undefined => {
  const list = (Array.isArray(accent) ? accent : accent ? [accent] : []) as ({ phrase?: string; within?: string } | string)[];
  const items = list.map((a) => (typeof a === 'string' ? { phrase: a, within: undefined } : { phrase: String(a.phrase ?? ''), within: a.within })).filter((x) => x.phrase);
  return items.length ? { phrases: items.map((x) => x.phrase), within: items.map((x) => x.within), marker: st.accentStyle === 'marker' } : undefined;
};
export const kickerOf = (d: Draw, text: string, align: 'left' | 'center', gap = 24) => text && d.text('kicker', text, { size: 48, weight: 600, fill: '$muted', align, lines: 1, gap });
export const mk = (d: Draw, p: Pick<Plan, 'type' | 'fitAs' | 'slide'> & Partial<Plan>): Plan => ({
  // reading order (top to bottom, then left to right): the engine takes a slide's rows in this order, so the slots must come in it (cells set side by side no longer swap their texts)
  slots: [...d.slots].sort(readingOrder),
  shapes: d.shapes.join(''),
  planeShapes: d.planeShapes.join(''),
  span: Math.max(0, d.maxY - Math.min(d.minY, d.maxY)),
  parts: d.partFrom !== undefined ? { hA: Math.max(0, d.partFrom - Math.min(d.minY, d.partFrom)), hB: Math.max(0, d.maxY - (d.partStart ?? d.maxY)) } : undefined,
  stepperPlane: d.hasB,
  k: d.k,
  ...(d.images.length ? { images: d.images } : {}),
  ...(d.centres.length ? { centreIn: d.centres } : {}),
  ...p,
});
