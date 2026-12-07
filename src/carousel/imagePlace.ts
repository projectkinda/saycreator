// Placing the project's pictures into the picture slots of a deck, by code (no model call, no pixels read): the writer only chooses layouts. For each slide whose layout has picture slots,
// each slot takes the unused picture that fits it best (the orientation its slot accepts, then the nearest shape, then the order the pictures were added); a picture is used at most once in
// the deck; a layout that cannot get enough fitting pictures is left with no picture field, so the slide is drawn in the layout's text-only form (never an empty box).
// A picture is stored as a reference ("picture:<id>#w=..&h=..&fx=..&fy=..&z=..": the natural size, the focus point and the zoom): the spec stays small, and the pictures themselves stay in the browser's storage.
import './layouts/library'; // the layout table (registry.ts) is filled before anything here looks a layout up
import { IMAGE_KEYS, TEXT_OVER_PICTURE, imageSlotsOf, imagesNeeded, isScreenshot, makeRef, parseRef, picAspect, picOrientation, shapeOfAspect, type PicInfo } from './layouts/images';
import type { Fields } from './layouts';

export interface PlaceableSpec {
  layout: string;
  fields: Fields;
  /** The person's choice of picture for this slide (the picker): "none" or a picture id. A pinned slide is never changed by the placement or the passes. */
  pin?: { picture?: string };
  /** Round 18: the id of a picture the code put here by its NAME: the placement and the passes leave the slide as it is. */
  named?: string;
  /** Round N: the id of the photo the shape rule (photoShape.ts) kept here. */
  shaped?: string;
  /** Round O: this slide takes no tall screenshot (the final placement measured one too small here). */
  refuseTall?: true;
}
/** A slide whose picture the person chose (a picture, or none). */
export const pinnedPicture = (sp: { pin?: { picture?: string }; named?: string; shaped?: string }): boolean => sp.pin?.picture !== undefined || !!sp.named || !!sp.shaped;
const cost = (p: PicInfo, aspect: number, accepts: string[], orientation: string, maxAspect?: number) => Math.abs(Math.log(picAspect(p) / aspect)) + (accepts.includes(picOrientation(p)) && !(maxAspect && picAspect(p) > maxAspect) ? 0 : 5) + (picOrientation(p) === orientation ? 0 : 0.15);
/** How far a picture's shape may be from its slot's before the cover crop is called bad: ln(ratio) 0.6 keeps at least 55% of the picture. */
export const CROP_OK = 0.6;
/** Round N: the layouts that always draw a tall screenshot under about 22% of the slide's width (out/round-n/tall-screenshot.md): the placement and the picker never give them one. */
export const TALL_SHOT_SMALL: readonly string[] = ['list-under-band'];
/** Round N part 4: a picture this narrow (width / height) is tall (a phone screen). */
export const TALL_PICTURE_ASPECT = 0.62;
/**
 * Round BY (R1): the rules for a tall screenshot (drawn at 22% of the slide's width at least, moved to a layout that shows it larger, or given its own picture slide) apply to every tall
 * picture, read as a photo or not: a phone screenshot sent as a JPEG reads as a photo (its compression looks like camera grain) and was drawn at 20% of the width. A switch the
 * before/after comparison turns off; the app never does.
 */
export const tallPictureRule = { on: true };
/** Is this picture tall in the sense of the tall-screenshot rules (a screenshot; with Round BY any picture) 0.62 wide or narrower? */
export const tallPicture = (p: { width: number; height: number; content?: string }): boolean => p.width / p.height <= TALL_PICTURE_ASPECT && (isScreenshot(p) || tallPictureRule.on);
/**
 * Round BY (R2): the layouts that show pictures as tiles (two or four side by side) never take a tall picture: one 0.62 wide or narrower is drawn at 13 to 17% of the slide's width there in
 * every style (out/round-by/measure.md). (Before, these two took a tall picture and showed its top.) A switch the before/after comparison turns off; the app never does.
 */
export const tallTileRule = { on: true };

/** A picture this tall (aspect 0.5 or less, like a phone screenshot) shows its top and goes to a one-picture layout. */
export const TALL = 0.5;
/** The multi-picture layouts that take a tall picture in a tile (it shows its top). */
const TALL_OK = new Set(['twin-photos', 'photo-grid']);
const acceptable = (p: PicInfo, s: { aspect: number; accepts: string[]; maxAspect?: number }) => s.accepts.includes(picOrientation(p)) && !(s.maxAspect && picAspect(p) > s.maxAspect) && Math.abs(Math.log(picAspect(p) / s.aspect)) <= CROP_OK;

/** The fields of a slide without its picture fields. */
export const withoutImages = (f: Fields): Fields => Object.fromEntries(Object.entries(f).filter(([k]) => !(IMAGE_KEYS as readonly string[]).includes(k))) as Fields;
/** The ids of the project pictures a slide uses. */
export const usedIds = (f: Fields): string[] => (IMAGE_KEYS as readonly string[]).map((k) => parseRef(f[k])?.id).filter((x): x is string => !!x);

/**
 * The picture fields for ONE slide: slots take pictures from `free` (in the order the pictures were added). Upload order is honoured: a slot takes the FIRST free picture that is acceptable
 * for it (an orientation the slot accepts, and a shape that does not crop badly); only when none is acceptable does it take the best fit (orientation first, then the nearest shape).
 * A slide with several slots prefers pictures of ONE orientation (a pair of portraits, a row of three landscapes) when such a set exists. Null when fewer than the layout needs fit
 * (the slide then has no picture field).
 */
export function placeOne(layout: string, variant: 0 | 1, free0: PicInfo[]): Fields | null {
  const slots = imageSlotsOf(layout, variant);
  if (!slots.length) return null;
  // a very tall picture (a phone screenshot) is never cut into one of several small slots: it goes to a one-picture layout (a split panel)
  // a screenshot is never placed under text (a title over a photo); a very tall picture is never cut into one of several small slots
  const free1 = TEXT_OVER_PICTURE.includes(layout) ? free0.filter((p) => !isScreenshot(p)) : free0;
  const free2 = slots.length >= 2 && !TALL_OK.has(layout) ? free1.filter((p) => picAspect(p) > TALL) : TALL_OK.has(layout) && tallTileRule.on ? free1.filter((p) => picAspect(p) > TALL_PICTURE_ASPECT) : free1;
  // Round N: a tall screenshot (0.62 wide or narrower) is drawn at 21 to 23% of the slide's width in list-under-band, too small to read: never placed there
  const free = TALL_SHOT_SMALL.includes(layout) ? free2.filter((p) => !tallPicture(p)) : free2;
  const need = imagesNeeded(layout);
  const fill = (pool: PicInfo[]): { picked: string[]; fields: Fields } => {
    const left = [...pool];
    const picked: string[] = [];
    const fields: Fields = {};
    for (const s of slots) {
      let best = left.find((p) => acceptable(p, s));
      if (!best) {
        const ranked = left.map((p, order) => ({ p, order, c: cost(p, s.aspect, s.accepts, s.orientation, s.maxAspect) })).filter((q) => q.c < 5).sort((x, y) => x.c - y.c || x.order - y.order);
        best = ranked[0]?.p;
      }
      if (!best) break;
      left.splice(left.indexOf(best), 1);
      // a very tall picture shows its TOP (the focus is near the top), never its middle
      fields[s.field] = makeRef({ id: best.id, w: best.width, h: best.height, ...(picAspect(best) <= TALL ? { fy: 0.1 } : {}), ...(best.content === 'photo' ? { photo: true } : {}) });
      picked.push(best.id);
    }
    return { picked, fields };
  };
  const mix = fill(free);
  // several slots: a set of one orientation first (the earliest-added set), when it fills as many slots as the mix would and every picture in it is acceptable for its slot
  if (slots.length >= 2) {
    const groups = (['landscape', 'portrait', 'square'] as const).map((o) => free.filter((p) => picOrientation(p) === o)).filter((g) => g.length >= need);
    groups.sort((x, y) => free.indexOf(x[0]) - free.indexOf(y[0]));
    for (const g of groups) {
      const r = fill(g);
      if (r.picked.length >= need && r.picked.length >= mix.picked.length && r.picked.every((id, i) => acceptable(g.find((q) => q.id === id)!, slots[i]))) return r.fields;
    }
  }
  return mix.picked.length >= need ? mix.fields : null;
}

/** Assigns pictures to every picture slide of the deck, in slide order; slides that cannot get enough pictures keep none. Returns new specs. */
export function placeImages<T extends PlaceableSpec>(specs: T[], variants: (0 | 1)[], pics: PicInfo[]): T[] {
  const used = new Set<string>();
  // a picture the person pinned to a slide is theirs: the slides the code places do not take it first
  specs.forEach((sp) => { if (pinnedPicture(sp)) usedIds(sp.fields).forEach((id) => used.add(id)); });
  const out = specs.map((sp) => sp);
  // slide order, as before; only the slides the code upgraded to a picture layout (pictureUpgrade) come last
  // (the layouts the writer chose come before the slides the code upgraded to a picture layout)
  const up = (i: number) => ((specs[i] as { pictureUpgrade?: boolean }).pictureUpgrade ? 1 : 0);
  // the phone comes first: a tall picture goes to a phone-frame slide before another slide can take it (a phone never stays empty while a tall picture is free)
  const ph = (i: number) => (specs[i].layout === 'phone-frame' ? 0 : 1);
  const order = specs.map((_, i) => i).sort((a, b) => ph(a) - ph(b) || up(a) - up(b) || a - b);
  for (const i of order) {
    const sp = specs[i];
    if (pinnedPicture(sp)) continue; // the person's choice stays exactly as it is
    const base = withoutImages(sp.fields);
    if (!imageSlotsOf(sp.layout).length) continue;
    // a screenshot is never the cover unless the person pinned it there
    // (Round O: a slide that measured a tall screenshot too small takes none)
    const got = placeOne(sp.layout, variants[i] ?? 0, pics.filter((p) => !used.has(p.id) && !(i === 0 && isScreenshot(p)) && !(sp.refuseTall && tallPicture(p))));
    if (!got) { out[i] = { ...sp, fields: base }; continue; }
    usedIds(got).forEach((id) => used.add(id));
    out[i] = { ...sp, fields: { ...base, ...got } };
  }
  return out;
}

/** The project's pictures and what became of them in a deck (counted from its slides, so a picture the person picked is counted too). */
export function pictureUseOf(specs: PlaceableSpec[], pics: PicInfo[]): { uploaded: number; used: number; unused: string[]; whyUnused: string } {
  const usedNow = new Set(specs.flatMap((sp) => usedIds(sp.fields)));
  const left = pics.filter((p) => !usedNow.has(p.id));
  return {
    uploaded: pics.length,
    used: pics.length - left.length,
    unused: left.map((p) => p.id),
    whyUnused: left.length
      ? 'No slide could take ' + (left.length === 1 ? 'it' : 'them') + ' without losing words or breaking a layout rule (a picture layout is not used on two slides in a row or on more than two slides, three when 4 or more photos were added, a layout takes only the picture shapes its slot accepts: a phone only a screenshot 0.62 wide or narrower, and a screenshot is never put under text or on the cover). ' + left.map((p) => p.id + ': ' + p.width + 'x' + p.height + ' (' + shapeOfAspect(p.width / p.height) + (isScreenshot(p) ? ', screenshot' : '') + ')').join('; ') + '.'
      : '',
  };
}
/**
 * Round Q: the pictures the person added that no slide uses, by the names they typed ("picture 3" when a picture has no name), for the plain line under the phone check and report.json.
 * `metas`: the project's pictures in the order they were added (objects left out).
 */
export function picturesUnusedOf(specs: PlaceableSpec[], metas: { id: string; kind?: string; label?: string }[]): { count: number; total: number; names: string[] } {
  const photos = metas.filter((m) => m.kind !== 'object');
  const used = new Set(specs.flatMap((s) => usedIds(s.fields)));
  const left = photos.filter((p) => !used.has(p.id));
  return { count: left.length, total: photos.length, names: left.map((p) => p.label?.trim() || `picture ${photos.indexOf(p) + 1}`) };
}
/** The plain line: "2 of your 4 pictures were not used: motorbike on the street, sun rays through palms." (null when every picture is used or none was added). */
export const picturesUnusedLine = (u: { count: number; total: number; names: string[] }): string | null =>
  u.count && u.total ? `${u.count} of your ${u.total} picture${u.total === 1 ? '' : 's'} ${u.count === 1 ? 'was' : 'were'} not used: ${u.names.join(', ')}.` : null;
/** The pictures no slide of the deck uses (candidates for a replacement), in the order they were added. */
export const unusedPictures = (specs: PlaceableSpec[], pics: PicInfo[], exceptSlide = -1): PicInfo[] => {
  const used = new Set(specs.flatMap((s, i) => (i === exceptSlide ? [] : usedIds(s.fields))));
  return pics.filter((p) => !used.has(p.id));
};
/** A deck without the references to pictures that are gone from the project (a removed picture): the slide goes back to its text-only form. */
export function dropMissing<T extends PlaceableSpec>(specs: T[], exists: (id: string) => boolean): T[] {
  return specs.map((sp) => {
    const ids = usedIds(sp.fields);
    return ids.length && ids.some((id) => !exists(id)) ? { ...sp, fields: withoutImages(sp.fields) } : sp;
  });
}
