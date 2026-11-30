// Round AW part 2: when a photo may run out to the top and side edges of the slide (photo-top-bleed). Measured on the slide as drawn: the photo must be the person's own (not a stand-in, not a
// screenshot), not a 2:3 or taller portrait, cut by at most 40% to fill the band, with its important part (the saliency box, 90% of it) and every face inside what the band shows. The page counter
// is not on the photo (Round AW part 2b: it goes to the footer), so nothing is refused for sitting under it. The contrast of any chrome still on the photo (a handle) is settled by the caller
// (designLibrary.bleedRefusal: Round V's repair must reach 4.5:1). Each refusal is one plain sentence the picker shows. No model call.
import { facesOf } from './faceFind';
import { salientBox, SALIENT_KEEP } from './layouts/fillSlide';
import { parseRef } from './layouts/images';
import { pictureReadable } from './layouts/pictureFit';
import type { Built } from './layouts';

export const BLEED_LAYOUT = 'photo-top-bleed';
/** The most a photo may lose (width or height) to fill the band. */
export const BLEED_MAX_CUT = 0.4;
/** A portrait narrower than this (width / height) is refused: 2:3 (0.667) and taller. 3:4 and 4:5 are tried (the cut decides). */
export const BLEED_MIN_ASPECT = 0.7;

export const BLEED_WHY = {
  standIn: 'Only your own photos run out to the slide\'s edges; this picture is a stand-in.',
  screenshot: 'A screenshot never runs out to the slide\'s edges.',
  tall: 'This photo is too tall (2:3 or taller): the band at the top would cut away more than 40% of it.',
  cut: (pct: number) => `The band at the top would cut away ${pct}% of this photo (the most is 40%).`,
  subject: 'The band at the top would cut off the important part of this photo.',
  face: 'The band at the top would cut off a face in this photo.',
  contrast: 'The handle at the top would not read on this photo, even on a plate.',
  // Round BB: a picture that cannot be read is refused (a face or the important part cut off by the band cannot be ruled out)
  unread: 'The picture could not be read, so the band at the top cannot be checked.',
};

/** What a picture can never be in photo-top-bleed, before any drawing: a stand-in, a screenshot, a 2:3 or taller portrait. null: it may be tried. */
export function bleedPictureRefusal(src: string, p?: { width: number; height: number; content?: string }): string | null {
  const ref = parseRef(src);
  if (p?.content === 'screenshot') return BLEED_WHY.screenshot;
  if (!ref?.photo) return BLEED_WHY.standIn;
  const w = p?.width ?? ref.w, h = p?.height ?? ref.h;
  if (w && h && w / h < BLEED_MIN_ASPECT - 1e-9) return BLEED_WHY.tall;
  return null;
}

/** The photo of a drawn photo-top-bleed slide: refused (a plain sentence) or null. The chrome's contrast is not looked at here. */
export async function bleedPhotoRefusal(b: Pick<Built, 'images' | 'fills' | 'drawnPictures' | 'insetCard'>, src: string, p?: { width: number; height: number; content?: string }): Promise<string | null> {
  const first = bleedPictureRefusal(src, p);
  if (first) return first;
  const ref = parseRef(src)!;
  const box = b.images?.[0];
  const dp = b.drawnPictures?.find((x) => x.id === ref.id);
  if (!box || !dp) return null;
  const band = box.y + box.h;
  // the cover cut of the photo in the band (1080 x band, from the top edge), from its own size
  const w = p?.width ?? ref.w, h = p?.height ?? ref.h;
  if (w && h) {
    const a = w / h, s = 1080 / band;
    const cut = Math.max(1 - a / s, 1 - s / a);
    if (cut > BLEED_MAX_CUT + 1e-6) return BLEED_WHY.cut(Math.round(cut * 100));
  }
  // Round BB: a picture that cannot be read: nothing below can be checked (and the fill rule keeps such a photo whole, which would read as "the important part" cut)
  if (!(await pictureReadable(src))) return BLEED_WHY.unread;
  // a photo the drawing kept whole (the fill rule said the cut would take what matters) does not run to the edges
  const fill = b.fills?.find((f) => f.picture === ref.id);
  if (fill && !fill.fill) return BLEED_WHY.subject;
  if (dp.y > 1 || dp.w < 1079) return BLEED_WHY.subject;
  // the important part and the faces, on the slide: inside what the band shows
  const toSlide = (u: { x0: number; y0: number; x1: number; y1: number }) => ({ x0: dp.x + u.x0 * dp.w, x1: dp.x + u.x1 * dp.w, y0: dp.y + u.y0 * dp.h, y1: dp.y + u.y1 * dp.h });
  const area = (r: { x0: number; y0: number; x1: number; y1: number }) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
  const clip = (r: { x0: number; y0: number; x1: number; y1: number }, c: { x0: number; y0: number; x1: number; y1: number }) => ({ x0: Math.max(r.x0, c.x0), y0: Math.max(r.y0, c.y0), x1: Math.min(r.x1, c.x1), y1: Math.min(r.y1, c.y1) });
  // (Round AX: on an inset card the photo is clipped to the card: what shows is the band inside the card)
  const ic = b.insetCard;
  const shown = ic ? { x0: ic.x, y0: ic.y, x1: ic.x + ic.w, y1: Math.min(band, ic.y + ic.h) } : { x0: 0, y0: 0, x1: 1080, y1: band };
  const sb = await salientBox(src, ref.fx, ref.fy);
  if (sb) {
    const s = toSlide(sb);
    const a = area(s);
    if (a > 0 && area(clip(s, shown)) / a < SALIENT_KEEP - 1e-9) return BLEED_WHY.subject;
  }
  for (const f of (await facesOf(src)) ?? []) {
    const s = toSlide(f);
    if (s.x0 < shown.x0 - 1 || s.x1 > shown.x1 + 1 || s.y0 < shown.y0 - 1 || s.y1 > shown.y1 + 1) return BLEED_WHY.face;
  }
  return null;
}
