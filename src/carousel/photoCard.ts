// Round AR: photo-card (a full-bleed photo with the words on a card at the bottom or the top). The card must not sit on the photo's subject: the subject is the photo's saliency box and every
// face the face finder sees (the same two as the picture slots of Round AF, fillSlide.ts). Measured on the slide as drawn: where the whole photo is drawn (drawnPictures, its cover crop) and
// where the card is (plan.card, with the place it takes on the other side). A side is fine when at most 10% of the saliency box (1 - SALIENT_KEEP) and no face lies under the card there. The card
// goes on the fine side away from the subject; with neither side fine the layout is refused for that picture. No model call; the pixels are the 400 px copy the drawing already reads.
import { facesOf, type FaceBox } from './faceFind';
import { salientBox, SALIENT_KEEP, type UnitBox } from './layouts/fillSlide';
import { parseRef } from './layouts/images';
import type { Built } from './layouts';

export type CardSide = 'bottom' | 'top';
/** The plain reason when the card covers the subject on both sides (the layout picker, the variety notes). */
export const CARD_REFUSAL = "The photo's subject would sit under the card at the top and at the bottom.";

export interface CardSides {
  /** Each side: may the card go there. */
  ok: Record<CardSide, boolean>;
  /** The side the card should take: the fine side away from the subject; null when neither is fine. */
  best: CardSide | null;
  /** The share of the saliency box under the card on each side (null: the picture could not be read). */
  covered: Record<CardSide, number | null>;
  /** The faces under the card on each side (null: no face finder). */
  faces: Record<CardSide, number | null>;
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
 * Where the card may go on a photo-card slide as drawn. Null when the slide is not a drawn photo-card (no card or no picture). A picture that cannot be read leaves both sides fine (nothing is
 * known to be covered), as the fill rule does.
 */
export async function cardSidesOf(built: Pick<Built, 'plan' | 'drawnPictures'> | null | undefined, src: string): Promise<CardSides | null> {
  const card = built?.plan?.card;
  const pic = built?.drawnPictures?.[0];
  if (!card || !pic || pic.w <= 0 || pic.h <= 0) return null;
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
const refusals = new Map<string, boolean>();
const keyOf = (pictureId: string, words: string) => `${pictureId}|${words}`;
/** Remembers whether the card can go anywhere on this picture with these words (the picker reads it to grey the layout out with its reason). */
export const noteCardSides = (pictureId: string, words: string, sides: CardSides | null): void => {
  if (sides) refusals.set(keyOf(pictureId, words), sides.best === null);
};
/** True when a drawing found the card covering the subject on both sides for this picture and these words; undefined when not measured yet. */
export const cardRefused = (pictureId: string, words: string): boolean | undefined => refusals.get(keyOf(pictureId, words));
