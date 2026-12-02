// Round AR: photo-card (a full-bleed photo with the words on a card at the bottom or the top). The card must not sit on the photo's subject: the subject is the photo's saliency box and every
// face the face finder sees (the same two as the picture slots of Round AF, fillSlide.ts). Measured on the slide as drawn: where the whole photo is drawn (drawnPictures, its cover crop) and
// where the card is (plan.card, with the place it takes on the other side). A side is fine when at most 10% of the saliency box (1 - SALIENT_KEEP) and no face lies under the card there. The card
// goes on the fine side away from the subject; with neither side fine the layout is refused for that picture. No model call; the pixels are the 400 px copy the drawing already reads.
import { faceCheckProblem, facesOf, type FaceBox } from './faceFind';
import { salientBox, SALIENT_KEEP, type UnitBox } from './layouts/fillSlide';
import { parseRef } from './layouts/images';
import { pictureReadable } from './layouts/pictureFit';
import type { Built } from './layouts';

export type CardSide = 'bottom' | 'top';
/** The plain reason when the card covers the subject on both sides (the layout picker, the variety notes). */
export const CARD_REFUSAL = "The photo's subject would sit under the card at the top and at the bottom.";
/** Round BB: the plain reason when the picture cannot be read: the card is refused (a face or the subject under it cannot be ruled out). */
export const CARD_UNREAD = 'The picture could not be read, so the card cannot be checked.';
/** Round BN: the plain reason when the face check cannot run (the face model is missing): the card is refused (a face under it cannot be ruled out). */
export const CARD_NO_FACES = 'The face check could not run, so the card cannot be checked.';
/** Round BB: how long the picker keeps a "could not be read" refusal for a picture (then the tile is offered again, and a click reads the picture again). */
export const UNREAD_HOLD_MS = 10_000;

export interface CardSides {
  /** Each side: may the card go there. */
  ok: Record<CardSide, boolean>;
  /** The side the card should take: the fine side away from the subject; null when neither is fine. */
  best: CardSide | null;
  /** The share of the saliency box under the card on each side (null: the picture could not be read). */
  covered: Record<CardSide, number | null>;
  /** The faces under the card on each side (null: no face finder). */
  faces: Record<CardSide, number | null>;
  /** Round BB: true when the picture could not be read: neither side is fine (nothing can be checked). */
  unread?: boolean;
  /** Round BN: true when the face check could not run (the face model is missing): neither side is fine. */
  noFaceModel?: boolean;
}

const area = (b: UnitBox) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const meet = (a: UnitBox, b: UnitBox): UnitBox => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });

/** The subject of a picture: its saliency box (focus point fx, fy) and the faces in it, in the picture's own 0..1 coordinates. */
export async function subjectOf(src: string): Promise<{ box: UnitBox | null; faces: FaceBox[] | null }> {
  const ref = parseRef(src);
  const [box, faces] = await Promise.all([salientBox(src, ref?.fx ?? 0.5, ref?.fy ?? 0.5), facesOf(src)]);
  return { box, faces };
}

/**
 * Where the card may go on a photo-card slide as drawn. Null when the slide is not a drawn photo-card (no card or no picture). Round BB: a picture that cannot be read makes neither side
 * fine (unread: true): a face or the subject under the card cannot be ruled out, so the layout is refused for it (it used to leave both sides fine).
 */
export async function cardSidesOf(built: Pick<Built, 'plan' | 'drawnPictures'> | null | undefined, src: string): Promise<CardSides | null> {
  const card = built?.plan?.card;
  const pic = built?.drawnPictures?.[0];
  if (!card || !pic || pic.w <= 0 || pic.h <= 0) return null;
  if (!(await pictureReadable(src))) return { ok: { bottom: false, top: false }, best: null, covered: { bottom: null, top: null }, faces: { bottom: null, top: null }, unread: true };
  // Round BN: no face model: a face under the card cannot be ruled out, so the card is refused (it used to count as "no faces")
  if (await faceCheckProblem()) return { ok: { bottom: false, top: false }, best: null, covered: { bottom: null, top: null }, faces: { bottom: null, top: null }, noFaceModel: true };
  const sub = await subjectOf(src);
  // the card of each side, in the picture's own 0..1 coordinates
  const unit = (y: number): UnitBox => ({ x0: (card.x - pic.x) / pic.w, x1: (card.x + card.w - pic.x) / pic.w, y0: (y - pic.y) / pic.h, y1: (y + card.h - pic.y) / pic.h });
  const at: Record<CardSide, UnitBox> = { bottom: unit(card.bottomY), top: unit(card.topY) };
  const side = (s: CardSide) => {
    const covered = sub.box ? area(meet(sub.box, at[s])) / Math.max(1e-9, area(sub.box)) : null;
    const faces = sub.faces ? sub.faces.filter((f) => area(meet(f, at[s])) > 0).length : null;
    return { ok: (covered ?? 0) <= 1 - SALIENT_KEEP + 1e-9 && !faces, covered: covered === null ? null : Math.round(covered * 1000) / 1000, faces };
  };
  const b = side('bottom'), t = side('top');
  // the subject's middle, from the saliency box and the faces together: the card goes on the side away from it
  const ys = [...(sub.box ? [sub.box.y0, sub.box.y1] : []), ...(sub.faces ?? []).flatMap((f) => [f.y0, f.y1])];
  const mid = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : 0.5;
  const away: CardSide = mid < 0.5 ? 'bottom' : 'top';
  const other: CardSide = away === 'bottom' ? 'top' : 'bottom';
  const ok = { bottom: b.ok, top: t.ok };
  return { ok, best: ok[away] ? away : ok[other] ? other : null, covered: { bottom: b.covered, top: t.covered }, faces: { bottom: b.faces, top: t.faces } };
}

/** The look (variant) of each side: 0 card at the bottom, 1 card at the top. */
export const variantOfSide = (s: CardSide): 0 | 1 => (s === 'bottom' ? 0 : 1);

// ----- what the layout picker knows without drawing: a picture refused for a slide's words (filled whenever a photo-card is drawn) -----
const refusals = new Map<string, { why: string; until?: number }>();
const keyOf = (pictureId: string, words: string) => `${pictureId}|${words}`;
/** Remembers whether the card can go anywhere on this picture with these words (the picker reads it to grey the layout out with its reason). */
export const noteCardSides = (pictureId: string, words: string, sides: CardSides | null): void => {
  if (!sides) return;
  // Round BB: the reason is kept (the subject under the card, or the picture could not be read: that one only for UNREAD_HOLD_MS, so the picture is tried again later)
  if (sides.best !== null) refusals.delete(keyOf(pictureId, words));
  else refusals.set(keyOf(pictureId, words), sides.unread ? { why: CARD_UNREAD, until: Date.now() + UNREAD_HOLD_MS } : sides.noFaceModel ? { why: CARD_NO_FACES, until: Date.now() + UNREAD_HOLD_MS } : { why: CARD_REFUSAL });
};
/** The reason when a drawing found the card cannot go on this picture with these words (the subject under it on both sides, or, briefly, the picture could not be read); undefined when
 * it can, or when not measured yet. */
export const cardRefused = (pictureId: string, words: string): string | undefined => {
  const r = refusals.get(keyOf(pictureId, words));
  if (!r) return undefined;
  if (r.until !== undefined && Date.now() > r.until) { refusals.delete(keyOf(pictureId, words)); return undefined; }
  return r.why;
};
