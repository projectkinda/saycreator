// Round BY: on a slide with a caption next to each picture (twin-photos: caption under image, caption2 under image2; do-dont: the wrong side's line next to image, the right side's next to
// image2) the pictures went into the slots by shape and upload order only, so report (17) drew the Wrapped screenshot over "a bat suit under a full moon" and the bat photo over "and one TV
// smile.". Now each caption takes the picture whose description shares its words (the automatic description, or a name the person typed: "person in bat costume against moon" for "a bat suit
// under a full moon"). Rules:
//  - only when at least one picture of the project has a description; with none the placement stays as before (nothing to check);
//  - a picture already on another slide is never taken; each caption needs its own picture; a tall picture (0.62 wide or narrower) is never put in a tile (Round BY R2);
//  - when a caption matches no picture, or its best match is already on another slide (or is tall, or is the other caption's), the slide is drawn in its text-only form: the headline
//    and the captions as one paragraph (or a statement with them as its line, whichever repeats no neighbour's layout), the captions joined with a space only (no full stop is added),
//    with a plain note. The pictures are left to the later steps (the rescue gives an unused
//    picture a slide where its layout can show it). No model call; no word changed.
import type { SlideSpec } from './designLibrary';
import { pinnedPicture, tallPicture, usedIds, withoutImages } from './imagePlace';
import { STOP_WORDS } from './pictureNames';
import { makeRef, type PicInfo } from './layouts/images';
import { validateSlideContent, type Fields } from './layouts';
import { repeatsAt } from './pointingLine';

/** The caption field next to each picture slot, per layout. */
export const CAPTION_SLOTS: Record<string, [caption: string, image: string][]> = {
  'twin-photos': [['caption', 'image'], ['caption2', 'image2']],
  'do-dont': [['wrong', 'image'], ['right', 'image2']],
};
/** The layout's headline field, for the text-only form. */
const HEAD: Record<string, string> = { 'twin-photos': 'headline', 'do-dont': 'title' };

/** A word and its simple stems: a final "s", "es", "ing" or "ed" removed, and a final "e" ("smile" and "smiling" meet at "smil"); at least 3 letters stay. */
export function captionStems(w: string): string[] {
  const out = new Set([w]);
  for (const end of ['ing', 'es', 'ed', 's', 'e']) if (w.endsWith(end) && w.length - end.length >= 3) out.add(w.slice(0, w.length - end.length));
  return [...out];
}
const wordsOf = (t: string) => (t.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP_WORDS.has(w));
/** How many different words of the description the caption shares (stemmed). */
export function captionScore(description: string, caption: string): number {
  const have = new Set(wordsOf(caption).flatMap(captionStems));
  let n = 0;
  for (const w of new Set(wordsOf(description))) if (captionStems(w).some((s) => have.has(s))) n++;
  return n;
}

export interface CaptionRow {
  slide: number;
  layout: string;
  /** 'matched': each caption has the picture its description matches; 'text': the slide is drawn as text (why says which caption). */
  result: 'matched' | 'text';
  pairs: { caption: string; picture: number | null; description: string | null; score: number }[];
  why: string;
}

/** Joins captions in order with a space: the writer's own marks only (none is added). */
export const joinCaptions = (caps: string[]): string => caps.map((c) => c.trim()).filter(Boolean).join(' ');

export function captionPass(specs: SlideSpec[], pics: PicInfo[]): { specs: SlideSpec[]; rows: CaptionRow[] } {
  const rows: CaptionRow[] = [];
  if (!pics.some((p) => p.label?.trim())) return { specs, rows };
  const out = specs.slice();
  const num = (p: PicInfo) => pics.indexOf(p) + 1;
  out.forEach((sp, i) => {
    const slots = CAPTION_SLOTS[sp.layout];
    if (!slots || pinnedPicture(sp) || sp.pin?.layout) return;
    const caps = slots.map(([c]) => (typeof sp.fields[c] === 'string' ? (sp.fields[c] as string).trim() : ''));
    // a slot with no caption has nothing to match: the slide is placed as before
    if (caps.some((c) => !c)) return;
    const elsewhere = new Map<string, number>();
    out.forEach((s, k) => { if (k !== i) usedIds(s.fields).forEach((id) => elsewhere.set(id, k + 1)); });
    const pairs: CaptionRow['pairs'] = [];
    let fail: string | null = null;
    const taken = new Set<string>();
    caps.forEach((cap) => {
      // the best description for this caption among all pictures (ties: the earlier picture)
      let best: PicInfo | null = null, score = 0;
      for (const p of pics) { const s = p.label?.trim() ? captionScore(p.label, cap) : 0; if (s > score) { best = p; score = s; } }
      pairs.push({ caption: cap, picture: best ? num(best) : null, description: best?.label?.trim() ?? null, score });
      if (fail) return;
      if (!best) fail = `"${cap}" matches no picture's description`;
      else if (elsewhere.has(best.id)) fail = `"${cap}" matches picture ${num(best)} ("${best.label!.trim()}"), which is on slide ${elsewhere.get(best.id)}`;
      else if (taken.has(best.id)) fail = `both captions match picture ${num(best)} ("${best.label!.trim()}")`;
      else if (tallPicture(best)) fail = `"${cap}" matches picture ${num(best)} ("${best.label!.trim()}"), which is too tall for a tile`;
      else taken.add(best.id);
    });
    if (!fail) {
      const fields = { ...withoutImages(sp.fields) } as Fields;
      pairs.forEach((q, k) => { const p = pics[q.picture! - 1]; fields[slots[k][1]] = makeRef({ id: p.id, w: p.width, h: p.height, ...(p.content === 'photo' ? { photo: true } : {}) }); });
      out[i] = { ...sp, fields, named: pics[pairs[0].picture! - 1].id };
      rows.push({ slide: i + 1, layout: sp.layout, result: 'matched', pairs, why: pairs.map((q) => `"${q.caption}" is next to picture ${q.picture} ("${q.description}")`).join('; ') });
      return;
    }
    // the text-only form: the headline over the captions as one paragraph (prose), or as a statement with the captions as its line; the first that fits and repeats no neighbour
    const head = String(sp.fields[HEAD[sp.layout]] ?? '').trim();
    const forms: [string, Fields][] = [['prose', { ...(head ? { heading: head } : {}), p1: joinCaptions(caps) }], ...['statement', 'statement-card'].map((l): [string, Fields] => [l, { headline: head, caption: joinCaptions(caps) }])];
    const form = forms.find(([l, f]) => validateSlideContent(l, f).ok && !repeatsAt(out, i, l));
    if (!form) return;
    out[i] = { ...sp, layout: form[0], fields: form[1], variant: undefined, density: undefined };
    rows.push({ slide: i + 1, layout: sp.layout, result: 'text', pairs, why: fail });
  });
  return { specs: rows.length ? out : specs, rows };
}
