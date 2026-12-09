// Turns a layout plan into a finished slide by running the EXISTING pipeline: parsePack (the same sanitiser), clampSlots, fitSlots (type scale and floors),
// balanceVertical, resolveCollisions, finalGuards, packSlide (accent phrases with the contrast guard, marker) and stepperSvg. Nothing here re-implements fit, collision,
// balance or accent. New here: the cut (a plane the layout composes around, carrying part B of the layout), invert, density, the profile chrome.
import { drawnHandle } from '../handle';
import { loadFonts } from '../../image-engine/fonts';
import { layoutText } from '../../image-engine/draw/text';
import type { Layer } from '../../image-engine/types';
import { designKey, packSlide, parsePack, slotMetaOf, type SignatureDevices, type StylePack } from '../../reference/pack';
import { markerInk, type RLayer } from '../../reference/recreate';
import { accentWithinAt } from '../../reference/accentWithin';
import { resolveSvgTokens } from '../../reference/faithful';
import { balanceVertical, clampSlots, finalGuards, fitSlots, readingOrder, recurringLayers, recurringMarkup, resolveCollisions, stepperSvg } from '../designed';
import { avatarMarkup, chromeFor, counterToFooter, isPageCounter } from './chrome';
import { measureWidth } from '../../image-engine/draw/text';
import { avoidChrome } from './chromeAvoid';
import { cropRect, parseRef } from './images';
import { containRect, edgeColour, needsContain, SHARP_WHOLE_SHARE, tallSideCut } from './pictureFit';
import { dissolveFill, featherMask } from './dissolve';
import { fillChoice, fillSentence } from './fillSlide';
import { artDevices } from './artDevices';
import { centreButtons } from './buttons';
import { centreTextInBoxes } from './centreBox';
import { accentDevices, behindDevices, insetBoxOf, insetGround, overDevices, shapeBoxesOf, siteText, type Box, type DeviceCtx, type PlacedDevice } from './devices';
import { CUT_RATIO, RAKE, coloursFor, geometry, type Geometry, type Roles } from './cuts';
import { contrast, esc, setWeights } from './draw';
import { cutsOf, layoutDef, withAccent } from './library';
import { validateSlideContent } from './pick';
import { textFitProblems, tightenBox } from './textFits';
import type { Cut, Cx, Fields, Gradient, LayoutStyle, Plan, PlaneTone, PlanImage, Slot } from './types';
import { isPhotoOnly } from './photoOnly';
import { closingLookOf, splitFirst } from './closingLooks';

// Round F, N, U: the feather of a photo drawn whole lives with the dissolve (layouts/dissolve.ts: featherMask, 100 px, none where the photo runs off the slide).
export { FEATHER_BLUR, FEATHER_INSET } from './dissolve';
export interface BuildOpts {
  /** Second pass of a card layout: the real headline height measured on the first drawing (see Plan.hug). */
  hugged?: number;
  /** Second pass of a stacked headline + body: the real laid-out heights measured on the first drawing (see Plan.stack). */
  stackReal?: { ht: number; hb: number };
  handle: string;
  index: number;
  total: number;
  cut?: Cut;
  /** 'full' swaps field and plane colours (full-bleed accent when there is no plane); 'tint' moves the field to the surface colour. */
  invert?: false | 'full' | 'tint';
  /** 'statement' drops the secondary copy and sets the headline up to 232 px (statement, big-question, cta-button). */
  density?: 'normal' | 'statement';
  /** comparison: 'unequal' makes the second card loud and wider. */
  weight?: 'equal' | 'unequal';
  /** title-over-photo: the strength of the scrim (see Cx.scrim). */
  scrim?: number;
  tone?: PlaneTone;
  /** The ground of the style's palette rhythm this slide takes (-1 = the closing ground); default: slide index mod the rhythm length. */
  ground?: number;
  /** Round AF: the person pinned this slide's picture (the picture picker): a picture slot never cuts it to fill (layouts/fillSlide.ts). */
  pinnedPicture?: boolean;
  /** Profile header: the name shown beside the avatar (default: made from the handle) and an optional picture (a data: URL is safest for PNG export). */
  name?: string;
  avatarUrl?: string;
  /** Round Y: the slide is the deck's closing and the person did not set its layout or variant: the code may draw a closing look (closingLooks.ts). */
  closing?: boolean;
}
export interface Built {
  ok: boolean;
  errors: string[];
  svg: string;
  layers: Layer[];
  notes: string[];
  /** The palette the engine drew the slide with: the roles on the surface the headline sits on (plus f* and p* roles for the field and the plane). */
  palette: Record<string, string>;
  fieldBg?: string;
  planeBg?: string;
  plan?: Plan;
  cut: Cut;
  field?: Geometry['field'];
  fieldBottom?: number;
  geometry?: Geometry;
  edgeDrawn?: boolean;
  /** The layout split into a field part and a plane part. */
  partitioned?: boolean;
  /** The pictures drawn on this slide (an image field was set). */
  images?: PlanImage[];
  /** The generic devices drawn on this slide (see reference/deco.ts), with their boxes. */
  devices?: PlacedDevice[];
  /** Round U: the photos on a full-bleed layout that a cover crop would cut by 25% to 40%: filled (cut) or kept whole (the dissolve), and why. */
  fills?: SlideFill[];
  /** Round AA: where each project picture is drawn on the slide (its whole image box: the cover crop, or the photo shown whole), so a face found in the photo can be put on the slide. */
  drawnPictures?: { id: string; x: number; y: number; w: number; h: number }[];
  /** Round AX: the inset card the slide draws (its pictures are clipped to it), when the style has one and the ground differs from its page. */
  insetCard?: { x: number; y: number; w: number; h: number; rx: number };
}
/** Round U: one photo's fill choice on a slide (layouts/fillSlide.ts). */
export interface SlideFill {
  picture: string;
  index: number;
  fill: boolean;
  cut: number;
  sides: 'sides' | 'top and bottom';
  inside: number | null;
  why: 'fills' | 'subject-cut' | 'on' | 'off' | 'unread';
  /** Round V: the window was centred on the saliency box (no focus point set). */
  auto?: boolean;
  /** Round AF (picture slots): the faces found and whether all stay inside the kept part; null when the face finder is not available. */
  faces?: { found: number; inside: boolean } | null;
}

const TOKENS = /\$(accentText|accentDisplay|accent2Text|accent2|accent3|onAccent2|onAccent|bg|text|muted|accent|surface)\b/g;
/** Points the role tokens of a markup at the roles of a surface ('f' field, 'p' plane): $text -> $fText ... */
const toward = (markup: string, surf: 'f' | 'p'): string => markup.replace(TOKENS, (_m, k: string) => '$' + surf + k[0].toUpperCase() + k.slice(1));

/** CSS-style angle to the two ends of an SVG gradient line through the middle of the slide. */
const gradientSvg = (g: Gradient): string => {
  const a = (g.angle * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const f = (n: number) => Math.round(n * 1000) / 1000;
  return '<defs><linearGradient id="bgg" x1="' + f(0.5 - dx / 2) + '" y1="' + f(0.5 - dy / 2) + '" x2="' + f(0.5 + dx / 2) + '" y2="' + f(0.5 + dy / 2) + '">' + g.stops.map((s) => '<stop offset="' + s.at + '" stop-color="' + s.color + '"/>').join('') + '</linearGradient></defs><rect id="bg" width="1080" height="1350" fill="url(#bgg)"/>';
};
const background = (st: LayoutStyle): string => {
  if (st.background === 'gradient' && st.gradient) return gradientSvg(st.gradient);
  const base = '<rect id="bg" width="1080" height="1350" fill="$bg"/>';
  if (st.background === 'glow') return base + '<defs><radialGradient id="glow" cx="0.5" cy="0.36" r="0.75"><stop offset="0" stop-color="$accent" stop-opacity="0.22"/><stop offset="1" stop-color="$accent" stop-opacity="0"/></radialGradient></defs><rect width="1080" height="1350" fill="url(#glow)"/>';
  if (st.background === 'grid') {
    let d = '';
    for (let x = 90; x < 1080; x += 90) d += `M ${x} 0 L ${x} 1350 `;
    for (let y = 90; y < 1350; y += 90) d += `M 0 ${y} L 1080 ${y} `;
    return base + `<path d="${d.trim()}" fill="none" stroke="$muted" stroke-opacity="0.16" stroke-width="2"/>`;
  }
  return base;
};
const slotSvg = (s: Slot, fill: string): string =>
  `<g><text data-role="${s.role}" data-min-size="${s.min}" data-max-lines="${s.lines}" x="${s.align === 'center' ? Math.round(s.x + s.w / 2) : s.x}" y="${Math.round(s.y + s.size * 0.82)}" font-family="${s.font}" font-size="${s.size}" font-weight="${s.weight}" fill="${fill}"${s.align === 'center' ? ' text-anchor="middle"' : ''}>${esc(s.text.split('\n')[0].slice(0, 40) || s.role)}</text></g>`;

export const paletteOf = (st: LayoutStyle): Record<string, string> => {
  const p = st.palette;
  const up = (c: string) => c.toUpperCase();
  const base = { bg: up(p.bg), text: up(p.text), muted: up(p.muted), accent: up(p.accent), surface: up(p.surface) };
  return { ...base, onAccent: up(p.onAccent ?? markerInk(base, base.accent)), ...(p.accent2 ? { accent2: up(p.accent2) } : {}), ...(p.accent3 ? { accent3: up(p.accent3) } : {}), ...(p.invertGround ? { invertGround: up(p.invertGround) } : {}), ...(p.invertInk ? { invertInk: up(p.invertInk) } : {}) };
};
const rolesOf = (r: Roles, p: 'f' | 'p'): Record<string, string> => ({ [p + 'Bg']: r.bg, [p + 'Text']: r.text, [p + 'Muted']: r.muted, [p + 'Accent']: r.accent, [p + 'Surface']: r.surface, [p + 'OnAccent']: r.onAccent, [p + 'AccentText']: r.accentText, [p + 'AccentDisplay']: r.accentDisplay, ...secondOf(r, p) });
/** Round J: the second-colour roles and the role each falls back to. A role equal to its fallback on a surface is written back to the old token name, so a deck without a second colour is byte for byte today's. */
const SECOND: [keyof Roles, keyof Roles][] = [['accent2Text', 'accentText'], ['onAccent2', 'onAccent'], ['accent2', 'accent'], ['accent3', 'accent']];
const tokenName = (k: string, p: 'f' | 'p' | ''): string => (p ? p + k[0].toUpperCase() + k.slice(1) : k);
const differs = (r: Roles, k: keyof Roles, b: keyof Roles): boolean => !!r[k] && r[k] !== r[b];
const secondOf = (r: Roles, p: 'f' | 'p' | ''): Record<string, string> => Object.fromEntries(SECOND.filter(([k, b]) => differs(r, k, b)).map(([k]) => [tokenName(k, p), r[k] as string]));
const stripSecond = (r: Roles): Record<string, string | undefined> => { const o: Record<string, string | undefined> = { ...r }; for (const [k] of SECOND) delete o[k]; return o; };
const foldSecond = (svg: string, r: Roles, p: 'f' | 'p' | ''): string => SECOND.reduce((s, [k, b]) => (differs(r, k, b) ? s : s.replace(new RegExp('\\$' + tokenName(k, p) + '\\b', 'g'), '$' + tokenName(b, p))), svg);

/** Round BW: a stroke this wide or thinner is a thin mark (an outline, a ring, an underline, a rule); a wider one is drawn as a band and counts as a fill. */
const MARK_MAX_WIDTH = 12;
/**
 * Round BW (the hybrid rule): when the accent-fill guard kept a brand colour as a fill but marked it under 3:1 (st.palette.accentMark ...), the thin strokes drawn in that colour take the mark
 * colour; fills (buttons, bars, chips, discs, bands) keep the brand colour. Only on a surface whose accent role is that colour (an inverted surface has other roles). No mark: the svg as it was.
 */
function markStrokes(svg: string, st: LayoutStyle, S: 'f' | 'p', F: Roles, P: Roles): string {
  const pal = st.palette;
  const marks: Record<string, string> = {};
  for (const [k, mk] of [['accent', 'accentMark'], ['accent2', 'accent2Mark'], ['accent3', 'accent3Mark']] as const) {
    const base = pal[k], mark = pal[mk];
    if (!base || !mark) continue;
    for (const [surf, r] of [['f', F], ['p', P]] as const) {
      const role = r[k as keyof Roles] as string | undefined;
      if (!role || role.toUpperCase() !== base.toUpperCase()) continue;
      marks[tokenName(k, surf)] = mark.toUpperCase();
      if (surf === S) marks[k] = mark.toUpperCase();
    }
  }
  if (!Object.keys(marks).length) return svg;
  return svg.replace(/<[a-z]+\b[^>]*\bstroke="\$([A-Za-z0-9]+)"\s+stroke-width="([\d.]+)"[^>]*>/g, (tag, tok: string, w: string) => {
    if (!marks[tok] || Number(w) > MARK_MAX_WIDTH) return tag;
    return tag.replace(`stroke="$${tok}"`, `stroke="${marks[tok]}"`);
  });
}

/** Builds one slide: layout id + variant + fields + style (+ cut, invert, density) -> finished SVG and layers. No model call. */
/** The style of slide i: with a palette rhythm, ground i mod n replaces the palette (and a gradient over it). */
export function groundOf(st: LayoutStyle, index: number, ground?: number): LayoutStyle {
  const r = st.rhythm;
  if (!r || r.length < 2) return st;
  const gi = ground ?? index;
  const g = gi < 0 && st.closing ? st.closing : r[((gi % r.length) + r.length) % r.length];
  const { gradient, ...pal } = g;
  return { ...st, palette: pal, background: gradient ? 'gradient' : st.background === 'gradient' ? 'flat' : st.background, gradient };
}
const HEADLINE_FIELDS = new Set(['headline', 'title', 'question', 'quote', 'subject']);
/** Case transform of the headline fields (and the accent phrases): not kickers, captions, body, handles or counters. */
/** Brands that keep their spelling under a case transform (case-insensitive match, put back to this spelling). */
export const BRANDS = ['Kickstarter', 'YouTube', 'Instagram', 'TikTok', 'LinkedIn', 'iPhone', 'iOS', 'AI'];
const mixedCase = (w: string) => w !== w.toLowerCase() && w !== w.toUpperCase() && w !== w[0].toUpperCase() + w.slice(1).toLowerCase();
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * After the transform, words that must keep their written case are put back: the style's own list and the built-in brands (a canonical spelling: "Kickstarter"), and the words of
 * the carousel's handle / name wherever the slide's text wrote them (their spelling as written: "Quick Flip"). Under upper case only the mixed-case brands (iPhone, YouTube, iOS)
 * are kept: a plain name in capitals is already as written.
 */
export function restoreBrands(orig: string, out: string, mode: 'upper' | 'lower', canon: string[], written: string[]): string {
  if (orig.length !== out.length) return out;
  let res = out;
  const put = (at: number, text: string) => {
    res = res.slice(0, at) + text + res.slice(at + text.length);
  };
  for (const w of canon) {
    if (mode === 'upper' && !mixedCase(w)) continue;
    for (const m of orig.matchAll(new RegExp('(?<![\\p{L}\\p{N}])' + reEsc(w) + '(?![\\p{L}\\p{N}])', 'giu'))) put(m.index ?? 0, w);
  }
  if (mode === 'lower') {
    // the pronoun "I" and its contractions (I'm, I'll, I'd, I've) are always capitals
    for (const m of orig.matchAll(/(?<![\p{L}\p{N}'’])I(?:['’](?:m|ll|d|ve|re))?(?![\p{L}\p{N}])/gu)) put(m.index ?? 0, m[0]);
    const set = new Set(written.map((w) => w.toLowerCase()));
    for (const w of written)
      for (const m of orig.matchAll(new RegExp('(?<![\\p{L}\\p{N}])' + reEsc(w) + '(?![\\p{L}\\p{N}])', 'giu'))) {
        if (m[0] === m[0].toLowerCase()) continue;
        const at = m.index ?? 0;
        // a capital at the start of a sentence is not a brand mark, unless the next word is also a word of the name ("Quick Flip")
        const sentenceStart = at === 0 || /[.!?]\s*$/.test(orig.slice(0, at));
        const next = /^\s+([\p{L}\p{N}]+)/u.exec(orig.slice(at + m[0].length))?.[1]?.toLowerCase();
        if (!sentenceStart || (next && set.has(next))) put(at, m[0]);
      }
  }
  return res;
}
/**
 * The brand and product names and acronyms the person's text writes with capitals in the middle of a sentence (ChatGPT, Claude, AI, PDF, SEO, ROI, iPhone): a lower-case style keeps their capitals.
 * A capital at the start of a sentence or a line is not a mark. The pronoun "I" is handled apart.
 */
export function sourceBrands(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)) {
    const w = m[0];
    if (w === 'I' || /^I['’]/.test(w)) continue;
    const at = m.index ?? 0;
    const before = text.slice(0, at);
    const start = at === 0 || /[.!?]["”')\]]*\s*$/.test(before) || /\n\s*$/.test(before);
    const letters = w.replace(/[^\p{L}]/gu, '');
    if (letters.length >= 2 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) out.add(w);
    else if (letters.length >= 2 && mixedCase(w)) out.add(w);
    else if (!start && /^\p{Lu}/u.test(w) && letters.length >= 3) out.add(w);
  }
  return [...out];
}
/** The words of a handle ("@quick.flip" -> quick, flip) that can be a brand name (3 letters or more). */
export const handleWords = (handle: string): string[] => handle.replace(/^@/, '').split(/[._\-\s]+/).filter((w) => w.length >= 3);
export function caseFields(f: Fields, mode: LayoutStyle['caseStyle'], ex: { canon?: string[]; written?: string[] } = {}): Fields {
  if (!mode || mode === 'none') return f;
  const canon = [...new Set([...(ex.canon ?? []), ...BRANDS])];
  const t = (x: string) => restoreBrands(x, mode === 'upper' ? x.toLocaleUpperCase() : x.toLocaleLowerCase(), mode, canon, ex.written ?? []);
  const out: Fields = { ...f };
  for (const [k, v] of Object.entries(f)) if (HEADLINE_FIELDS.has(k) && typeof v === 'string') out[k] = t(v);
  if (Array.isArray(f.accent)) out.accent = f.accent.map(t);
  else if (typeof f.accent === 'string') out.accent = t(f.accent);
  return out;
}
/** The drawing the engine returns has lost the root tag's attributes: the layout id goes back on it, because the phone check reads it (a prose slide is held to its own 70-word limit, not the 50 of the other slides). */
const withLayoutTag = (svg: string, layoutId: string): string => (/<svg\b[^>]*data-layout=/.test(svg.slice(0, 600)) ? svg : svg.replace(/<svg\b/, () => `<svg data-layout="${layoutId}"`));
export async function buildSlide(layoutId: string, variant: 0 | 1, fields0: Fields, st00: LayoutStyle, o0: BuildOpts): Promise<Built> {
  const o: BuildOpts = { ...o0, handle: drawnHandle(o0.handle) }; // the @yourname placeholder is never drawn
  const st0 = groundOf(st00, o.index, o.ground);
  const fields = caseFields(fields0, st0.caseStyle, { canon: st0.caseExceptions, written: handleWords(o.handle ?? '') });
  const cut = o.cut ?? 'plain';
  // the planner reads the style's weights while it plans (a plan is synchronous)
  const planWith = (variant2: 0 | 1, style: LayoutStyle, cx: Cx) => {
    setWeights(style.weights);
    try {
      return def.plan(fields, variant2, style, cx);
    } finally {
      setWeights(null);
    }
  };
  // Shapes: subtle = a thinner, surface-toned plane; bold = a thicker accent plane
  const pk = st0.planeStrength === 'subtle' ? 0.8 : st0.planeStrength === 'bold' ? 1.18 : 1;
  const colours = coloursFor(paletteOf(st0), { tone: o.tone ?? (st0.planeStrength === 'subtle' ? 'surface' : undefined), invert: o.invert, tints: !((st0.rhythm?.length ?? 0) > 1) });
  const { F, P } = colours;
  // layouts see the style as drawn on the field (an inverted slide has other roles)
  // Round AX D: a style whose accent device is the italic (deco.italicAccent) keeps its accent as italic text when the ground gives the accent the text colour (style-5 on its green
  // ground: both white): the italic face marks the word, as it does on the other grounds, instead of a marker bar. The text colour reads on the ground (4.5:1), so the accent does too.
  const italicKeeps = !!st0.deco?.italicAccent && !st0.devices.marker && F.accent === F.text && contrast(F.text, F.bg) >= 4.5;
  const st: LayoutStyle = { ...st0, background: o.invert && st0.background === 'gradient' ? 'flat' : st0.background, accentStyle: (st0.deco?.gradientText?.length ?? 0) >= 2 ? 'marker' : st0.deco?.penCircle && !st0.devices.marker ? 'text' : italicKeeps ? 'text' : F.accent === F.text || contrast(F.accentInk ?? F.accent, F.bg) < 4.5 ? 'marker' : st0.accentStyle, palette: { bg: F.bg, text: F.text, muted: F.muted, accent: F.accent, surface: F.surface, onAccent: F.onAccent } };
  const fail = (errors: string[]): Built => ({ ok: false, errors, svg: '', layers: [], notes: [], palette: { ...F }, cut });
  const v = validateSlideContent(layoutId, fields);
  if (!v.ok) return fail(v.errors);
  const def = layoutDef(layoutId)!;
  if (!cutsOf(layoutId).includes(cut)) return fail([`${layoutId} does not support the cut "${cut}" (it supports ${cutsOf(layoutId).join(', ')}).`]);
  await loadFonts();
  // Round Y: the closing look, chosen by code from the closing's own text and the style (closingLooks.ts); every other slide has none
  // (read from the person's own text: a lower-case style would hide where a sentence ends; the split point is carried to the cased text, which has the same length)
  const closingLook = o.closing ? closingLookOf(layoutId, fields0, st0, { cut, density: o.density ?? 'normal' }).look : undefined;
  const head0 = typeof fields0.headline === 'string' ? fields0.headline.trim() : '';
  const split0 = closingLook === 'line' ? splitFirst(head0) : null;
  const closingSplit = split0 && typeof fields.headline === 'string' && fields.headline.trim().length === head0.length ? split0.first.length : undefined;
  const mkCx = (field: Cx['field'], extra: Partial<Cx> = {}): Cx => ({ cut, field, density: o.density ?? 'normal', weight: o.weight ?? 'equal', ...(o.scrim !== undefined ? { scrim: o.scrim } : {}), ...(o.hugged !== undefined ? { titleH: o.hugged } : {}), ...(closingLook && closingLook !== 'own' ? { closing: closingLook, ...(closingSplit ? { closingSplit } : {}) } : {}), ...(o.index === 0 ? { first: true } : {}), ...extra });
  const side = { x0: 48, w: 978, y0: 190, y1: 1190 };
  let g!: Geometry;
  let plan!: Plan;
  let partitioned = false;
  // The plane without a part B takes a thin slab; a tall layout gets a thinner one until its content fits.
  const thin = (noPart: boolean) => {
    const ratios = cut === 'edge-v' ? [(CUT_RATIO[cut] * pk), 0.26] : [(CUT_RATIO[cut] * pk), (CUT_RATIO[cut] * pk) - 0.07, (CUT_RATIO[cut] * pk) - 0.13, 0.12];
    g = geometry(cut, ratios[0]);
    plan = planWith(variant, st, mkCx(g.field, { noPart }));
    for (const r of ratios.slice(1)) {
      if (plan.span <= g.field.y1 - g.field.y0 - 4) break;
      g = geometry(cut, r);
      plan = planWith(variant, st, mkCx(g.field, { noPart }));
    }
  };
  if (cut === 'plain') {
    g = geometry('plain');
    plan = planWith(variant, st, mkCx(g.field));
  } else if (cut === 'edge-v') thin(true);
  else {
    // Part B (the second half of the layout) goes on the plane: measure both halves, then set the plane so B starts just inside it.
    const p1 = planWith(variant, st, mkCx(side));
    const hA = p1.parts?.hA ?? 0;
    const hB = p1.parts?.hB ?? 0;
    if (hA > 20 && hB > 20) {
      const rake = RAKE[cut];
      const T = Math.min(Math.round(1350 * (1 - (CUT_RATIO[cut] * pk))), 1190 - hB - 48 - rake);
      if (T - 24 - 190 >= hA) {
        g = geometry(cut, 0, T);
        plan = planWith(variant, st, mkCx({ ...side, y1: T - 24 }, { partTop: T + 48 + rake, k: p1.k }));
        partitioned = true;
      }
    }
    if (!partitioned) thin(true);
  }
  const key = designKey(plan.type);
  const slots = [...plan.slots].sort(readingOrder);
  // Rows (several body slots) take the slide's items in reading order.
  const bodySlots = slots.filter((s) => s.role === 'body');
  const slide: Record<string, unknown> = { ...plan.slide };
  // A highlight the person (or the writer) chose is carried to the drawing by EVERY layout, not only the ones that read it themselves: the engine marks it on the slide's title text.
  // (Without a chosen phrase nothing is added here: the layouts that default to the last word of the headline keep doing so.)
  if (!slide.accent && (Array.isArray(fields.accent) ? fields.accent.length > 0 : typeof fields.accent === 'string' && fields.accent.trim())) Object.assign(slide, withAccent(slide, '', fields, st));
  // Round W: a long prose slide's lead is the person's own first sentence: its closing mark stays (the marker trim above is for written headlines)
  if ((plan.longProse || plan.keepMarks) && typeof plan.slide.headline === 'string') slide.headline = plan.slide.headline;
  if (bodySlots.length >= 2) slide.items = bodySlots.map((s) => s.text);
  // The surface the headline sits on decides the engine's palette (accent phrases are guarded against it); the other surface's tokens point at its own roles.
  const S: 'f' | 'p' = slots.find((s) => s.role === 'title')?.plane ? 'p' : 'f';
  const palette: Record<string, string> = { ...stripSecond(S === 'p' ? P : F), ...secondOf(S === 'p' ? P : F, ''), ...rolesOf(F, 'f'), ...rolesOf(P, 'p'), plane: P.bg, planeInk: P.text } as Record<string, string>;
  const on = (markup: string, surf: 'f' | 'p') => (surf === S ? markup : toward(markup, surf));
  const stepper = plan.stepper ? on(stepperSvg(plan.stepper.steps, plan.stepper.current, plan.stepper.bounds).replace(/Instrument Sans/g, st.fonts.body), plan.stepperPlane ? 'p' : 'f') : '';
  const photo = plan.photo ? on(`<rect data-image-slot="inset" data-mask="rect" data-fit="cover" x="${plan.photo.x}" y="${plan.photo.y}" width="${plan.photo.w}" height="${plan.photo.h}" fill="$surface"/>`, 'f') : '';
  const svg0 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350" data-type="${key}" data-layout="${layoutId}" data-palette='${JSON.stringify(palette)}'>${on(background(st), 'f')}${g.plane(colours.edge)}${on(plan.shapes, 'f')}${on(plan.planeShapes, 'p')}${photo}${slots.map((s) => slotSvg(s, on(s.fill, s.plane ? 'p' : 'f'))).join('')}${stepper}</svg>`;
  const svg = markStrokes(foldSecond(foldSecond(foldSecond(svg0, S === 'p' ? P : F, ''), F, 'f'), P, 'p'), st0, S, F, P);
  const parsed = await parsePack(svg, layoutId + ' ' + variant, palette);
  if (!parsed.ok) return fail(parsed.reasons);
  // The layout's own measured boxes replace the boxes the parser guessed from the sample words.
  let k = 0;
  const idText = new Map<string, string>(); // which text each text layer was planned for (the layer keeps its box and its size)
  const layers = (parsed.pack.designs[key] ?? []).map((l): RLayer => {
    if (l.kind !== 'text') return l;
    const s = slots[k++];
    if (!s) return l;
    idText.set(l.id, s.text);
    return { ...l, x: s.x, y: s.y, width: s.w, height: s.h, text: s.text, style: { ...l.style, size: s.size, weight: s.weight, align: s.align, valign: s.valign ?? 'top', lineHeight: s.lh }, slot: { minSize: s.min, maxLines: s.lines, maxSize: Math.max(s.size, s.min) }, autoFit: { minSize: Math.min(s.min, s.size) } } as RLayer;
  });
  const devices = { ...st.devices, slides: 1, counts: { marker: 0, profileHeader: 0, underline: 0 } } as SignatureDevices;
  let pack: StylePack = { ...parsed.pack, palette, fonts: { headline: st.fonts.headline, body: st.fonts.body }, devices, designs: { ...parsed.pack.designs, [key]: layers }, slotMeta: { ...parsed.pack.slotMeta, [key]: slotMetaOf(layers) } };
  const notes: string[] = [];
  const fills: SlideFill[] = [];
  const drawnPictures: { id: string; x: number; y: number; w: number; h: number }[] = [];
  const problems: string[] = [];
  if (plan.refuse) problems.push(plan.refuse);
  if (!partitioned && cut !== 'plain' && plan.span > g.field.y1 - g.field.y0 + 6) problems.push(`the content is ${Math.round(plan.span)} px tall and the free field above the ${cut} plane is ${Math.round(g.field.y1 - g.field.y0)} px.`);
  // The existing fit, balance, collision and final checks, in the order the Designed mode runs them.
  // Round BR: the plan's pictures (their bleed where they bleed) are limits for the fit step: a slot is never widened or lengthened onto one it was not planned on
  const fitted = fitSlots(clampSlots(pack, key), key, slide, o.handle, plan.fitAs, (plan.images ?? []).map((q) => (q.bleed ? { ...q.bleed } : { x: q.x, y: q.y, w: q.w, h: q.h })));
  problems.push(...fitted.problems);
  notes.push(...fitted.notes);
  pack = fitted.pack;
  // Statement density: the engine's headline cap is 150 px; the planned larger size (up to 232) is put back after the fit.
  const big = slots.find((s) => s.role === 'title' && s.size > 150);
  if (big) {
    const ls = (pack.designs[key] ?? []).map((l) => (l.kind === 'text' && l.name === 'title' ? ({ ...l, x: big.x, width: big.w, height: big.h, style: { ...l.style, size: big.size, lineHeight: big.lh }, slot: { ...l.slot, minSize: 72, maxSize: big.size }, autoFit: { minSize: 72 } } as RLayer) : l));
    pack = { ...pack, designs: { ...pack.designs, [key]: ls }, slotMeta: { ...pack.slotMeta, [key]: slotMetaOf(ls) } };
    notes.push(`statement density: the headline is set at ${big.size} px.`);
  }
  let stackEst: { ht: number; hb: number } | null = null;
  let balanced = plan.noBalance || cut !== 'plain' ? pack : balanceVertical(pack, key, slide, o.handle, plan.fitAs);
  // A headline with its body below it is one block: stacked with the normal gap from the REAL laid-out heights and centred in the band the layout names (against its picture)
  if (plan.stack) {
    const ls = balanced.designs[key] ?? [];
    const tl = ls.find((l) => l.kind === 'text' && l.name === 'title');
    const bl = ls.find((l) => l.kind === 'text' && l.name === 'body');
    if (tl && bl) {
      // the real heights: the text laid out the way the drawing lays it out (balanced lines, the accent phrase kept whole)
      const acc = slide.accent as { phrase?: string; phrases?: string[]; within?: string } | ({ phrase?: string; within?: string } | string)[] | string | undefined;
      // Round AQ: each phrase with the phrase as written (`within`), so the measure marks the same words as the drawing (accentWithin.ts)
      const list: { phrase: string; within?: string }[] = Array.isArray(acc) ? acc.map((a) => ({ phrase: String(a) })) : typeof acc === 'string' ? [{ phrase: acc }] : acc?.phrases ? acc.phrases.map((p) => ({ phrase: p })) : acc?.phrase ? [{ phrase: acc.phrase, within: acc.within }] : [];
      // (a list keeps the old reading: String() of each entry, so a list of {phrase} objects gives no run here, as before)
      const phrases = list.map((x) => x.phrase);
      const runs = phrases.flatMap((p, k) => { const tt = String((tl as { text?: string }).text ?? ''); const inside = accentWithinAt(tt, String(p), (list[k] as { within?: string }).within); const at = inside >= 0 ? inside : tt.toLowerCase().indexOf(String(p).toLowerCase()); return at >= 0 ? [{ start: at, end: at + String(p).length, color: '#000000' }] : []; });
      const ht = o.stackReal?.ht ?? Math.ceil(layoutText({ ...tl, balance: true, ...(runs.length ? { runs } : {}) } as never).height);
      const hb = o.stackReal?.hb ?? Math.ceil(layoutText({ ...bl, balance: true } as never).height);
      stackEst = { ht, hb };
      const y = Math.round(plan.stack.y0 + Math.max(0, (plan.stack.y1 - plan.stack.y0 - (ht + plan.stack.gap + hb)) / 2));
      const moved = ls.map((l) => (l === tl ? ({ ...l, y, height: ht + 2 } as RLayer) : l === bl ? ({ ...l, y: y + ht + plan.stack!.gap, height: hb + 2 } as RLayer) : l));
      balanced = { ...balanced, designs: { ...balanced.designs, [key]: moved }, slotMeta: { ...balanced.slotMeta, [key]: slotMetaOf(moved) } };
    }
  }
  const col = resolveCollisions(balanced, key, slide, o.handle, plan.fitAs);
  problems.push(...col.problems);
  notes.push(...col.notes);
  // Round R: a picture-only slide (photoOnly.ts) has no words by design: the 3-words guard and the empty-card guard do not apply to it (its cells are under its photos)
  if (!isPhotoOnly(layoutId)) problems.push(...finalGuards(col.pack, key, slide, o.handle));
  pack = col.pack;
  // The accent phrase of a big headline (96 px and up) is set in the display accent, a smaller one in the small-text accent.
  {
    const tl = (pack.designs[key] ?? []).find((l) => l.kind === 'text' && l.name === 'title') as { style?: { size: number } } | undefined;
    const roles = S === 'p' ? P : F;
    // a headline set ON A CARD takes the small-text accent whatever its size: the display accent only has to reach 3:1, and the app's phone check wants 4.5:1 on a card
    const onCard = plan.fitAs === 'statement-card' || plan.fitAs === 'headline-card';
    const ink = tl?.style && tl.style.size >= 96 && !onCard ? roles.accentDisplay : roles.accentInk;
    const pal = { ...pack.palette };
    if (ink && ink.toUpperCase() !== roles.accent.toUpperCase()) pal.accentInk = ink;
    else delete pal.accentInk;
    pack = { ...pack, palette: pal };
  }
  // Rows take a slide's items in reading order of THEIR FINAL boxes (the fit steps may have moved a box by a few px): each layer is given the text it was planned for, so side-by-side cells
  // (a figure and its label) never trade texts.
  if (bodySlots.length >= 2) {
    const rowsNow = (pack.designs[key] ?? []).filter((l) => l.kind === 'text' && l.name === 'body').sort(readingOrder);
    const items = rowsNow.map((l) => idText.get(l.id));
    if (rowsNow.length === bodySlots.length && items.every((t): t is string => !!t)) slide.items = items;
  }
  const r = packSlide(pack, plan.type, slide, o.handle);
  if (!r.faithful) return fail(['the drawing could not be made: ' + r.notes.join(' ')]);
  r.layers = r.layers.map((l) => tightenBox(l as never) as never) as typeof r.layers; // a box past the margin that the words do not need is cut back (see tightenBox)
  // A stacked headline + body: when their REAL heights (marker padding, a word too wide) differ from the estimate, stack them again with the real ones.
  if (plan.stack && stackEst && !o.stackReal) {
    const t3 = r.layers.find((l) => l.kind === 'text' && l.name === 'title');
    const b3 = r.layers.find((l) => l.kind === 'text' && l.name === 'body');
    if (t3 && b3) {
      const real = { ht: Math.ceil(layoutText(t3 as never).height), hb: Math.ceil(layoutText(b3 as never).height) };
      if (Math.abs(real.ht - stackEst.ht) > 3 || Math.abs(real.hb - stackEst.hb) > 3) return buildSlide(layoutId, variant, fields0, st00, { ...o, stackReal: real });
    }
  }
  // A card sized to its headline: when the headline's REAL height (marker padding, a word too wide for the box) differs from the planned one, plan it again with the real height so the card hugs the text.
  if (plan.hug !== undefined && o.hugged === undefined && cut === 'plain') {
    const tl2 = r.layers.find((l) => l.kind === 'text' && l.name === 'title');
    const real = tl2 ? Math.ceil(layoutText(tl2 as never).height) + 2 : plan.hug;
    if (Math.abs(real - plan.hug) > 24) return buildSlide(layoutId, variant, fields0, st00, { ...o, hugged: real });
  }
  notes.push(...r.notes);
  // The chrome (profile header, counter, swipe cue) uses the field's roles; an item on the plane takes the plane's ink, one that straddles the plane edge an ink that reads on both.
  const rec0 = chromeFor({ handle: o.handle, name: o.name, index: o.index, total: o.total, profile: !!st.devices.profileHeader, font: st.fonts.body, deco: st.deco, site: st.site });
  // Round AW part 2b: a photo that reaches the top edge keeps the page counter off it: the counter goes to the footer, on the ground, in the style's muted ink when that reads at 4.5:1,
  // else in its text ink
  const rec1 = plan.counterDown
    ? counterToFooter(rec0, st.deco, (t, z) => measureWidth(t, st.fonts.body, 500, z)).map((c) => (isPageCounter(c, st.deco) && c.y > 1200 && contrast(F.muted, F.bg) < 4.5 ? { ...c, fill: '$fText' } : c))
    : rec0;
  const rec = rec1.map((c) => {
    if (c.shape) return c;
    const w = c.text.length * c.size * 0.58;
    const x0 = c.anchor === 'end' ? c.x - w : c.anchor === 'middle' ? c.x - w / 2 : c.x;
    const pts = [[x0, c.y - c.size * 0.8], [x0 + w, c.y - c.size * 0.8], [x0, c.y + c.size * 0.2], [x0 + w, c.y + c.size * 0.2]].filter(([px, py]) => g.on(px, py)).length;
    if (pts === 0) return c;
    if (pts === 4) return { ...c, fill: '$pText' };
    const best = [F.text, F.bg, F.muted, P.text].reduce((m, x) => (Math.min(contrast(x, P.bg), contrast(x, F.bg)) > Math.min(contrast(m, P.bg), contrast(m, F.bg)) ? x : m));
    return { ...c, fill: best };
  });
  let done = r.faithful.replace(/<\/svg>\s*$/i, () => resolveSvgTokens(recurringMarkup(rec, pack), palette) + (o.avatarUrl && st.devices.profileHeader ? avatarMarkup(o.avatarUrl) : '') + '</svg>');
  // the pill buttons: the label centred on its capitals, the arrow centred, equal padding at both ends (layouts/buttons.ts)
  done = centreButtons(done, layoutId);
  // Round BS: the words a layout means to sit in the middle of a box (Plan.centreIn: a card, a plate, a panel, a pill) are centred on their INK, as one group, after the engine has set them
  // (it may set a headline smaller or on fewer lines than the layout planned, which left the group high in its card). Their layers move with them; the boxes are written on the drawing for
  // the check centred-in-box. A layout that declares no box is left as it was.
  if (plan.centreIn?.length) {
    const c = centreTextInBoxes(done, r.layers as unknown as { kind: string; name?: string; x: number; y: number; width: number; height: number }[], plan.centreIn);
    done = c.svg;
    r.layers = c.layers as unknown as typeof r.layers;
  }
  if (plan.bleedLeft) {
    // The giant numeral bleeds off the left edge: drawn further left (the checks still see it inside the margin).
    const doc = new DOMParser().parseFromString(done, 'image/svg+xml');
    doc.querySelectorAll('text').forEach((t) => {
      if (Number(t.getAttribute('font-size')) >= 300) t.querySelectorAll('tspan').forEach((s) => s.setAttribute('x', String(Number(s.getAttribute('x')) - plan.bleedLeft!)));
    });
    done = new XMLSerializer().serializeToString(doc.documentElement);
  }
  // The pictures (an image field): clipped to their slots and drawn behind the text, right after the ground
  // Round 16: no picture reaches under the chrome (the profile header with its avatar, the handle, the page counter, the footer): a picture that would overlap an item of it gives that edge up
  // (the picture area shrinks from the side of the chrome; the picture itself is never cut by moving the chrome over it)
  const planned = avoidChrome(plan.images ?? [], rec);
  // Round V: a picture with a bleed box is drawn in it, out to the slide's edges (under the page chrome); the plan's box (planned) stays what the slide reports as its picture,
  // so the layout placement and the devices do not change
  const pics = planned.map((p, i) => { const b = (plan.images ?? [])[i]?.bleed; return b ? { ...p, x: b.x, y: b.y, w: b.w, h: b.h } : p; });
  if (pics.length) {
    // the crop budget: a picture a cover-crop would cut by more than 10% is drawn whole, on a panel in its own average edge colour
    const whole = new Map<number, { rect: { x: number; y: number; w: number; h: number }; bg: string; photo: boolean; sharp?: number }>();
    const refocus = new Map<number, { fx: number; fy: number }>();
    for (const [i, p] of pics.entries()) {
      const ref = parseRef(p.src);
      if (p.circle || !ref || !needsContain(p, ref)) continue;
      // Round U part 3: on a full-bleed layout a photo may fill its slot (a cover crop up to 40%) when the important part of it stays inside; otherwise it is drawn whole and dissolves
      // Round CC: a tall picture whose sides a crop would cut by more than 10% is drawn whole: no fill cuts its sides
      const tallSide = tallSideCut(p, ref);
      const fc = tallSide ? null : await fillChoice(layoutId, p, ref, p.src, { pinned: !!o.pinnedPicture });
      if (fc) fills.push({ picture: ref.id, index: i, fill: fc.fill, cut: fc.cut, sides: fc.sides, inside: fc.inside, why: fc.why, ...(fc.auto ? { auto: true } : {}), ...(fc.faces !== undefined ? { faces: fc.faces } : {}) });
      if (fc?.fill) {
        // Round V: no focus point set: the fill is drawn centred on the photo's saliency box (the person's own focus point is kept exactly)
        if (fc.auto) refocus.set(i, fc.focus);
        notes.push(`picture ${i + 1}: ${fillSentence(fc)}`);
        continue;
      }
      // Round AD: a photo drawn whole on less than 70% of its slot (the slot the slide reports, not its bleed box) is drawn sharp, whole and centred there, with the style's corner radius, on the
      // flat ground: no blurred mirror and no faded edge
      const slot0 = planned[i] ?? p;
      const inSlot = containRect(slot0, ref, slot0.rx);
      if (ref.photo && (inSlot.w * inSlot.h) / (slot0.w * slot0.h) < SHARP_WHOLE_SHARE - 1e-9) {
        whole.set(i, { rect: inSlot, bg: '', photo: true, sharp: Math.max(12, Math.min(48, st0.radius ?? 28)) });
        if (tallSide) { notes.push(`picture ${i + 1}: a cover-crop would cut more than 10% of the sides of this tall picture (a phone screen), so it is drawn whole and sharp on the ground.`); continue; }
        notes.push(`picture ${i + 1}: a cover-crop would cut more than 25% of this photo and drawn whole it covers ${Math.round(((inSlot.w * inSlot.h) / (slot0.w * slot0.h)) * 100)}% of its slot, so it is drawn whole and sharp on the ground, with rounded corners.`);
        continue;
      }
      const rect = containRect(p, ref, p.rx);
      whole.set(i, { rect, bg: ref.photo ? '#000000' : (await edgeColour(p.src)) ?? '#808080', photo: !!ref.photo });
      if (tallSide) { notes.push(`picture ${i + 1}: a cover-crop would cut more than 10% of the sides of this tall picture (a phone screen), so it is drawn whole and its edges dissolve into the slide.`); continue; }
      notes.push(ref.photo ? `picture ${i + 1}: a cover-crop would cut more than 25% of this photo, so it is drawn whole and its edges dissolve into the slide.` : `picture ${i + 1}: a cover-crop would cut more than 10% of it, so it is drawn whole on a panel of its edge colour.`);
    }
    const markupOf = (list: { p: PlanImage; i: number }[]) => list.map(({ p, i }) => {
      const id = `pic${o.index}x${i}`;
      const clip = p.circle ? `<circle cx="${p.x + p.w / 2}" cy="${p.y + p.h / 2}" r="${p.w / 2}"/>` : `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.rx}"/>`;
      // a project picture (a reference with its natural size) is cropped here, with its focus point and zoom; any other picture is cropped by the browser (centred)
      const w0 = whole.get(i);
      const rf = refocus.get(i), pr0 = parseRef(p.src);
      const cr = w0 ? { x: w0.rect.x, y: w0.rect.y, w: w0.rect.w, h: w0.rect.h } : cropRect(p, rf && pr0 ? { ...pr0, ...rf } : pr0);
      if (pr0 && cr) drawnPictures.push({ id: pr0.id, x: cr.x, y: cr.y, w: cr.w, h: cr.h });
      // Round U: a photo shown whole dissolves into the slide (its mirrored, blurred edge fading into what lies under the slot); a screenshot sits on a flat panel in its edge colour
      const panel = w0?.sharp !== undefined ? '' : w0 ? (w0.photo ? dissolveFill(id, p, w0.rect, p.src, !!p.bleed) : `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.rx}" fill="${w0.bg}"/>`) : '';
      const box = cr ? `x="${Math.round(cr.x * 10) / 10}" y="${Math.round(cr.y * 10) / 10}" width="${Math.round(cr.w * 10) / 10}" height="${Math.round(cr.h * 10) / 10}" preserveAspectRatio="none"` : `x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" preserveAspectRatio="xMidYMid slice"`;
      // Round E, U: a photo shown whole is feathered into its dissolve: a mask (the picture's rectangle moved in, blurred; dissolve.featherMask) fades its edge instead of cutting a hard line. The picture is not moved or resized.
      const feather = !!(w0 && w0.photo && w0.sharp === undefined);
      const maskDef = feather ? featherMask(id, p, w0!.rect, !!p.bleed) : '';
      // Round BR: the text roles the layout PLANNED on this picture (a planned slot crosses the picture's area), read from the plan's own geometry: the finished drawing's text-on-photo check
      // (textOnPhoto, photoContrast.ts) accepts words on the picture only for these roles, so a slot the fit step pushed onto a photo fails it in any layout, a new one too
      const over = [...new Set(plan.slots.filter((q) => Math.min(q.x + q.w, p.x + p.w) - Math.max(q.x, p.x) > 4 && Math.min(q.y + q.h, p.y + p.h) - Math.max(q.y, p.y) > 4).map((q) => q.role))].sort();
      return `<clipPath id="${id}">${w0 ? `<rect x="${w0.rect.x}" y="${w0.rect.y}" width="${w0.rect.w}" height="${w0.rect.h}"${w0.sharp !== undefined ? ` rx="${w0.sharp}"` : ''}/>` : clip}</clipPath>${maskDef}${panel}<image href="${p.src.replace(/&/g, '&amp;')}" ${box} ${feather ? `mask="url(#${id}m)"` : `clip-path="url(#${id})"`} data-text-over="${over.join(' ')}"/>`;
    }).join('');
    const indexed = pics.map((p, i) => ({ p, i }));
    // Round AX: on a style with an inset card (a rounded card of the ground colour on a page of another colour), the card is the slide: every picture is clipped to the card's shape, so
    // none runs past its edge or squares its rounded corners (the card is drawn only where the ground differs from the page)
    const ic = insetBoxOf(st.deco, F.bg);
    const inCard = (s: string) => (s && ic ? `<clipPath id="ic${o.index}"><rect x="${ic.x}" y="${ic.y}" width="${ic.w}" height="${ic.h}" rx="${ic.rx}"/></clipPath><g clip-path="url(#ic${o.index})">${s}</g>` : s);
    // a picture goes right after the ground (the layout's badges and shapes sit over it); a `front` one goes above the plane shapes and cards, below the text
    const back = inCard(markupOf(indexed.filter((q) => !q.p.front)));
    const front = inCard(markupOf(indexed.filter((q) => q.p.front)));
    // (and the scrim title-over-photo lays over its photo, full width: it is part of the photo, so it is clipped to the card too)
    if (ic && back) done = done.replace(/<rect x="0" y="[\d.-]+" width="1080" height="[\d.]+" fill="url\(#scrim[LH]\)"\/>/g, (m) => `<g clip-path="url(#ic${o.index})">${m}</g>`);
    if (back) done = done.replace(/(<rect id="bg"[^>]*\/>)/, (m) => m + back);
    if (front) done = done.includes('<g><text data-role=') ? done.replace('<g><text data-role=', () => front + '<g><text data-role=') : done.replace(/(<rect id="bg"[^>]*\/>)/, (m) => m + front);
  }
  // The generic devices of the style (see reference/deco.ts): behind the content, on the headline's runs, and over the slide where no text is.
  let placed: PlacedDevice[] | undefined;
  if (st.deco) {
    const tl = r.layers.find((l) => l.kind === 'text' && l.name === 'title');
    const roles = S === 'p' ? P : F;
    const boxOf = (l: { x: number; y: number; width: number; height: number; style?: { size: number; lineHeight?: number } }): Box => ({ x: l.x, y: l.y, w: l.width, h: l.height, ...(l.style ? { gap: Math.round(l.style.size * (l.style.lineHeight ?? 1.15)) } : {}) });
    const recLayers = recurringLayers(rec, pack, 'c' + o.index).filter((l) => l.kind === 'text');
    const contentBoxes = r.layers.filter((l) => l.kind === 'text').map(boxOf);
    const shapeBoxes = shapeBoxesOf(done);
    // the thin rule keeps to the lower two thirds only when nothing of the slide is across it; otherwise it sits under the header
    // the thin rule: with 'lower-two-thirds' it sits just above the content (as low as 420 px), so the content keeps the whole field and its size; a rule that would not fit above stays under the header
    const top = Math.min(1350, ...[...contentBoxes, ...shapeBoxes].map((b) => b.y));
    const ruleY = st.deco.rule === 'lower-two-thirds' && cut === 'plain' ? Math.max(140, Math.min(420, Math.round(top - 44))) : 140;
    const deco = { ...st.deco };
    const cx: DeviceCtx = { deco, index: o.index, total: o.total, handle: o.handle, c: { bg: F.bg, text: F.text, muted: F.muted, accent: F.accent, surface: F.surface }, textBoxes: [...contentBoxes, ...recLayers.map(boxOf)], shapeBoxes, site: siteText(st.site), hasAccent: (Array.isArray(fields0.accent) ? fields0.accent.length : fields0.accent ? 1 : 0) > 0, pictureBoxes: (plan.images ?? []).map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h })), ...(tl ? { title: boxOf(tl) } : {}), marker: !!st.devices.marker, fonts: st.fonts, ruleY };
    const bd = behindDevices(cx);
    done = done.replace(/(<rect id="bg"[^>]*\/>)/, (m) => m + bd.svg);
    const ig = insetGround(done, deco, F.bg);
    done = ig.svg;
    const ad = accentDevices(done, { ...cx, c: { ...cx.c, bg: roles.bg, text: roles.text, accent: roles.accent } });
    done = ad.svg;
    const od = overDevices(cx, [...bd.placed, ...ad.placed], shapeBoxes, plan.photo ? { x: plan.photo.x, y: plan.photo.y, w: plan.photo.w, h: plan.photo.h } : undefined);
    // vector art from the preset's pack (deco.art): only where no text, shape or picture is
    const art = artDevices(cx, [...bd.placed, ...ad.placed, ...od.placed], shapeBoxes, planned.map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h })));
    done = done.replace(/<\/svg>\s*$/i, () => ad.over + od.svg + art.over + '</svg>');
    // a glow sits behind ALL content: right after the ground (and the inset card, when the style has one)
    if (art.behind) done = done.replace(ig.applied ? /(<rect id="bg"[^>]*\/><rect [^>]*rx="[\d.]+"[^>]*\/>)/ : /(<rect id="bg"[^>]*\/>)/, (m) => m + art.behind);
    if (st.fonts.headline === 'Playfair Display' || st.fonts.body === 'Playfair Display') done = done.replace(/font-family="Playfair Display"/g, 'font-family="Playfair Display" style="font-variant-numeric:lining-nums"');
    placed = [...bd.placed, ...ad.placed, ...od.placed, ...art.placed];
    notes.push(...bd.notes, ...ad.notes, ...od.notes, ...art.notes);
    if (ig.applied) placed.push({ id: 'inset-card', kind: 'decor', box: { x: deco.insetCard!.margin, y: deco.insetCard!.margin, w: 1080 - 2 * deco.insetCard!.margin, h: 1350 - 2 * deco.insetCard!.margin } });
  }
  // Round BS: once more after the accent devices, which may set the accent words in another face (style-5's italic: the line gets shorter but keeps its left end); a group that is
  // already centred does not move
  if (plan.centreIn?.length && st.deco) {
    const c = centreTextInBoxes(done, r.layers as unknown as { kind: string; name?: string; x: number; y: number; width: number; height: number }[], plan.centreIn);
    done = c.svg;
    r.layers = c.layers as unknown as typeof r.layers;
  }
  // A plane that holds no text and no shape (this layout does not carry content on a plane, or the content did not reach it) is an empty coloured band: the slide is drawn plain instead.
  if (cut !== 'plain') {
    const items = [...r.layers].filter((l) => l.kind !== 'image' && !/background/.test(String(l.name)) && l.height < 700 && (l.kind !== 'text' || (l as unknown as { text?: string }).text));
    const carries = items.some((l) => {
      const hh = l.kind === 'text' ? layoutText(l as never).height : l.height;
      return g.on(l.x + l.width / 2, l.y + hh / 2);
    });
    if (!carries) {
      const plain = await buildSlide(layoutId, variant, fields0, st00, { ...o, cut: 'plain' });
      plain.notes.push(`The ${cut} plane would hold no content, so the slide is drawn with no plane.`);
      return plain;
    }
  }
  // The text-fits rule: the real text boxes stay inside the margins, off the page counter and the swipe footer, and off each other. A drawing that breaks it is not accepted (the layout does not fit this text).
  problems.push(...textFitProblems(r.layers as never, recurringLayers(rec, pack, 'c' + o.index) as never));
  const insetCard = insetBoxOf(st.deco, F.bg);
  return { ...(planned.length ? { images: planned } : {}), ...(fills.length ? { fills } : {}), ...(drawnPictures.length ? { drawnPictures } : {}), ...(insetCard ? { insetCard } : {}), ...(placed ? { devices: placed } : {}), ok: problems.length === 0, errors: problems, svg: plan.closingLook ? withLayoutTag(done, layoutId).replace(/<svg\b/, () => `<svg data-closing-look="${plan.closingLook}"`) : withLayoutTag(done, layoutId), layers: [...r.layers, ...pics.map((p, i): Layer => ({ kind: 'image', id: `c${o.index}-pic${i}`, name: 'picture', role: 'content', x: p.x, y: p.y, width: p.w, height: p.h, rotation: 0, opacity: 1, src: p.src, fit: 'cover' }) as Layer), ...recurringLayers(rec, pack, 'c' + o.index)], notes, palette, fieldBg: F.bg, planeBg: P.bg, plan, cut, field: g.field, fieldBottom: partitioned ? 1210 : g.fieldBottom, geometry: g, edgeDrawn: colours.edge, partitioned };
}
