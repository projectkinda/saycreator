// Round AR: no two neighbouring slides with the same photo arrangement. A real deck had three slides in three layouts (headline-body-image, split-half, photo-cover) that all came out the same:
// a portrait photo filling the left 60% of the slide, the words in a column on the right (each layout's portrait form, picked by the photo-shape step for the biggest photo). This pass
// measures the arrangement of each slide AS DRAWN (where its photo sits: a side half, a band at the top or the bottom, the whole slide, under a card, several photos) and, when a slide has the
// same arrangement as the slide before, changes ONLY that second slide: first the mirror look of its own layout, then another layout that keeps every word (the existing picture layouts
// first, photo-card last). A change is used only when the photo still has a good home there (it fills its slot within the crop budget, or drawn whole it covers 55% of it), the deck's
// rotation gets no new repeat, and the slide no longer matches the slide before or the slide after. The person's picture or layout is never changed, a screenshot is never touched, and the
// same deck always comes out the same. No model call; every change is named in the notes.
import type { Look } from './designed';
import type { SlideSpec } from './designLibrary';
import type { Built, Fields } from './layouts';
import { usedIds, withoutImages } from './imagePlace';
import { fieldsFor, keepsText, type PictureSwap } from './picturePass';
import { TEXT_OVER_PICTURE, hasEnoughPictures, imageSlotsOf, imagesNeeded, isScreenshot, type PicInfo } from './layouts/images';
import { SHAPE_TARGETS, photoFitOf, type ShapeRotate } from './photoShape';
import { goodHome } from './pictureRescue';
import { cardSidesOf, variantOfSide } from './photoCard';

/** Where a slide's photo sits, as drawn. */
export type Arrangement = 'photo left' | 'photo right' | 'photo band at the top' | 'photo band at the bottom' | 'photo over the whole slide' | 'photo under a text card' | 'several photos' | 'small photo' | 'no photo';
/** The layouts a slide may move to, in order: the existing one-picture layouts first (the photo-shape step's list), photo-card last. */
export const VARIETY_TARGETS = [...SHAPE_TARGETS.filter((l) => l !== 'list-under-band' && l !== 'list-beside-picture'), 'photo-card'];
/** Round AR: the rule is on (a switch for before/after comparisons; the app never turns it off). */
export const photoVarietyRule = { on: true };

const SLIDE_W = 1080;
const ZONE_H = 1250 - 116;

/** The arrangement of a drawn slide, from the boxes of its pictures (their slots, as the slide reports them). */
export function arrangementOf(layout: string, images: { x: number; y: number; w: number; h: number }[] | undefined): Arrangement {
  const pics = images ?? [];
  if (!pics.length) return 'no photo';
  if (pics.length >= 2) return 'several photos';
  if (layout === 'photo-card') return 'photo under a text card';
  const p = pics[0];
  const wide = p.w >= SLIDE_W * 0.9;
  if (wide && p.h >= ZONE_H * 0.75) return 'photo over the whole slide';
  if (wide) return p.y + p.h / 2 < 675 ? 'photo band at the top' : 'photo band at the bottom';
  if (p.h >= ZONE_H * 0.6) return p.x + p.w / 2 < SLIDE_W / 2 ? 'photo left' : 'photo right';
  return 'small photo';
}

/** Draws one slide of a deck in a variant (the deck's own rotation for the cuts); null when it cannot be drawn. */
export type VarietyDraw = (spec: SlideSpec, index: number, variant: 0 | 1, deck: SlideSpec[]) => Promise<Built | null>;
export interface VarietyRow { slide: number; from: { layout: string; arrangement: Arrangement }; to: { layout: string; arrangement: Arrangement } | null; why: string }

const picsOf = (b: Built | null) => (b?.images ?? []).map((p, k) => { const f = (b?.fills ?? []).find((x) => x.fill && x.index === k); return f ? { ...p, filledCut: f.cut } : p; });

/**
 * The pass. `specs` are the slides with the pictures the placement gave them (after the photo-shape step and the rescue). Returns the new slides, the swaps for the notes and one row per
 * slide it looked at.
 */
export async function varietyPass(specs0: SlideSpec[], look: Look, draw: VarietyDraw, rotate: ShapeRotate): Promise<{ specs: SlideSpec[]; swaps: PictureSwap[]; rows: VarietyRow[] }> {
  let specs = specs0.map((s) => ({ ...s }));
  const swaps: PictureSwap[] = [];
  const rows: VarietyRow[] = [];
  const pics = (look.images ?? []) as PicInfo[];
  if (!photoVarietyRule.on || !pics.length || specs.length < 2) return { specs, swaps, rows };
  // the arrangement of every slide as the deck draws it now
  const arr: Arrangement[] = [];
  const varOf = (deck: SlideSpec[], i: number) => (deck[i].pin?.variant ?? rotate(deck).variants[i] ?? 0) as 0 | 1;
  for (let i = 0; i < specs.length; i++) {
    const b = usedIds(specs[i].fields).length ? await draw(specs[i], i, varOf(specs, i), specs) : null;
    arr.push(b ? arrangementOf(specs[i].layout, b.images) : 'no photo');
  }
  for (let i = 1; i < specs.length; i++) {
    const a = arr[i];
    if (a === 'no photo' || a !== arr[i - 1]) continue;
    const sp = specs[i];
    const ids = usedIds(sp.fields);
    const pic = ids.length === 1 ? pics.find((p) => p.id === ids[0]) : undefined;
    const why0 = `the slide before already had the ${a}`;
    // never: the person's picture or layout, a screenshot, a slide with several photos (one photo moves; a group stays)
    // (only the PERSON's choices: a picture placed by the code, by its name or by the photo-shape step, may move to another look or layout; the picture itself stays)
    if (sp.pin?.picture !== undefined || sp.pin?.layout || sp.pin?.look) { rows.push({ slide: i + 1, from: { layout: sp.layout, arrangement: a }, to: null, why: `${why0}; kept: you chose this slide's picture or layout` }); continue; }
    if (!pic || isScreenshot(pic)) { rows.push({ slide: i + 1, from: { layout: sp.layout, arrangement: a }, to: null, why: `${why0}; kept: ${!pic ? 'it shows several pictures' : 'a screenshot is never moved by this rule'}` }); continue; }
    const slotField = imageSlotsOf(sp.layout)[0]?.field ?? 'image';
    const ref = String(sp.fields[slotField] ?? sp.fields.image ?? '');
    const rot0 = rotate(specs);
    const next = arr[i + 1];
    const tryOne = async (spec: SlideSpec, v: 0 | 1): Promise<{ spec: SlideSpec; arrangement: Arrangement } | null> => {
      const trial = specs.map((s, k) => (k === i ? spec : s));
      const rt = rotate(trial);
      if ([...rt.repeats.keys()].some((k) => !rot0.repeats.has(k))) return null; // a neighbour in the same layout, or a third use
      const b = await draw(spec, i, v, trial);
      if (!b) return null;
      const got = arrangementOf(spec.layout, b.images);
      if (got === a || got === 'no photo' || (next !== undefined && next !== 'no photo' && got === next)) return null;
      const fit = photoFitOf(picsOf(b), pic.id, spec.layout, v);
      if (!fit || !goodHome(fit, pic)) return null;
      return { spec, arrangement: got };
    };
    let pick: { spec: SlideSpec; arrangement: Arrangement } | null = null;
    // 1. the mirror look of its own layout
    const v0 = varOf(specs, i);
    const vm = (1 - v0) as 0 | 1;
    if (hasEnoughPictures(sp.layout, [pic], vm)) pick = await tryOne({ ...sp, pin: { ...sp.pin, variant: vm } }, vm);
    // 2. another layout that keeps every word (the existing ones first, photo-card last)
    if (!pick) {
      const base: SlideSpec = { ...sp, fields: withoutImages(sp.fields) as Fields };
      const look1: Look = { ...look, images: [pic], hasPhoto: true };
      for (const to of VARIETY_TARGETS) {
        if (to === sp.layout || imagesNeeded(to) !== 1 || imageSlotsOf(to).length !== 1) continue;
        if (TEXT_OVER_PICTURE.includes(to) && isScreenshot(pic)) continue;
        const f = fieldsFor(base, to, look1);
        if (!f || !keepsText(base.fields, f)) continue;
        const looks: (0 | 1)[] = [];
        if (to === 'photo-card') {
          // the card goes on the side away from the subject; with the subject under it on both sides, photo-card is skipped
          if (!hasEnoughPictures(to, [pic], 0)) continue;
          const probe: SlideSpec = { ...sp, layout: to, fields: { ...withoutImages(f), image: ref } as Fields, density: undefined, variant: undefined, pictureUpgrade: undefined, shaped: pic.id, pin: { ...sp.pin, variant: 0 } };
          const b0 = await draw(probe, i, 0, specs.map((s, k) => (k === i ? probe : s)));
          const sides = await cardSidesOf(b0, ref);
          if (!sides?.best) continue;
          looks.push(variantOfSide(sides.best));
        } else looks.push(0, 1);
        for (const v of looks) {
          if (!hasEnoughPictures(to, [pic], v)) continue;
          const slot = imageSlotsOf(to, v)[0];
          const spec: SlideSpec = { ...sp, layout: to, fields: { ...withoutImages(f), [slot.field]: ref } as Fields, density: undefined, variant: undefined, pictureUpgrade: undefined, shaped: pic.id, pin: { ...sp.pin, variant: v } };
          pick = await tryOne(spec, v);
          if (pick) break;
        }
        if (pick) break;
      }
    }
    if (!pick) { rows.push({ slide: i + 1, from: { layout: sp.layout, arrangement: a }, to: null, why: `${why0}; kept: no other look or layout shows this photo well with every word kept` }); continue; }
    specs = specs.map((s, k) => (k === i ? pick!.spec : s));
    arr[i] = pick.arrangement;
    const why = `${why0}: now the ${pick.arrangement}, every word kept`;
    swaps.push({ slide: i + 1, from: sp.layout, to: pick.spec.layout, why });
    rows.push({ slide: i + 1, from: { layout: sp.layout, arrangement: a }, to: { layout: pick.spec.layout, arrangement: pick.arrangement }, why });
  }
  return { specs, swaps, rows };
}

