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
import { SHAPE_TARGETS, isTallShot, photoFitOf, type ShapeRotate } from './photoShape';
import { goodHome } from './pictureRescue';
import { CARD_NO_FACES, CARD_UNREAD, cardSidesOf, variantOfSide } from './photoCard';
import { BLEED_LAYOUT, BLEED_WHY, bleedPictureRefusal } from './photoTopBleed';
import { pictureReadable } from './layouts/pictureFit';

/** Where a slide's photo sits, as drawn. */
export type Arrangement = 'photo left' | 'photo right' | 'photo band at the top' | 'photo band at the bottom' | 'photo over the whole slide' | 'photo under a text card' | 'several photos' | 'small photo' | 'no photo';
/** The layouts a slide may move to, in order: the existing one-picture layouts first (the photo-shape step's list), photo-card last. */
export const VARIETY_TARGETS = [...SHAPE_TARGETS.filter((l) => l !== 'list-under-band' && l !== 'list-beside-picture'), 'photo-card'];
/** Round AX B: the plain names of the two layouts a reason is given for. */
const NAME: Record<string, string> = { 'photo-card': 'photo with a text card', 'photo-top-bleed': 'photo to the top edge' };
/** Round AZ: the most passes the variety rule makes (each measures the deck again after the moves of the one before). */
export const VARIETY_PASSES = 4;
/** Round AR: the rule is on (a switch for before/after comparisons; the app never turns it off). */
export const photoVarietyRule = { on: true };
/**
 * Round CC: a move never draws a tall picture (a phone screenshot, 0.62 wide or narrower) smaller than it is drawn now. Report 27: the deck-wide rule moved a 720x1280 screenshot from
 * phone-frame (37% of the slide's width) to the band under the text of art-side-text (about a quarter), above the 22% floor but a thumbnail. Such a move is refused, so the rule tries another
 * slide of the family, or keeps the arrangement and says why. A switch for before/after comparisons; the app never turns it off.
 */
export const tallKeepRule = { on: true };
/** Round CC: a tall picture may lose this much of its drawn width share (rounding of the drawing) and still count as the same size. */
const TALL_KEEP_SLACK = 0.005;
/** Round AW: the deck-wide part of the rule is on (a switch for before/after comparisons; the app never turns it off). */
export const familyCapRule = { on: true };
/** Round AW: the families of arrangements the deck-wide rule counts: a photo on the left or on the right is one family (a side split). */
export type Family = 'side split' | 'photo band' | 'whole-slide photo' | 'group of photos' | 'small photo';
export const FAMILIES: Family[] = ['side split', 'photo band', 'whole-slide photo', 'group of photos', 'small photo'];
export const familyOf = (a: Arrangement | undefined): Family | null =>
  !a || a === 'no photo' ? null : a === 'photo left' || a === 'photo right' ? 'side split' : a === 'photo band at the top' || a === 'photo band at the bottom' ? 'photo band' : a === 'photo over the whole slide' || a === 'photo under a text card' ? 'whole-slide photo' : a === 'several photos' ? 'group of photos' : 'small photo';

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
export async function varietyPass(specs0: SlideSpec[], look: Look, draw: VarietyDraw, rotate: ShapeRotate): Promise<{ specs: SlideSpec[]; swaps: PictureSwap[]; rows: VarietyRow[]; passes: number; settled: boolean }> {
  let specs = specs0.map((s) => ({ ...s }));
  let swaps: PictureSwap[] = [];
  let rows: VarietyRow[] = [];
  const pics = (look.images ?? []) as PicInfo[];
  if (!photoVarietyRule.on || !pics.length || specs.length < 2) return { specs, swaps, rows, passes: 0, settled: true };
  const varOf = (deck: SlideSpec[], i: number) => (deck[i].pin?.variant ?? rotate(deck).variants[i] ?? 0) as 0 | 1;
  // the arrangement of every slide as the deck draws it now (Round AZ: measured again at the start of every pass: a move shifts the deck's look rotation, so other slides may change look)
  let arr: Arrangement[] = [];
  const measure = async () => {
    const out: Arrangement[] = [];
    for (let i = 0; i < specs.length; i++) {
      const b = usedIds(specs[i].fields).length ? await draw(specs[i], i, varOf(specs, i), specs) : null;
      out.push(b ? arrangementOf(specs[i].layout, b.images) : 'no photo');
    }
    arr = out;
  };
  /** Round AZ: the neighbouring pairs of a deck's arrangements that are the same (photo slides only), by the second slide of each pair. */
  const samePairs = (a: Arrangement[]) => a.map((x, k) => (k > 0 && x !== 'no photo' && x === a[k - 1] ? k : -1)).filter((k) => k > 0);
  /** Why a slide may not move (the person's choice, a screenshot, several photos), or its one picture and the reference in its slot. */
  const movable = (i: number): { pic: PicInfo; ref: string } | string => {
    const sp = specs[i];
    const ids = usedIds(sp.fields);
    const pic = ids.length === 1 ? pics.find((p) => p.id === ids[0]) : undefined;
    // never: the person's picture or layout, a screenshot, a slide with several photos (one photo moves; a group stays)
    // (only the PERSON's choices: a picture placed by the code, by its name or by the photo-shape step, may move to another look or layout; the picture itself stays)
    if (sp.pin?.picture !== undefined || sp.pin?.layout || sp.pin?.look) return 'you chose this slide\'s picture or layout';
    if (!pic || isScreenshot(pic)) return !pic ? 'it shows several pictures' : 'a screenshot is never moved by this rule';
    const slotField = imageSlotsOf(sp.layout)[0]?.field ?? 'image';
    return { pic, ref: String(sp.fields[slotField] ?? sp.fields.image ?? '') };
  };
  /**
   * The first move of slide `i` that `accept` takes (by the arrangement it gives): first the mirror look of its own layout, then another layout that keeps every word (the existing ones
   * first, photo-card last). A move is used only when the photo has a good home there and the deck's rotation gets no new repeat.
   */
  // Round AX B: `why` collects, for a slide that cannot move, why its moves to photo-card and photo-top-bleed (the other families) did not work, in plain words; `num` on a move is the
  // list number the move put in front of the headline (the slide's "num" field, on a layout with no number field)
  const findMove = async (i: number, pic: PicInfo, ref: string, accept: (got: Arrangement) => boolean, why?: string[]): Promise<{ spec: SlideSpec; arrangement: Arrangement; after: Arrangement[]; num?: string } | null> => {
    const sp = specs[i];
    const say = (to: string, w: string) => { if (why && (to === 'photo-card' || to === BLEED_LAYOUT) && !why.some((x) => x.startsWith(NAME[to]))) why.push(`${NAME[to]}: ${w}`); };
    const numOf = (f: Fields): string | undefined => { const n = String(sp.fields.num ?? '').trim(); return /^\d{1,2}$/.test(n) && !('num' in f) && String(f.headline ?? f.title ?? '').startsWith(`${n}. `) ? n : undefined; };
    const rot0 = rotate(specs);
    // Round CC: how wide a tall picture is drawn now (measured once per slide): a move may not draw it narrower
    let nowWidth: number | null | undefined;
    const widthNow = async (): Promise<number | null> => {
      if (nowWidth !== undefined) return nowWidth;
      const v0 = varOf(specs, i);
      const b0 = await draw(sp, i, v0, specs);
      nowWidth = b0 ? photoFitOf(picsOf(b0), pic.id, sp.layout, v0)?.widthShare ?? null : null;
      return nowWidth;
    };
    const tryOne = async (spec: SlideSpec, v: 0 | 1): Promise<{ spec: SlideSpec; arrangement: Arrangement; after: Arrangement[] } | null> => {
      const trial = specs.map((s, k) => (k === i ? spec : s));
      const rt = rotate(trial);
      if ([...rt.repeats.keys()].some((k) => !rot0.repeats.has(k))) return null; // a neighbour in the same layout, or a third use
      const b = await draw(spec, i, v, trial);
      if (!b) return null;
      const got = arrangementOf(spec.layout, b.images);
      if (got === 'no photo' || !accept(got)) return null;
      const fit = photoFitOf(picsOf(b), pic.id, spec.layout, v);
      if (!fit || !goodHome(fit, pic)) return null;
      if (tallKeepRule.on && isTallShot(pic)) {
        const w0 = await widthNow();
        if (w0 !== null && fit.widthShare < w0 - TALL_KEEP_SLACK) { if (why && !why.some((x) => x.startsWith('tall picture'))) why.push(`tall picture: ${spec.layout} would draw it at ${Math.round(fit.widthShare * 100)}% of the slide's width, smaller than the ${Math.round(w0 * 100)}% it has now`); return null; }
      }
      // Round AZ: the move may shift the deck's look rotation: the other photo slides whose look changes are drawn in their new look, and a move that makes a NEW neighbouring pair with the
      // same arrangement (the knock-on of the shift) is refused, so the next candidate is tried
      const after = arr.slice();
      after[i] = got;
      for (let k = 0; k < trial.length; k++) {
        if (k === i || arr[k] === 'no photo') continue;
        const vNew = (trial[k].pin?.variant ?? rt.variants[k] ?? 0) as 0 | 1, vOld = (specs[k].pin?.variant ?? rot0.variants[k] ?? 0) as 0 | 1;
        if (vNew === vOld) continue;
        const bk = await draw(trial[k], k, vNew, trial);
        after[k] = bk ? arrangementOf(trial[k].layout, bk.images) : 'no photo';
      }
      const before = new Set(samePairs(arr));
      if (samePairs(after).some((k) => !before.has(k))) return null;
      return { spec, arrangement: got, after };
    };
    // 1. the mirror look of its own layout
    const vm = (1 - varOf(specs, i)) as 0 | 1;
    if (hasEnoughPictures(sp.layout, [pic], vm)) {
      const m = await tryOne({ ...sp, pin: { ...sp.pin, variant: vm } }, vm);
      if (m) return m;
    }
    // 2. another layout that keeps every word (the existing ones first, photo-card last)
    const base: SlideSpec = { ...sp, fields: withoutImages(sp.fields) as Fields };
    const look1: Look = { ...look, images: [pic], hasPhoto: true };
    for (const to of VARIETY_TARGETS) {
      if (to === sp.layout || imagesNeeded(to) !== 1 || imageSlotsOf(to).length !== 1) continue;
      if (TEXT_OVER_PICTURE.includes(to) && isScreenshot(pic)) continue;
      // Round BB: the card and the band at the top check the photo's faces and subject: on a picture that cannot be read they are not tried (in plain words, why)
      if ((to === 'photo-card' || to === BLEED_LAYOUT) && !(await pictureReadable(ref))) { say(to, (to === 'photo-card' ? CARD_UNREAD : BLEED_WHY.unread).replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())); continue; }
      const f = fieldsFor(base, to, look1);
      if (!f || !keepsText(base.fields, f)) { say(to, 'its words do not all fit this layout'); continue; }
      const looks: (0 | 1)[] = [];
      if (to === BLEED_LAYOUT) {
        const no = bleedPictureRefusal(ref, pic);
        if (no) { say(to, no.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())); continue; }
      }
      if (to === 'photo-card') {
        // the card goes on the side away from the subject; with the subject under it on both sides, photo-card is skipped
        if (!hasEnoughPictures(to, [pic], 0)) { say(to, 'a landscape photo does not fill its portrait slot'); continue; }
        const probe: SlideSpec = { ...sp, layout: to, fields: { ...withoutImages(f), image: ref } as Fields, density: undefined, variant: undefined, pictureUpgrade: undefined, shaped: pic.id, pin: { ...sp.pin, variant: 0 } };
        const b0 = await draw(probe, i, 0, specs.map((s, k) => (k === i ? probe : s)));
        const sides = await cardSidesOf(b0, ref);
        if (!sides?.best) { say(to, sides?.noFaceModel ? CARD_NO_FACES.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase()) : 'the card would cover the photo\'s subject at the top and at the bottom'); continue; }
        looks.push(variantOfSide(sides.best));
      } else looks.push(0, 1);
      for (const v of looks) {
        if (!hasEnoughPictures(to, [pic], v)) continue;
        const slot = imageSlotsOf(to, v)[0];
        const spec: SlideSpec = { ...sp, layout: to, fields: { ...withoutImages(f), [slot.field]: ref } as Fields, density: undefined, variant: undefined, pictureUpgrade: undefined, shaped: pic.id, pin: { ...sp.pin, variant: v } };
        const m = await tryOne(spec, v);
        if (m) { const n = numOf(f); return n ? { ...m, num: n } : m; }
      }
      say(to, 'it would not show this photo well here (too much of it cut, or a layout next to it the same)');
    }
    return null;
  };
  let moved = false;
  const move = (i: number, from: Arrangement, pick: { spec: SlideSpec; arrangement: Arrangement; after: Arrangement[]; num?: string }, why0: string) => {
    const sp = specs[i];
    const why = pick.num ? `${why0} (its list number ${pick.num} is now in front of the headline)` : why0;
    specs = specs.map((s, k) => (k === i ? pick.spec : s));
    // Round AZ: the whole deck as the move leaves it (the slides whose look the rotation shifted included)
    arr = pick.after;
    moved = true;
    swaps.push({ slide: i + 1, from: sp.layout, to: pick.spec.layout, why });
    rows.push({ slide: i + 1, from: { layout: sp.layout, arrangement: from }, to: { layout: pick.spec.layout, arrangement: pick.arrangement }, why });
  };
  // Round AZ: the rule runs in passes: each pass measures the deck as drawn, then the neighbour rule and the deck-wide rule; a pass that moves a slide is followed by another, until one moves
  // nothing, at most VARIETY_PASSES. When the cap is reached with the deck still moving, the best deck seen (the fewest neighbouring pairs with the same arrangement, then the fewest slides
  // over the family limit) is kept.
  const score = (a: Arrangement[]) => {
    const photo = a.filter((x) => x !== 'no photo');
    const cap = Math.ceil(photo.length / 2);
    const over = photo.length >= 3 ? FAMILIES.reduce((n, f) => n + Math.max(0, photo.filter((x) => familyOf(x) === f).length - cap), 0) : 0;
    return samePairs(a).length * 100 + over;
  };
  let passes = 0, settled = false;
  let best: { specs: SlideSpec[]; swaps: number; rows: number; score: number } | null = null;
  for (let pass = 1; pass <= VARIETY_PASSES; pass++) {
    passes = pass;
    await measure();
    const sc = score(arr);
    if (!best || sc < best.score) best = { specs, swaps: swaps.length, rows: rows.length, score: sc };
    moved = false;
  // Round AR: no two neighbouring slides with the same arrangement (only the second of a pair changes)
  for (let i = 1; i < specs.length; i++) {
    const a = arr[i];
    if (a === 'no photo' || a !== arr[i - 1]) continue;
    const why0 = `the slide before already had the ${a}`;
    const m = movable(i);
    if (typeof m === 'string') { rows.push({ slide: i + 1, from: { layout: specs[i].layout, arrangement: a }, to: null, why: `${why0}; kept: ${m}` }); continue; }
    const next = arr[i + 1];
    const pick = await findMove(i, m.pic, m.ref, (got) => got !== a && !(next !== undefined && next !== 'no photo' && got === next));
    if (!pick) { rows.push({ slide: i + 1, from: { layout: specs[i].layout, arrangement: a }, to: null, why: `${why0}; kept: no other look or layout shows this photo well with every word kept` }); continue; }
    move(i, a, pick, `${why0}: now the ${pick.arrangement}, every word kept`);
  }
  // Round AW: across the whole deck, with 3 or more photo slides, one family of arrangements (a side split, left or right, is one) holds at most half of them, rounded up. The slide that
  // moves is the one whose change leaves no two photo slides in a row in the same family (the fewest such pairs), the earlier one on a tie; the same guards as above, and a move never puts
  // its new family over the limit or gives a neighbour's arrangement.
  if (familyCapRule.on) {
    const tried = new Set<number>();
    for (let round = 0; round < specs.length; round++) {
      const photo = arr.map((a, k) => (a !== 'no photo' ? k : -1)).filter((k) => k >= 0);
      if (photo.length < 3) break;
      const cap = Math.ceil(photo.length / 2);
      const count = (f: Family) => photo.filter((k) => familyOf(arr[k]) === f).length;
      const fam = FAMILIES.find((f) => count(f) > cap);
      if (!fam) break;
      const why0 = `${count(fam)} of the deck's ${photo.length} photo slides had the ${fam} (at most ${cap})`;
      let bestMove: { i: number; pick: { spec: SlideSpec; arrangement: Arrangement; after: Arrangement[]; num?: string }; pairs: number } | null = null;
      // Round AX B: why each slide of the family could not move, in plain words (said when none of them can)
      const because: string[] = [];
      for (const i of photo.filter((k) => familyOf(arr[k]) === fam && !tried.has(k))) {
        const m = movable(i);
        if (typeof m === 'string') { because.push(`slide ${i + 1}: ${m}`); continue; }
        const near = [arr[i - 1], arr[i + 1]].filter((x): x is Arrangement => x !== undefined && x !== 'no photo');
        const why: string[] = [];
        const pick = await findMove(i, m.pic, m.ref, (got) => { const g = familyOf(got); return !!g && g !== fam && count(g) + 1 <= cap && !near.includes(got); }, why);
        if (!pick) { because.push(`slide ${i + 1}: ${why.length ? why.join('; ') : 'no other look or layout shows this photo well with every word kept'}`); continue; }
        const after = arr.map((a, k) => (k === i ? pick.arrangement : a));
        const pairs = photo.slice(1).filter((k, j) => familyOf(after[k]) === familyOf(after[photo[j]])).length;
        if (!bestMove || pairs < bestMove.pairs) bestMove = { i, pick, pairs };
      }
      if (!bestMove) {
        const k0 = photo.find((k) => familyOf(arr[k]) === fam)!;
        rows.push({ slide: k0 + 1, from: { layout: specs[k0].layout, arrangement: arr[k0] }, to: null, why: `${why0}; kept: none of them can move to another arrangement with every word kept and its photo shown well (${because.join('. ')})` });
        break;
      }
      tried.add(bestMove.i);
      move(bestMove.i, arr[bestMove.i], bestMove.pick, `${why0}: now the ${bestMove.pick.arrangement}, every word kept`);
    }
  }
    if (!moved) { settled = true; break; }
  }
  if (!settled) {
    // the cap: the deck as the last pass left it, against the best deck seen
    await measure();
    if (best && best.score < score(arr)) {
      specs = best.specs;
      swaps = swaps.slice(0, best.swaps);
      rows = rows.slice(0, best.rows);
    }
    rows.push({ slide: 0, from: { layout: '', arrangement: 'no photo' }, to: null, why: `the photo variety rule did not settle in ${VARIETY_PASSES} passes: the best deck it found is kept` });
  }
  // a slide kept for the same reason in several passes is said once
  const seen = new Set<string>();
  rows = rows.filter((r) => { const k = `${r.slide}|${r.why}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return { specs, swaps, rows, passes, settled };
}

