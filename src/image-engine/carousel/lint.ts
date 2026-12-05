// Phone-size checks for one carousel slide. Every check is pass or fail with a plain sentence.
// Geometry comes from the plan (text is measured with the real loaded fonts); contrast is measured on rendered pixels.
// All limits are working guesses, not measured facts about what performs well. Change them here.
import { elementById } from '../assets/library';
import { layoutText } from '../draw/text';
import { contrast, luminance, parseColor } from '../lint/color';
import type { Pixels } from '../lint/metrics';
import { isMeaningful, linkScore } from '../styles/tags';
import type { Layer, Plan, TextLayer } from '../types';

export const CAROUSEL_LIMITS = {
  /** Smallest text on a 1080 wide slide, px. On a 320 wide phone copy that is about 9.5 px; on a 390 pt phone about 11.5 pt. */
  minTextPx: 32,
  minContrast: 4.5,
  /** Share of the pixels behind a word that must reach minContrast. */
  minContrastShare: 0.95,
  /** Nothing the reader needs may come closer than this to any edge, px at 1080 wide. */
  edgePx: 48,
  /** The left edge of the content must sit on the theme margin, give or take this many px. */
  marginTolerancePx: 6,
  /** Two boxes may overlap by at most this many px in either direction before it counts. */
  slackPx: 2,
  /** Words on a slide that carries body copy (content, step, checklist, before and after): more than this is a warning. */
  wordsWarn: 35,
  /** More than this many words fails the check. */
  wordsFail: 50,
  /** A prose slide (the one layout made for whole paragraphs) is held to this many words of slide text instead, the handle and the page number not counted. */
  proseWordsFail: 70,
};

/** The slide types the words check applies to. Cover, stat, quote and closing slides are short by design. */
export const WORDS_CHECKED_TYPES = ['content', 'step', 'checklist', 'beforeafter'];

export type CarouselLintId = 'fit' | 'size' | 'contrast' | 'orphan' | 'margins' | 'edges' | 'overlap' | 'related' | 'split' | 'words' | 'object' | 'photo-contrast' | 'text-on-photo' | 'centred-in-box';

export interface CarouselLintResult {
  id: CarouselLintId;
  label: string;
  pass: boolean;
  /** A pass that still deserves a look (the words check between its warning and its failing limit). */
  warn?: boolean;
  reason: string;
  measured?: number;
  limit?: number;
}

export const CAROUSEL_CHECK_LABELS: Record<CarouselLintId, string> = {
  fit: 'Text fits its box',
  size: 'Text is big enough',
  contrast: 'Contrast',
  orphan: 'No one-word last line',
  margins: 'Consistent margins',
  edges: 'Nothing near the edge',
  overlap: 'No overlapping elements',
  related: 'Elements match the slide',
  split: 'Elements stay off the split',
  words: 'Not too many words',
  object: 'Object stays off the words',
  'photo-contrast': 'Words on the photo read',
  'text-on-photo': 'Words stay off the photos',
  'centred-in-box': 'Text is centred in its box',
};

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Item {
  /** The layer id, so page chrome can be told apart. */
  lid: string;
  id: string;
  role: 'content' | 'container';
  box: Box;
}

const overlapOf = (a: Box, b: Box) => ({
  w: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
  h: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
});
const contains = (outer: Box, inner: Box, slack: number) =>
  inner.x >= outer.x - slack && inner.y >= outer.y - slack && inner.x + inner.width <= outer.x + outer.width + slack && inner.y + inner.height <= outer.y + outer.height + slack;

/** The box a layer really occupies, including rotation. */
export function layerBox(l: Layer): Box {
  if (!l.rotation) return { x: l.x, y: l.y, width: l.width, height: l.height };
  const a = (l.rotation * Math.PI) / 180;
  const w = Math.abs(l.width * Math.cos(a)) + Math.abs(l.height * Math.sin(a));
  const h = Math.abs(l.width * Math.sin(a)) + Math.abs(l.height * Math.cos(a));
  return { x: l.x + l.width / 2 - w / 2, y: l.y + l.height / 2 - h / 2, width: w, height: h };
}

/** Where the text really is: the lines' widest extent and the block's height. */
export function textInk(l: TextLayer) {
  const block = layoutText(l);
  const lines = block.lines.filter((x) => x.text);
  const x0 = Math.min(...lines.map((x) => x.x));
  const x1 = Math.max(...lines.map((x) => x.x + x.width));
  return { block, box: { x: l.x + x0, y: l.y, width: x1 - x0, height: block.height } as Box };
}

const snippet = (t: string) => `"${t.replace(/\s+/g, ' ').slice(0, 32)}${t.length > 32 ? '…' : ''}"`;
const nameOf = (l: Layer) => (l.kind === 'text' ? snippet(l.text) : `"${l.name ?? l.id}"`);

export interface CarouselLintInput {
  plan: Plan;
  /** The theme's side margin, px. */
  margin: number;
  /** Phone-size copy of the plan with every word made invisible: what the words sit on. */
  phoneBackground: Pixels;
  /** Size of the phone copy divided by the plan's size. */
  phoneScale: number;
  /** The slide's type, so the words check knows whether it applies. Without it the check is skipped. */
  slideType?: string;
}

/** Words the reader has to read: every piece of text except the page chrome (page number, handle strip, dots, swipe cue). */
export function wordCount(plan: Plan): number {
  let n = 0;
  for (const l of plan.layers) {
    if (l.kind !== 'text' || l.role === 'decor' || l.visible === false || /^(page|strip|swipe|dots|handle)/.test(l.id) || /recurring/.test(l.id)) continue;
    n += l.text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  }
  return n;
}

export function lintSlide(input: CarouselLintInput): CarouselLintResult[] {
  const L = CAROUSEL_LIMITS;
  const { plan, margin } = input;
  const { width: W, height: H } = plan.canvas;
  const layers = plan.layers.filter((l) => l.visible !== false);
  // Decorative text (a repeated tape strip) is exempt from every check: it is not meant to be read.
  const texts = layers.filter((l): l is TextLayer => l.kind === 'text' && l.role !== 'decor');
  const out: CarouselLintResult[] = [];
  const res = (id: CarouselLintId, pass: boolean, reason: string, measured?: number, limit?: number) =>
    out.push({ id, label: CAROUSEL_CHECK_LABELS[id], pass, reason, ...(measured === undefined ? {} : { measured }), ...(limit === undefined ? {} : { limit }) });

  const inks = texts.map((t) => ({ layer: t, ...textInk(t) }));

  // 1. fit
  const unfit = inks.filter((i) => !i.block.fits);
  res(
    'fit',
    unfit.length === 0,
    unfit.length === 0
      ? 'Every text fits inside its box.'
      : unfit.map((i) => (i.block.why === 'word-too-wide' ? `${snippet(i.layer.text)} has a word wider than its box.` : `${snippet(i.layer.text)} is taller than its box (${Math.round(i.block.height)} px of text in ${Math.round(i.layer.height)} px). It would be cut off or spill out.`)).join(' '),
  );

  // 2. size
  const smallest = inks.reduce((m, i) => (i.block.size < m.size ? { size: i.block.size, who: i.layer } : m), { size: Infinity, who: texts[0] as TextLayer | undefined });
  const sizeOk = inks.length === 0 || smallest.size >= L.minTextPx;
  res(
    'size',
    sizeOk,
    sizeOk
      ? `Smallest text is ${smallest.size} px (about ${(smallest.size * input.phoneScale).toFixed(1)} px on a 320 px wide phone copy); the minimum is ${L.minTextPx} px.`
      : `${snippet(smallest.who!.text)} is ${smallest.size} px (about ${(smallest.size * input.phoneScale).toFixed(1)} px on a 320 px wide phone copy). The minimum is ${L.minTextPx} px.`,
    smallest.size === Infinity ? undefined : smallest.size,
    L.minTextPx,
  );

  // 3. contrast, measured on pixels with the words removed
  const px = input.phoneBackground;
  let worst = { share: 1, ratio: Infinity, text: '' };
  for (const i of inks) {
    const t = i.layer;
    const hl = t.highlight;
    const marked = new Set((hl?.words ?? []).map((w) => w.toLowerCase()));
    for (const line of i.block.lines)
      // Round AP: measured as it is DRAWN (fabric-adapter): a line with pieces is drawn piece by piece, each in its own colour (or the text colour); otherwise word by word, a highlighted
      // word in the highlight's text colour. Before, a word was measured in one colour, so a list number drawn in the text colour on a highlight bar ("3." on "3. frame") passed.
      // (a piece that is only space draws nothing: it is not measured)
      for (const w of (line.segments ? line.segments.filter((g) => /\S/.test(g.text)).map((g) => ({ text: g.text, x: g.x, width: g.width, colour: g.color ?? t.style.color })) : line.words.map((x) => ({ text: x.text, x: x.x, width: x.width, colour: x.highlighted && hl?.textColor ? hl.textColor : t.style.color })))) {
        const colour = w.colour;
        const tl = luminance(...parseColor(colour).rgb);
        const mid = t.y + line.y + i.block.lineStep / 2;
        const r = { x: (t.x + w.x) * input.phoneScale, y: (mid - i.block.size * 0.34) * input.phoneScale, w: Math.max(1, w.width * input.phoneScale), h: Math.max(1, i.block.size * 0.64 * input.phoneScale) };
        let good = 0;
        let n = 0;
        let min = Infinity;
        for (let y = Math.max(0, Math.floor(r.y)); y < Math.min(px.height, Math.ceil(r.y + r.h)); y++)
          for (let x = Math.max(0, Math.floor(r.x)); x < Math.min(px.width, Math.ceil(r.x + r.w)); x++) {
            const k = (y * px.width + x) * 4;
            const c = contrast(tl, luminance(px.data[k], px.data[k + 1], px.data[k + 2]));
            n++;
            if (c >= L.minContrast) good++;
            if (c < min) min = c;
          }
        if (n === 0) continue;
        const share = good / n;
        if (share < worst.share || (share === worst.share && min < worst.ratio)) worst = { share, ratio: min, text: w.text };
        void marked;
      }
  }
  const contrastOk = worst.share >= L.minContrastShare;
  res(
    'contrast',
    contrastOk,
    contrastOk
      ? `Every word reaches ${L.minContrast}:1 on what is behind it (lowest sampled: ${worst.ratio === Infinity ? 'n/a' : worst.ratio.toFixed(1) + ':1'}).`
      : `The word "${worst.text}" only reaches ${L.minContrast}:1 over ${Math.round(worst.share * 100)}% of the pixels behind it (lowest sampled ${worst.ratio.toFixed(1)}:1). Needs ${L.minContrast}:1 over ${Math.round(L.minContrastShare * 100)}%.`,
    worst.ratio === Infinity ? undefined : Math.round(worst.ratio * 10) / 10,
    L.minContrast,
  );

  // 4. one-word last line
  const orphans = inks.filter((i) => i.block.lines.length >= 2 && i.block.lines[i.block.lines.length - 1].words.length === 1);
  res(
    'orphan',
    orphans.length === 0,
    orphans.length === 0 ? 'No text ends on a line with a single word.' : orphans.map((i) => `${snippet(i.layer.text)} ends with "${i.block.lines[i.block.lines.length - 1].text}" alone on the last line.`).join(' '),
  );

  // Items that must be kept clear of each other and of the edges.
  const items: Item[] = [];
  for (const i of inks) items.push({ lid: i.layer.id, id: nameOf(i.layer), role: 'content', box: i.box });
  for (const l of layers) {
    if (l.kind === 'text') continue;
    const role = l.role ?? (l.id === 'bg' ? 'decor' : 'content');
    if (role === 'decor') continue;
    items.push({ lid: l.id, id: nameOf(l), role, box: layerBox(l) });
  }

  // 5. margins
  const left = Math.min(...items.map((i) => i.box.x));
  const right = Math.max(...items.map((i) => i.box.x + i.box.width));
  const top = Math.min(...items.map((i) => i.box.y));
  const tol = L.marginTolerancePx;
  const problems: string[] = [];
  if (items.length === 0) problems.push('Nothing is on the slide.');
  else {
    // Centred slides have no left edge to sit on the margin; they pass when the left and right gaps match and are at least the margin.
    // Page chrome (dots, page number, top strip) is left out when asking whether the rest is centred.
    const core = items.filter((x) => !/^(page|strip|swipe|dots)/.test(x.lid));
    const cl = Math.min(...core.map((x) => x.box.x));
    const cr = Math.max(...core.map((x) => x.box.x + x.box.width));
    const centred = core.length > 0 && cl >= margin - tol && Math.abs(cl - (W - cr)) <= 2 * tol;
    if (Math.abs(left - margin) > tol && !centred) problems.push(`The content starts ${Math.round(left)} px from the left edge; the theme's margin is ${margin} px.`);
    if (right > W - margin + tol) problems.push(`The content reaches ${Math.round(W - right)} px from the right edge; the theme's margin is ${margin} px.`);
    if (top < margin - tol) problems.push(`The content starts ${Math.round(top)} px from the top; the theme's margin is ${margin} px.`);
  }
  res('margins', problems.length === 0, problems.length === 0 ? `Content sits on the ${margin} px margin (left ${Math.round(left)} px, right ${Math.round(W - right)} px, top ${Math.round(top)} px).` : problems.join(' '), Math.round(left), margin);

  // 6. edges
  const near = items
    .map((i) => ({ i, d: Math.min(i.box.x, i.box.y, W - (i.box.x + i.box.width), H - (i.box.y + i.box.height)) }))
    .filter((e) => e.d < L.edgePx)
    .sort((a, b) => a.d - b.d);
  res(
    'edges',
    near.length === 0,
    near.length === 0 ? `Nothing is closer than ${L.edgePx} px to an edge.` : `${near[0].i.id} is ${Math.round(Math.max(0, near[0].d))} px from the edge (at least ${L.edgePx} px needed).${near.length > 1 ? ` ${near.length - 1} more are too close.` : ''}`,
    Math.round(Math.max(0, near[0]?.d ?? 0)),
    L.edgePx,
  );

  // 7. overlap
  const clashes: string[] = [];
  for (let a = 0; a < items.length; a++)
    for (let b = a + 1; b < items.length; b++) {
      const p = items[a];
      const q = items[b];
      const o = overlapOf(p.box, q.box);
      if (o.w <= L.slackPx || o.h <= L.slackPx) continue;
      if (p.role === 'container' && q.role === 'container') {
        if (!contains(p.box, q.box, L.slackPx) && !contains(q.box, p.box, L.slackPx)) clashes.push(`${p.id} overlaps ${q.id}.`);
      } else if (p.role === 'container' || q.role === 'container') {
        const [box, thing] = p.role === 'container' ? [p, q] : [q, p];
        if (!contains(box.box, thing.box, L.slackPx)) clashes.push(`${thing.id} sticks out of ${box.id}.`);
      } else clashes.push(`${p.id} overlaps ${q.id}.`);
    }
  res('overlap', clashes.length === 0, clashes.length === 0 ? 'No two elements overlap.' : clashes.slice(0, 3).join(' ') + (clashes.length > 3 ? ` (${clashes.length - 3} more)` : ''), clashes.length, 0);

  // 8. related: only judged when the slide says what it is about (meta.elementTags). A picture of a thing needs a link to those
  // tags; pure decoration (arrows, squiggles, tape) says nothing, so it is never "unrelated".
  const slideTags = plan.meta?.elementTags;
  if (slideTags && slideTags.length > 0) {
    const unrelated: string[] = [];
    for (const l of layers) {
      if (l.kind !== 'element') continue;
      const info = elementById(l.element);
      if (!info || !isMeaningful(info)) continue;
      if (linkScore(slideTags, info.tags) === 0) unrelated.push(`${l.element} (${info.tags.slice(0, 3).join(', ')})`);
    }
    res('related', unrelated.length === 0, unrelated.length === 0 ? `Every picture links to this slide's tags (${slideTags.join(', ')}), or is plain decoration.` : `Unrelated element: ${unrelated.join('; ')} has no link to this slide's tags (${slideTags.join(', ')}).`, unrelated.length, 0);
  }

  // 9. split: on a slide that splits in two, no picture may cross the split line or sit near its arrow button.
  const clear = plan.meta?.keepClear;
  if (clear && clear.length > 0) {
    const hits: string[] = [];
    for (const l of layers) {
      if (l.kind !== 'element') continue;
      const b = layerBox(l);
      for (const k of clear) {
        if (b.x < k.x + k.width && b.x + b.width > k.x && b.y < k.y + k.height && b.y + b.height > k.y) hits.push(`${l.element} ${k.name === 'split' ? 'crosses the split' : 'sits too close to the arrow button'}`);
      }
    }
    const uniq = [...new Set(hits)];
    res('split', uniq.length === 0, uniq.length === 0 ? 'No picture crosses the split or sits near its arrow button.' : `Element crosses the split: ${uniq.join('; ')}.`, uniq.length, 0);
  }

  // 10. words: a slide that carries body copy must be short enough to read at a glance. Between the two limits it passes with a warning.
  if (input.slideType && WORDS_CHECKED_TYPES.includes(input.slideType)) {
    const n = wordCount(plan);
    const fail = n > L.wordsFail;
    const warn = !fail && n > L.wordsWarn;
    out.push({
      id: 'words',
      label: CAROUSEL_CHECK_LABELS.words,
      pass: !fail,
      ...(warn ? { warn: true } : {}),
      reason: fail ? `This slide has ${n} words, over the limit of ${L.wordsFail}. Nobody reads that much on a swipe: cut it down, or split it into two slides.` : warn ? `This slide has ${n} words. More than ${L.wordsWarn} is a lot for one swipe, and more than ${L.wordsFail} fails this check. Try to shorten it.` : `This slide has ${n} words (a warning above ${L.wordsWarn}, a failure above ${L.wordsFail}).`,
      measured: n,
      limit: L.wordsFail,
    });
  }

  // 11. object: a picture the person placed (a product, a sticker) must not sit on top of any words. Its box is the whole picture,
  // transparent corners included, so the check is a little strict.
  const obj = layers.find((l) => l.id === 'object' && l.kind === 'image');
  if (obj) {
    const ob = layerBox(obj);
    const hit = inks.filter((i) => {
      const o = overlapOf(ob, i.box);
      return o.w > L.slackPx && o.h > L.slackPx;
    });
    res('object', hit.length === 0, hit.length === 0 ? 'The object does not cover any words.' : `The object covers ${hit.slice(0, 2).map((i) => snippet(i.layer.text)).join(' and ')}${hit.length > 2 ? ` and ${hit.length - 2} more` : ''}. Move it, make it smaller, or use Place automatically.`, hit.length, 0);
  }

  return out;
}
