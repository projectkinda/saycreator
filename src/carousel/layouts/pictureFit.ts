// The crop budget (Round 13): a picture that a cover-crop would cut by more than 10% of its width or height is drawn WHOLE (contain) on a panel in its own average edge colour, so no edge content is
// lost (a screenshot's left column, a logo in a corner). A picture the person zoomed (z above 1) keeps the crop they chose.
import { resolvePictureRef } from '../../reference/faithful';
import type { PicRef } from './images';

export const CROP_BUDGET = 0.1;
/** A photo (not a screenshot) may lose more: 25%. Beyond it the whole photo is shown, and its edges dissolve into the slide (Round U, layouts/dissolve.ts). */
export const PHOTO_CROP_BUDGET = 0.25;
/**
 * Round AD: a photo drawn whole that covers less than this share of its slot is drawn SHARP on the flat ground (the style's corner radius, no blurred mirror, no faded edge): a small
 * photo in a wide blur looked like a low-quality picture. At this share or more it still dissolves into the slide (Round U).
 */
export const SHARP_WHOLE_SHARE = 0.7;
type Slot = { x: number; y: number; w: number; h: number };
/** The share of the picture's width and height that a cover-crop at zoom 1 removes (0 when the picture has the slot's shape). Null for a picture with no known size. */
export function coverLoss(slot: Slot, ref: PicRef | null): { w: number; h: number } | null {
  if (!ref || !ref.w || !ref.h) return null;
  const s = Math.max(slot.w / ref.w, slot.h / ref.h);
  return { w: Math.max(0, 1 - slot.w / (ref.w * s)), h: Math.max(0, 1 - slot.h / (ref.h * s)) };
}
/**
 * Round CC: a tall picture (0.62 wide or narrower: a phone screen, a story) loses no more than 10% of its WIDTH (a screenshot's budget), even when its pixels read as a photo: past that it is
 * drawn whole. Report 27's 720x1280 Wrapped screenshot was read as a photo and drawn with 22% of its width cut, so the words at its edges were cut. A cut of its top and bottom keeps the
 * photo budget (it takes whole lines: a status bar, a margin). A switch for before/after comparisons; the app never turns it off.
 */
export const tallCropRule = { on: true };
/** Round CC: the width / height at or under which a picture is tall (photoShape.TALL_SHOT_ASPECT). */
const TALL_ASPECT = 0.62;
/** Round CC: a tall photo whose sides a cover-crop would cut by more than 10%. */
export const tallSideCut = (slot: Slot, ref: PicRef | null): boolean => {
  if (!tallCropRule.on || !ref || ref.z > 1 || !ref.photo || !ref.w || !ref.h || ref.w / ref.h > TALL_ASPECT) return false;
  return (coverLoss(slot, ref)?.w ?? 0) > CROP_BUDGET + 1e-6;
};
/** Whether the budget says "draw the whole picture". */
export const needsContain = (slot: Slot, ref: PicRef | null): boolean => {
  if (!ref || ref.z > 1) return false;
  const l = coverLoss(slot, ref);
  return (!!l && Math.max(l.w, l.h) > (ref.photo ? PHOTO_CROP_BUDGET : CROP_BUDGET) + 1e-6) || tallSideCut(slot, ref);
};
/** The picture drawn whole inside the slot, centred. `rx` is the slot's corner radius: the picture keeps inside it by 30% of the radius on every side, so a rounded corner never cuts one of its corners. */
export function containRect(slot0: Slot, ref: PicRef, rx = 0): Slot {
  const ins = Math.round(rx * 0.3);
  const slot = { x: slot0.x + ins, y: slot0.y + ins, w: slot0.w - 2 * ins, h: slot0.h - 2 * ins };
  const s = Math.min(slot.w / ref.w!, slot.h / ref.h!);
  const w = ref.w! * s, h = ref.h! * s;
  return { x: slot.x + (slot.w - w) / 2, y: slot.y + (slot.h - h) / 2, w, h };
}
const pixCache = new Map<string, { w: number; h: number; d: Uint8ClampedArray } | null>();
/** The pixels of a project picture, at most 400 px on its long side (cached per picture). Null when it cannot be read. Round BB: a failed read is not cached, so the next call reads
 * again (a picture still loading, or a resolver set later, is read once it can be); a successful read stays cached. */
export async function photoPixels(src: string): Promise<{ w: number; h: number; d: Uint8ClampedArray } | null> {
  const key = src.split('#')[0];
  if (pixCache.has(key)) return pixCache.get(key)!;
  let out: { w: number; h: number; d: Uint8ClampedArray } | null = null;
  try {
    const data = await resolvePictureRef(src);
    if (data) {
      const bm = new Image();
      bm.src = data;
      await bm.decode();
      const bw = bm.naturalWidth || 1, bh = bm.naturalHeight || 1;
      const k = Math.min(1, 400 / Math.max(bw, bh));
      const w = Math.max(4, Math.round(bw * k)), h = Math.max(4, Math.round(bh * k));
      const c = new OffscreenCanvas(w, h);
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(bm, 0, 0, w, h);
      out = { w, h, d: g.getImageData(0, 0, w, h).data };
    }
  } catch {
    out = null;
  }
  if (out) pixCache.set(key, out);
  return out;
}
/** Round BB: whether a project picture can be read (its pixels): the photo card and the band at the top cannot check a face or the subject of a picture that cannot. */
export const pictureReadable = async (src: string): Promise<boolean> => !!(await photoPixels(src));
const cache = new Map<string, string | null>();
/** The average colour of the outer ring of a project picture (about 2% of its size), as #rrggbb; null when the picture cannot be read. */
export async function edgeColour(src: string): Promise<string | null> {
  const key = src.split('#')[0];
  if (cache.has(key)) return cache.get(key)!;
  let out: string | null = null;
  try {
    const data = await resolvePictureRef(src);
    if (data) {
      // an <img> reads every picture type the project holds (an SVG test picture too, which createImageBitmap refuses)
      const bm = new Image();
      bm.src = data;
      await bm.decode();
      const bw = bm.naturalWidth || 1, bh = bm.naturalHeight || 1;
      const k = Math.min(1, 240 / Math.max(bw, bh));
      const w = Math.max(4, Math.round(bw * k)), h = Math.max(4, Math.round(bh * k));
      const c = new OffscreenCanvas(w, h);
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(bm, 0, 0, w, h);
      const ring = Math.max(1, Math.round(Math.min(w, h) * 0.02));
      const px = g.getImageData(0, 0, w, h).data;
      let r = 0, gg = 0, b = 0, n = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (x >= ring && x < w - ring && y >= ring && y < h - ring) continue;
        const i = (y * w + x) * 4;
        if (px[i + 3] < 8) continue;
        r += px[i]; gg += px[i + 1]; b += px[i + 2]; n++;
      }
      if (n) out = '#' + [r, gg, b].map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('');
    }
  } catch {
    out = null;
  }
  // Round BB: a failed read is not cached (read again next time); a colour is
  if (out) cache.set(key, out);
  return out;
}
