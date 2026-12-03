// Round N: letterbox bars. A photo (never a screenshot) can carry black bars baked into the file (a film still, a video frame): rows or columns at its edges that are near black AND flat
// (almost no variation across the row). Found when the picture is added, they are cut off before the picture is fitted into a slot (a crop rectangle stored with the picture; the file itself is
// never changed), so the bars are not drawn as part of the photo. A real dark photo (night, silhouettes, dark trees) has detail in its dark rows, so it is never cropped.
// Round BO: flat dark-GREY bars on both sides (a photo padded to another shape by a viewer or a messaging app, then saved) are cropped off the same way, by findGreyBars, under stricter rules.

/** A row is a bar row when its mean luminance (0..255) is under this ... */
export const BAR_LUM = 8;
/** ... and its luminance varies by less than this (standard deviation across the row). */
export const BAR_FLAT = 3;
/** A side counts only when its bars are at least this share of the picture's height (top, bottom) or width (left, right). */
export const BAR_MIN_SHARE = 0.03;
/** The two bars of a pair (top and bottom, or left and right) differ by at most this share of the larger one. */
export const BAR_PAIR = 0.25;
/** The crop never removes more than this share of either side's length in all (a nearly black picture is not "all bars"). */
export const BAR_MAX_SHARE = 0.4;

export interface Bars { top: number; bottom: number; left: number; right: number }
/** `tone`: Round BO, 'grey' when the bars cropped off were dark grey (the note on the picture says so); absent for black bars. */
export interface CropRect { x: number; y: number; w: number; h: number; tone?: 'grey' }

/**
 * Round BO: grey bars. A bar's mean luminance is from BAR_LUM up to GREY_LUM (darker is the black rule's), every row or column of it has a spread under GREY_FLAT and a mean within GREY_FLAT of
 * the outermost one (flat, no gradient), both sides of the pair are there, each from BAR_MIN_SHARE to under BAR_MAX_SHARE (a flat area that goes on that far is not a bar), within GREY_PAIR
 * of the length of each other and within GREY_MATCH in brightness. Read on the full working copy, not on a small one: making a picture smaller averages its grain away, so a grainy dark
 * backdrop would look as flat as a padded bar. A padded bar is one colour (spread 0 to 0.2 measured on real files); a real dark wall or backdrop has grain well over GREY_FLAT.
 */
export const GREY_LUM = 40;
/** Round BO: the spread (standard deviation of luminance) under which a grey row or column is flat; also how far its mean may drift from the outermost one. */
export const GREY_FLAT = 1.5;
/** Round BO: the two grey bars of a pair differ in size by at most this share of the picture's width (left, right) or height (top, bottom). */
export const GREY_PAIR = 0.03;
/** Round BO: the two grey bars of a pair differ in mean luminance by at most this. */
export const GREY_MATCH = 4;
/**
 * Round BO: the soft inner edge of a grey bar. A JPEG stores colour in blocks of 16 px, so the last few lines of a bar take a tint from the photo beside them and are no longer flat; up to this
 * many lines past the flat run are cut too while their mean stays within GREY_EDGE_LUM of the bar's (the photo itself is far from the bar's brightness, so the cut stops where it starts).
 */
export const GREY_EDGE = 16;
export const GREY_EDGE_LUM = 8;

/** Round BO: the flat dark-grey bars of an RGBA image (pixel counts on each side; 0 where a side has none). `axes`: the side pairs to look at (those without black bars). */
export function findGreyBars(d: Uint8ClampedArray, w: number, h: number, axes: { rows: boolean; cols: boolean } = { rows: true, cols: true }): Bars {
  const lum = (i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  const stat = (n: number, at: (k: number) => number): { m: number; sd: number } => {
    let s = 0, s2 = 0;
    for (let k = 0; k < n; k++) { const v = lum(at(k)); s += v; s2 += v * v; }
    const m = s / n;
    return { m, sd: Math.sqrt(Math.max(0, s2 / n - m * m)) };
  };
  const rowAt = (y: number) => stat(w, (x) => (y * w + x) * 4);
  const colAt = (x: number) => stat(h, (y) => (y * w + x) * 4);
  // the flat run from one edge: every line flat, its mean within GREY_FLAT of the outermost line's and inside the grey range
  const run = (at: (k: number) => { m: number; sd: number }, len: number): { n: number; m: number } => {
    const first = at(0);
    if (first.m < BAR_LUM || first.m > GREY_LUM || first.sd >= GREY_FLAT) return { n: 0, m: first.m };
    let n = 1;
    while (n < len * BAR_MAX_SHARE) {
      const s = at(n);
      if (s.sd >= GREY_FLAT || Math.abs(s.m - first.m) > GREY_FLAT || s.m < BAR_LUM || s.m > GREY_LUM) break;
      n++;
    }
    // the soft edge (GREY_EDGE), counted only for a run that is a bar already and kept under BAR_MAX_SHARE
    if (n >= len * BAR_MIN_SHARE) {
      const flat = n;
      while (n < flat + GREY_EDGE && n < len * BAR_MAX_SHARE - 1 && Math.abs(at(n).m - first.m) <= GREY_EDGE_LUM) n++;
    }
    return { n, m: first.m };
  };
  const pair = (a: { n: number; m: number }, b: { n: number; m: number }, len: number): [number, number] =>
    a.n >= len * BAR_MIN_SHARE && b.n >= len * BAR_MIN_SHARE && a.n < len * BAR_MAX_SHARE && b.n < len * BAR_MAX_SHARE && Math.abs(a.n - b.n) <= GREY_PAIR * len && Math.abs(a.m - b.m) <= GREY_MATCH ? [a.n, b.n] : [0, 0];
  const pairOf = (at: (k: number) => { m: number; sd: number }, len: number): [number, number] => {
    const a = run(at, len);
    if (!a.n) return [0, 0];
    return pair(a, run((k) => at(len - 1 - k), len), len);
  };
  const [top, bottom] = axes.rows ? pairOf(rowAt, h) : [0, 0];
  const [left, right] = axes.cols ? pairOf(colAt, w) : [0, 0];
  return { top, bottom, left, right };
}

/** Round BO: one crop from a black-bar crop and a grey-bar crop (each may be null; when both, each keeps the axis it found bars on). */
export function mergeCrops(black: CropRect | null, grey: CropRect | null, W: number, H: number): CropRect | null {
  if (!grey) return black;
  if (!black) return grey;
  const xs = black.x > 0 || black.w < W ? black : grey;
  const ys = black.y > 0 || black.h < H ? black : grey;
  return { x: xs.x, w: xs.w, y: ys.y, h: ys.h, tone: 'grey' };
}

/** The bars of an RGBA image (pixel counts on each side; 0 where a side has none or too little). */
export function findBars(d: Uint8ClampedArray, w: number, h: number): Bars {
  const lum = (i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  const flatDark = (n: number, at: (k: number) => number): boolean => {
    let s = 0, s2 = 0;
    for (let k = 0; k < n; k++) { const v = lum(at(k)); s += v; s2 += v * v; }
    const m = s / n;
    return m < BAR_LUM && Math.sqrt(Math.max(0, s2 / n - m * m)) < BAR_FLAT;
  };
  const row = (y: number) => flatDark(w, (x) => (y * w + x) * 4);
  const col = (x: number) => flatDark(h, (y) => (y * w + x) * 4);
  let top = 0; while (top < h * BAR_MAX_SHARE && row(top)) top++;
  let bottom = 0; while (bottom < h * BAR_MAX_SHARE && row(h - 1 - bottom)) bottom++;
  let left = 0; while (left < w * BAR_MAX_SHARE && col(left)) left++;
  let right = 0; while (right < w * BAR_MAX_SHARE && col(w - 1 - right)) right++;
  // bars come in pairs of about the same size (a letterbox top and bottom, a pillarbox left and right); a dark sky or a dark ground on one side only is part of the photo
  const pair = (a: number, b: number, len: number): [number, number] => (a >= len * BAR_MIN_SHARE && b >= len * BAR_MIN_SHARE && Math.abs(a - b) <= BAR_PAIR * Math.max(a, b) ? [a, b] : [0, 0]);
  const [t, bo] = pair(top, bottom, h);
  const [l, ri] = pair(left, right, w);
  return { top: t, bottom: bo, left: l, right: ri };
}

/** The crop rectangle (in the picture's own pixels, `W` x `H`) that leaves the bars out, from bars found on a copy `w` x `h`; null when there are none. */
export function cropOfBars(b: Bars, w: number, h: number, W: number, H: number): CropRect | null {
  if (!b.top && !b.bottom && !b.left && !b.right) return null;
  const kx = W / w, ky = H / h;
  // one pixel more on each cropped side, so a soft edge of the bar (JPEG ringing) is not kept
  const x = b.left ? Math.ceil((b.left + 1) * kx) : 0, y = b.top ? Math.ceil((b.top + 1) * ky) : 0;
  const x1 = b.right ? Math.floor((w - b.right - 1) * kx) : W, y1 = b.bottom ? Math.floor((h - b.bottom - 1) * ky) : H;
  return x1 - x > W * 0.2 && y1 - y > H * 0.2 ? { x, y, w: x1 - x, h: y1 - y } : null;
}

/** The size the picture is drawn at: its crop when it has one and the person did not ask for the full picture (and it is a photo). */
export function drawnSize(m: { width: number; height: number; crop?: CropRect; fullPicture?: boolean; content?: string }): { width: number; height: number } {
  return m.crop && !m.fullPicture && m.content !== 'screenshot' ? { width: m.crop.w, height: m.crop.h } : { width: m.width, height: m.height };
}
