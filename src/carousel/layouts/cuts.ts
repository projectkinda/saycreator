// The Cut: one dominant edge per slide, drawn as a colour plane that may bleed off the canvas. Re-implemented geometry after the four layout families of
// sausi-7/carousels (MIT) - edge-h (plane along the bottom), edge-v (full-height side plane), angle (raked top edge), curve (dome). Static drawing only.
// Adapted from sausi-7/carousels, MIT: the family split and the idea that type keys off the plane edge; the maths below is our own, in px on a 1080 x 1350 slide.
import { contrast } from './draw';
import { accentVisible } from '../colourVisibility';
import type { Cut, Cx, PlaneTone } from './types';

const W = 1080;
const H = 1350;
export const CUT_RATIO: Record<Cut, number> = { plain: 0, 'edge-h': 0.28, 'edge-v': 0.3, angle: 0.28, curve: 0.26 };
/** How far the plane's top edge is below its highest point at the left margin (the rake of an angle, the depth of the dome's shoulder). */
export const RAKE: Record<Cut, number> = { plain: 0, 'edge-h': 0, 'edge-v': 0, angle: 144, curve: 176 };

export interface Geometry {
  cut: Cut;
  /** The free field the layout composes in (a layout with a plane part overrides y1). */
  field: Cx['field'];
  /** SVG of the plane (palette tokens "$plane", stroke "$planeInk" when it needs a drawn edge); empty for plain. */
  plane: (stroke: boolean) => string;
  /** Does a point lie on the plane? */
  on: (x: number, y: number) => boolean;
  /** Where the plane starts at its highest point (y), or the side plane's left edge (x). */
  edge: number;
  /** Bottom of the free field the checks should use for the balance rule. */
  fieldBottom: number;
}

/** The plane and the free field for a cut. `ratio` is how much of the slide the plane takes; `Tover` fixes the plane's top (its highest point) instead. */
export function geometry(cut: Cut, ratio = CUT_RATIO[cut], Tover?: number): Geometry {
  const base = { x0: 48, w: 978, y0: 190, y1: 1190 };
  const stroke = (on: boolean) => (on ? ' stroke="$planeInk" stroke-width="5"' : '');
  if (cut === 'plain') return { cut, field: base, plane: () => '', on: () => false, edge: H, fieldBottom: 1210 };
  if (cut === 'edge-v') {
    const s = Math.round(W * ratio);
    const x = W - s;
    return {
      cut, field: { x0: 48, w: x - 40 - 48, y0: 190, y1: 1190 },
      plane: (st) => `<rect x="${x}" y="-60" width="${s + 60}" height="${H + 120}" fill="$plane"${stroke(st)}/>`,
      on: (px) => px >= x, edge: x, fieldBottom: 1210,
    };
  }
  const T = Tover ?? H - Math.round(H * ratio);
  const bottom = T - 44;
  const field = { x0: 48, w: 978, y0: 190, y1: bottom };
  if (cut === 'edge-h')
    return { cut, field, plane: (st) => `<rect x="-60" y="${T}" width="${W + 120}" height="${H - T + 460}" fill="$plane"${stroke(st)}/>`, on: (_x, y) => y >= T, edge: T, fieldBottom: bottom };
  if (cut === 'angle') {
    const drop = 150;
    return {
      cut, field: { ...field, y1: bottom - 8 },
      plane: (st) => `<path d="M -60 ${T + drop} L ${W + 60} ${T} L ${W + 60} ${H + 460} L -60 ${H + 460} Z" fill="$plane"${stroke(st)}/>`,
      on: (x, y) => y >= T + (drop * (W - x)) / W, edge: T, fieldBottom: bottom - 8,
    };
  }
  // curve: a dome (a wide ellipse whose crown is at T)
  const ry = 760;
  return {
    cut, field,
    plane: (st) => `<ellipse cx="${W / 2}" cy="${T + ry}" rx="${W * 0.72}" ry="${ry}" fill="$plane"${stroke(st)}/>`,
    on: (x, y) => ((x - W / 2) / (W * 0.72)) ** 2 + ((y - (T + ry)) / ry) ** 2 <= 1,
    edge: T, fieldBottom: bottom,
  };
}

// ----- colour: the roles on a surface, the plane, the invert -----
// ----- accent as text: lightened (same hue) when it is under 4.5:1 on a dark surface
export const toHsl = (hex: string): [number, number, number] => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
};
export const fromHsl = (h: number, s: number, l: number): string => {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
};
export const hueOf = (hex: string): number => toHsl(hex)[0];
/** On a dark surface, an accent under `min` as large text is lightened (hue and saturation kept) in 1% steps until it reaches `min`. Unchanged on a light surface or when it already reads. */
export function lightenForText(accent: string, surface: string, min = 4.5): { color: string; changed: boolean } {
  if (contrast(accent, surface) >= min) return { color: accent, changed: false };
  if (contrast('#FFFFFF', surface) <= contrast('#000000', surface)) return { color: accent, changed: false };
  const [h, s, l0] = toHsl(accent);
  for (let l = l0 + 0.01; l <= 0.97; l += 0.01) {
    const c = fromHsl(h, s, l);
    if (contrast(c, surface) >= min) return { color: c, changed: true };
  }
  return { color: accent, changed: false };
}
/**
 * The dark ground an accent has to be lightened for: the LIGHTEST of them (a card on a black ground), because a lightened colour that clears the lightest dark ground clears the others too. For an accent lighter
 * than the grounds this is the ground it read worst on, as before; for an accent darker than every ground (a near-black brand colour on black) the old choice was the darkest ground and the card failed. Round G.
 */
const hardestDark = (grounds: string[], _accent: string, fallback: string): string => grounds.reduce((w, g) => (contrast('#000000', g) > contrast('#000000', w) ? g : w), fallback);
/** The accent as text on a surface: itself when it reads at 4.5:1, a lightened copy on a dark surface, else itself at 3:1, else the text colour. */
export function accentTextOf(accent: string, surface: string, text: string, refs: string[] = []): { accentText: string; accentInk?: string } {
  if (contrast(accent, surface) >= 4.5) return { accentText: accent };
  // A deck has ONE lightened accent: on a dark surface it is lightened until it reads on the hardest dark ground of the deck (`refs`: the ground, the card/tint colour), so the
  // same accent is not pure red on one slide and coral on the next (Shapes off / subtle / bold, tinted slides).
  const isDark = (s: string) => contrast('#FFFFFF', s) > contrast('#000000', s);
  const worst = isDark(surface) ? hardestDark([surface, ...refs.filter(isDark)], accent, surface) : surface;
  const lk = lightenForText(accent, worst);
  if (lk.changed) return { accentText: lk.color, accentInk: lk.color };
  // under 4.5:1 the accent is not used as text: the text colour is (the engine then sets accent phrases on a marker bar)
  return { accentText: text };
}

/**
 * The DISPLAY accent: for big display text (stat numerals, figures, headlines of 96 px and more). It stays as close to the brand colour as it can: the accent itself when it reads
 * 3:1 on the hardest dark ground of the deck, else lightened (same hue) just to 3:1. On a light ground it is the accent when that reads 3:1, else the small-text role.
 */
export function accentDisplayOf(accent: string, surface: string, refs: string[], small: string): string {
  const isDark = (s: string) => contrast('#FFFFFF', s) > contrast('#000000', s);
  const worst = isDark(surface) ? hardestDark([surface, ...refs.filter(isDark)], accent, surface) : surface;
  if (contrast(accent, worst) >= 3) return accent;
  if (isDark(surface)) {
    const lk = lightenForText(accent, worst, 3);
    if (lk.changed) return lk.color;
  }
  return small;
}
/**
 * The small-text accent also has to read on the CARD of its ground (at least 4.5:1): on a light card the accent is darkened (hue and saturation kept, 1% steps) until it reads on the card and
 * on the ground; on a dark card it is lightened. A tinted card under a light page is darker than the page, so an accent that reads on the page can still fail on the card.
 */
export function accentOnCard<T extends { accentText: string; accentInk?: string }>(roles: T, ground: string, card: string): T {
  const min = 4.5;
  const ink = roles.accentText;
  if (contrast(ink, card) >= min && contrast(ink, ground) >= min) return roles;
  const dark = (c: string) => contrast('#FFFFFF', c) > contrast('#000000', c);
  const [h, sat, l0] = toHsl(ink);
  const light = !dark(card) && !dark(ground);
  if (!light && !(dark(card) && dark(ground))) return roles; // a light card on a dark ground (or the reverse): the roles are chosen per surface elsewhere
  for (let k = 1; k <= 60; k++) {
    const c = fromHsl(h, sat, Math.max(0, Math.min(1, l0 + (light ? -1 : 1) * 0.01 * k)));
    if (contrast(c, card) >= min && contrast(c, ground) >= min) return { ...roles, accentText: c, accentInk: c };
  }
  return roles;
}
/** Both accent roles of a surface: the small-text accent (4.5:1) and the display accent (3:1), with the deck's other grounds as `refs`. */
export function accentRolesOf(accent: string, surface: string, text: string, refs: string[] = []): { accentText: string; accentInk?: string; accentDisplay: string } {
  const t = accentTextOf(accent, surface, text, refs);
  return { ...t, accentDisplay: accentDisplayOf(accent, surface, refs, t.accentText) };
}

export interface Roles {
  bg: string;
  text: string;
  muted: string;
  accent: string;
  surface: string;
  onAccent: string;
  /** The accent as text on this surface (the accent when it reads at 3:1, else the text colour). */
  accentText: string;
  /** Set only when the accent had to be lightened to read as text on this surface: that lighter colour (same hue). The accent itself is unchanged. */
  accentInk?: string;
  /** The accent for big display text (96 px and up): the brand colour kept as close as possible, 3:1 on the hardest ground of the deck. */
  accentDisplay: string;
  /** Round J: the brand's second colour on this surface, for small marks only (list numerals, ticks, bullets, underline strokes, small badges). The accent when there is none or it does not show. */
  accent2?: string;
  /** The ink on an accent2 disc (a numeral or a tick inside it). */
  onAccent2?: string;
  /** accent2 used as text (a numeral set in colour). */
  accent2Text?: string;
  /** Round J: the brand's extra colour on this surface, for thin rules and one small decoration. The accent when there is none or it does not show. */
  accent3?: string;
}
type Pal = Record<string, string>;
const mix = (a: string, b: string, t: number): string => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [ar, ag, ab] = p(a);
  const [br, bg, bb] = p(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return ('#' + c(ar, br) + c(ag, bg) + c(ab, bb)).toUpperCase();
};
/** The better of the inks on a surface. */
export const inkOn = (surface: string, inks: string[]): string => inks.reduce((b, c) => (contrast(c, surface) > contrast(b, surface) ? c : b), inks[0]);
/** A quiet ink that still clears `min` on every surface (blends from the quiet colour toward full ink). */
export const quietOn = (ink: string, surfaceOrSurfaces: string | string[], quiet: string, min = 3.2): string => {
  const surfaces = Array.isArray(surfaceOrSurfaces) ? surfaceOrSurfaces : [surfaceOrSurfaces];
  const ok = (c: string) => surfaces.every((s) => contrast(c, s) >= min);
  if (ok(quiet)) return quiet;
  for (const t of [0.75, 0.55, 0.35, 0.15, 0]) {
    const c = mix(ink, quiet, t);
    if (ok(c)) return c;
  }
  return ink;
};
/** The better of the inks on a surface that reaches `min` contrast; when none of them does, pure white or black (whichever reads better). */
export const readableInk = (surface: string, inks: string[], min = 4.5): string => {
  const best = inkOn(surface, inks);
  return contrast(best, surface) >= min ? best : inkOn(surface, [...inks, '#FFFFFF', '#000000']);
};
/**
 * Every role re-derived for a surface colour, so text, muted, accent and surface keep their contrast on it. The text colour is the one with the higher contrast and reaches
 * 4.5:1 (on #CC0000 that is white, not the near-black that only reaches 3.4:1). The accent is the other ink only when it also reaches 4.5:1, else it is the text colour
 * (the engine then sets accent phrases on a marker bar).
 */
export function rolesFor(surface: string, base: Pal): Roles {
  const text = readableInk(surface, [base.text, base.bg, base.onAccent]);
  const other = [base.text, base.bg].find((c) => c !== text);
  const accent = other && contrast(other, surface) >= 4.5 ? other : text;
  const card = mix(surface, text, 0.08);
  return { bg: surface, text, muted: quietOn(text, [surface, card], mix(text, surface, 0.35), 4.5), accent, surface: card, onAccent: readableInk(accent, [text, surface, base.bg, base.text]), ...accentRolesOf(accent, surface, text) };
}

export interface Colours {
  /** Roles on the field and on the plane. */
  F: Roles;
  P: Roles;
  /** The plane drawn needs an edge line (its colour is too close to the field). */
  edge: boolean;
  inverted: boolean;
}
/**
 * The colours of a slide. The plane takes `tone` (accent, surface or the ink colour) and has its own roles (text, muted, accent, surface re-derived for it, so part B on the
 * plane keeps its contrast). `invert: 'full'` swaps field and plane colours; `invert: 'tint'` only moves the field to the surface colour (for flat styles with no planes).
 */
/**
 * Round J: the second and extra colour on a surface. The second colour is used when it shows on the surface AND on its card colour by the main colour's own rule (3.6:1 or OKLab 0.12), the ink
 * on it reads 4.5:1 (a numeral or a tick inside a disc) and, as text, it reads 4.5:1 on the surface; the extra colour when it shows on the surface and the card. Otherwise what is drawn today.
 * With no second or extra colour every role is exactly today's (accent, onAccent, accentText), so a deck without them draws byte for byte as before.
 */
export function secondRoles(r: Roles, second?: string, extra?: string): Required<Pick<Roles, 'accent2' | 'onAccent2' | 'accent2Text' | 'accent3'>> {
  const shows = (c: string) => accentVisible(c, r.bg) && accentVisible(c, r.surface);
  const s = second ? second.toUpperCase() : '';
  const ink = s ? readableInk(s, [r.text, r.bg, '#FFFFFF', '#000000']) : '';
  const okShape = !!s && s !== r.accent.toUpperCase() && shows(s) && contrast(ink, s) >= 4.5;
  const okText = okShape && contrast(s, r.bg) >= 4.5 && contrast(s, r.surface) >= 4.5;
  const x = extra ? extra.toUpperCase() : '';
  const okExtra = !!x && x !== r.accent.toUpperCase() && shows(x);
  return { accent2: okShape ? s : r.accent, onAccent2: okShape ? ink : r.onAccent, accent2Text: okText ? s : r.accentText, accent3: okExtra ? x : r.accent };
}
/** Round BM: the palette an inverted slide's roles are read from: the style's own ink for its inverted ground (invertInk) in place of the ink on the changed accent. */
export const invertBase = (base: Pal): Pal => (base.invertInk ? { ...base, onAccent: base.invertInk } : base);
export function coloursFor(base: Pal, opts: { tone?: PlaneTone; invert?: false | 'full' | 'tint'; /** The deck uses tinted slides (the card colour as a ground). A palette rhythm does not: then the card colour does not decide how light the accent text must be. Default true. */ tints?: boolean }): Colours {
  const tone = opts.tone ?? 'accent';
  const plane0 = tone === 'ink' ? base.text : tone === 'surface' ? base.surface : base.accent;
  const baseRoles: Roles = { bg: base.bg, text: base.text, muted: base.muted, accent: base.accent, surface: base.surface, onAccent: base.onAccent, ...accentOnCard(accentRolesOf(base.accent, base.bg, base.text, opts.tints === false ? [] : [base.surface]), base.bg, base.surface) };
  let F = baseRoles;
  let planeFill = plane0;
  let inverted = false;
  if (opts.invert === 'full') {
    inverted = true;
    // Round BM: an inverted slide on the accent takes the style's own inverted ground when the accent-fill guard changed the accent (absent on every built-in style: the accent, as before)
    F = tone === 'accent' && base.invertGround ? rolesFor(base.invertGround, invertBase(base)) : rolesFor(plane0, base);
    planeFill = base.bg;
  } else if (opts.invert === 'tint' && base.surface !== base.bg) {
    inverted = true;
    F = { ...baseRoles, bg: base.surface, surface: base.bg, muted: quietOn(base.text, [base.surface, base.bg], base.muted, 4.5), ...accentOnCard(accentRolesOf(base.accent, base.surface, base.text, [base.bg]), base.surface, base.bg) };
  }
  const P0 = opts.invert === 'full' ? baseRoles : rolesFor(planeFill, base);
  const P = { ...P0, bg: planeFill, ...accentRolesOf(P0.accent, planeFill, P0.text) };
  return { F: { ...F, ...secondRoles(F, base.accent2, base.accent3) }, P: { ...P, ...secondRoles(P, base.accent2, base.accent3) }, edge: contrast(planeFill, F.bg) < 1.5, inverted };
}
