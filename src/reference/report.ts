// "Download report": a small report.json (no image data) and one compare.jpg (reference slides on top, generated slides below, numbered), both built when the person clicks
// and never stored. No model calls: the slides are composed and drawn again with the code only.
import type { Doc } from '../carousel/doc';
import { composeDoc, renderer, styleByName, type Rendered } from '../carousel/render';
import { loadSaved, timingTable } from '../live/jobs';
import { activeReference } from './active';
import { bitmapFromUrl } from './images';
import { contentOr } from '../carousel/pictureKind';
import { layoutText } from '../image-engine/draw/text';
import { pictureUseOf, picturesUnusedOf } from '../carousel/imagePlace';
import { photoSlidesOf } from '../carousel/photoSlides';
import type { TextLayer } from '../image-engine/types';

export type SlideVerdict = 'good' | 'meh' | 'bad';
export interface ReportOptions {
  doc: Doc;
  includeRefs: boolean;
  verdicts: Record<number, SlideVerdict | undefined>;
  note: string;
}

const colourOf = (v: unknown): string => (typeof v === 'string' ? v : ((v as { stops?: { color: string }[] })?.stops?.[0]?.color ?? ''));

/** What was read from the references, in plain values: colours, fonts, layouts, the drawn boxes, and what the drawing could not make. */
export function readSummary(spec: Record<string, any> | undefined) {
  if (!spec) return null;
  const pal0 = Object.values((spec.palettes ?? {}) as Record<string, Record<string, unknown>>)[0] ?? {};
  const free = (spec.free ?? {}) as Record<string, { slots?: unknown[]; shapes?: unknown[]; photos?: unknown[]; background?: { kind?: string }; missing?: string[] }>;
  return {
    colours: Object.fromEntries(Object.entries(pal0).map(([k, v]) => [k, colourOf(v)]).filter(([, v]) => v)),
    fonts: spec.fonts ?? null,
    layouts: Object.fromEntries(Object.entries((spec.layouts ?? {}) as Record<string, { use: string }[]>).map(([t, r]) => [t, r.map((x) => x.use)])),
    graphics: Object.fromEntries(Object.entries(free).map(([t, f]) => [t, { textBoxes: f.slots?.length ?? 0, shapes: f.shapes?.length ?? 0, photoRegions: f.photos?.length ?? 0, background: f.background?.kind ?? null }])),
    skippedAsUnknown: [...new Set(Object.values(free).flatMap((f) => f.missing ?? []))],
  };
}

/**
 * Round AW: the saved library record as the report shows it. The switch is stored as `keepEverySentence`, but the report's top-level `keepEverySentence` says what happened (Round AQ), so
 * the copy names the switch `keepEverySentenceAsked`, as the top level does: no field name carries two values. The saved deck itself is not changed.
 */
export function libraryForReport<T extends object>(lib: T): T {
  return Object.fromEntries(Object.entries(lib).map(([k, v]) => [k === 'keepEverySentence' ? 'keepEverySentenceAsked' : k, v])) as T;
}

/** Role, final size and word count of each visible text layer of a slide (the size is the fitted one, as drawn). */
export function textSizesOf(layers: unknown[]): { role: string; size: number; words: number }[] {
  return (layers as { kind?: string; visible?: boolean; name?: string; text?: string; style?: { size: number } }[])
    .filter((l) => l.kind === 'text' && l.visible !== false && (l.text ?? '').trim())
    .map((l) => {
      let size = l.style?.size ?? 0;
      try {
        size = layoutText(l as unknown as TextLayer).size;
      } catch {
        /* fonts not ready: the design size */
      }
      return { role: l.name ?? '', size: Math.round(size), words: (l.text ?? '').trim().split(/\s+/).length };
    });
}

// Round M: the words and the visible text live in ../carousel/sourceCheck (the page uses them too); re-exported here so every import keeps working.
export { wordsOfText, visibleTextOf } from '../carousel/sourceCheck';
import { inPartNote, sentencesInPartOf, sourceNotOnSlidesOf, visibleTextOf, wordsOfText } from '../carousel/sourceCheck';
/**
 * The wording check (measure only: the slides are never changed): every visible word of every slide is compared with the words of the source text. `wordsNotInSource` are the words the slides show
 * that the text does not have, `slidesWithChangedWording` the slide numbers (1-based) that show at least one, `matchPercent` the share of visible words that are in the source.
 */
export function wordingCheckOf(source: string, slideTexts: string[]): { totalWords: number; matchPercent: number | null; wordsNotInSource: string[]; slidesWithChangedWording: number[]; perSlide: { slide: number; words: number; notInSource: string[] }[] } {
  const have = new Set(wordsOfText(source));
  let total = 0;
  let match = 0;
  const notIn: string[] = [];
  const changed: number[] = [];
  const perSlide = slideTexts.map((t, i) => {
    const ws = wordsOfText(t);
    const miss = ws.filter((w) => !have.has(w));
    total += ws.length;
    match += ws.length - miss.length;
    miss.forEach((w) => !notIn.includes(w) && notIn.push(w));
    if (miss.length) changed.push(i + 1);
    return { slide: i + 1, words: ws.length, notInSource: [...new Set(miss)] };
  });
  return { totalWords: total, matchPercent: total && have.size ? Math.round((match / total) * 1000) / 10 : null, wordsNotInSource: notIn, slidesWithChangedWording: changed, perSlide };
}
/**
 * Round BX: a slide's layers without the numbers a list layout draws itself (numbered-list, stepper, numbered-stagger ... number their rows 1, 2, 3): the text layers that hold only a number,
 * when those numbers on the slide are exactly 1 to n (two at least). They are the layout's marks, not words of the writer, so the wording check no longer lists them ("2" and "4" were listed as
 * words not in the text). A number the writer wrote (a lone "41", a step's own number, a list whose numbers are not 1 to n) is still read.
 */
export function withoutListNumerals(layers: unknown[]): unknown[] {
  const ls = layers as { kind?: string; text?: string; visible?: boolean }[];
  const num = (l: { kind?: string; text?: string; visible?: boolean }) => l.kind === 'text' && l.visible !== false && /^\d{1,2}$/.test((l.text ?? '').trim());
  const ns = ls.filter(num).map((l) => Number((l.text ?? '').trim())).sort((a, b) => a - b);
  if (ns.length < 2 || !ns.every((n, k) => n === k + 1)) return layers;
  return ls.filter((l) => !num(l));
}
/**
 * Round BY: each photo of the project as the code saw it when it made the deck: its number, size, the screenshot-or-photo reading (from its pixels when it was added, or the person's switch;
 * a picture with no reading counts as a screenshot) and its name, typed or automatic. Report (17) could not say why a PNG screenshot was placed as a photo: this says it.
 */
export function pictureReadingsOf(photos: { id: string; kind?: string; width: number; height: number; content?: 'screenshot' | 'photo'; contentSwitched?: true; label?: string; labelAuto?: boolean }[]) {
  return photos.filter((p) => p.kind === undefined || p.kind === 'photo').map((p, i) => ({
    picture: i + 1,
    id: p.id,
    width: p.width,
    height: p.height,
    reading: contentOr(p.content),
    readFrom: p.content === undefined ? 'no reading (treated as a screenshot)' : p.contentSwitched ? 'switched by you' : 'its pixels',
    name: p.label?.trim() ? p.label.trim() : null,
    nameFrom: p.label?.trim() ? (p.labelAuto ? 'automatic' : 'typed') : null,
  }));
}
/** Fields that are not words of the text: a button (an action, checked by the closing rule), numerals and positions, pictures, the accent list. */
const NOT_WORDS = new Set(['button', 'button1', 'button2', 'step', 'num', 'numeral', 'number', 'numbers', 'position', 'bar', 'accent', 'url', 'brand', 'current']);
/**
 * Phrase level (Round 13, measure only): for every slide field (kicker, headline, caption, sub, a card, each list item ...), whether its words, in order, are a CONTIGUOUS run of the source text
 * (case, punctuation, list numbers ignored). A field that is not (a kicker or a headline the writer made up, a reordered sentence) is listed with its slide and field name.
 */
export function fieldsNotInSourceOf(source: string, specs: { fields: Record<string, unknown> }[]): { slide: number; field: string; text: string }[] {
  const src = wordsOfText(source.replace(/^[ \t]*(?:\d{1,2}[.)]|[-*\u2022])[ \t]+/gm, ''));
  const contiguous = (ws: string[]) => {
    if (!ws.length) return true;
    for (let i = 0; i + ws.length <= src.length; i++) {
      let k = 0;
      while (k < ws.length && src[i + k] === ws[k]) k++;
      if (k === ws.length) return true;
    }
    return false;
  };
  const out: { slide: number; field: string; text: string }[] = [];
  specs.forEach((sp, i) => {
    for (const [k, v] of Object.entries(sp.fields ?? {})) {
      if (NOT_WORDS.has(k) || /^image\d?$/.test(k)) continue;
      for (const t of Array.isArray(v) ? v : [v]) {
        if (typeof t !== 'string' || !t.trim()) continue;
        const ws = wordsOfText(t);
        if (!ws.length || ws.every((w) => /^\d+$/.test(w))) continue;
        if (!contiguous(ws)) out.push({ slide: i + 1, field: k, text: t.trim() });
      }
    }
  });
  return out;
}
/** The library layout slide i was drawn with, when the layout library drew that slide (else null: the old route's own layout and rule are reported). */
export function libraryLayoutOf(doc: Doc, i: number): string | null {
  const d = doc.designed;
  if (!d?.library || !d.slides?.[String(i)]) return null;
  return d.library.layouts?.[i] ?? d.layouts?.[String(i)] ?? null;
}

export async function buildReport(o: ReportOptions): Promise<{ json: string; compare: Blob | null; slides: number }> {
  const composed = composeDoc(o.doc);
  const rendered: Rendered[] = [];
  for (const s of composed.slides) rendered.push(await renderer.render(s, composed.margin));
  const act = activeReference();
  const spec = (act?.spec ?? styleByName(o.doc.style)?.spec) as Record<string, any> | undefined;
  const job = await loadSaved()
    .then((j) => j.find((x) => x.cost) ?? j[0])
    .catch(() => undefined);
  const report = {
    kind: 'say-creator-report',
    createdAt: new Date().toISOString(),
    style: o.doc.style,
    format: o.doc.format,
    referenceFiles: (act?.report?.files ?? []).map((f) => ({ name: f.name, bytes: f.bytes ?? null, width: f.width, height: f.height })),
    read: readSummary(spec),
    wholeRead: act?.whole ?? null,
    model: job
      ? { job: job.title, calls: job.cost?.calls ?? null, pictures: job.cost?.images ?? null, seconds: Math.round((((job.endedAt ?? job.startedAt) - job.startedAt) / 1000) * 10) / 10, stages: timingTable(job).map((r) => ({ stage: r.stage, seconds: r.seconds })), fromCache: !!job.cached }
      : { calls: null, seconds: null, note: 'No job has been run in this browser yet.' },
    route: o.doc.route?.route ?? (o.doc.designed ? 'designed' : 'pack'),
    /** The text the person typed, as the writer received it. */
    sourceText: o.doc.topic ?? '',
    /** Round 13: the project's pictures and what became of them in the final deck. */
    pictures: o.doc.designed?.library?.plan?.specs ? pictureUseOf(o.doc.designed.library.plan.specs, (o.doc.photos ?? []).filter((p) => p.kind === 'photo').map((p) => ({ id: p.id, width: p.width, height: p.height, content: contentOr(p.content) }))) : null,
    /** Round 12: every visible word of every slide compared with the source text (measure only, nothing is changed). */
    wordingCheck: { ...wordingCheckOf(o.doc.topic ?? '', composed.slides.map((s) => visibleTextOf(withoutListNumerals((s as unknown as { plan?: { layers?: unknown[] } }).plan?.layers ?? [])))), fieldsNotInSource: o.doc.designed?.library?.plan?.specs ? fieldsNotInSourceOf(o.doc.topic ?? '', o.doc.designed.library.plan.specs as { fields: Record<string, unknown> }[]) : [] },
    /** Round BY: each picture as the code saw it: its size, whether it was read as a screenshot or a photo (and whether the person switched that), and its name (typed or automatic). */
    pictureReadings: pictureReadingsOf(o.doc.photos ?? []),
    /** Round M: the sentences of the text that are on no slide (a sentence is on a slide when 80% of its words are on one slide, in order). */
    sourceNotOnSlides: (({ total: _t, ...r }) => r)(sourceNotOnSlidesOf(o.doc.topic ?? '', composed.slides.map((s) => visibleTextOf((s as unknown as { plan?: { layers?: unknown[] } }).plan?.layers ?? [])))),
    routeReason: o.doc.route?.reason ?? (o.doc.designed ? 'Designed slides are present (the route was not recorded).' : 'No route was recorded for this project: the style templates are assumed to have filled the slides.'),
    designedCalls: o.doc.designed?.calls ?? null,
    // Round O: what the person asked for and what was made (the writer's answer is never cut to the count)
    slidesRequested: o.doc.designed?.library?.slidesRequested ?? null,
    slidesMade: o.doc.script?.slides.length ?? (o.doc.designed?.library?.layouts?.length ?? null),
    // Round AQ: what happened, not the switch: true only when every sentence of the text is on a finished slide (the switch itself is keepEverySentenceAsked)
    keepEverySentence: o.doc.designed?.library?.keepEverySentence === undefined ? null : sourceNotOnSlidesOf(o.doc.topic ?? '', composed.slides.map((s) => visibleTextOf((s as unknown as { plan?: { layers?: unknown[] } }).plan?.layers ?? []))).count === 0,
    keepEverySentenceAsked: o.doc.designed?.library?.keepEverySentence ?? null,
    // Round Q: the pictures no slide uses, by the names the person typed
    picturesUnused: o.doc.designed?.library?.plan ? picturesUnusedOf(o.doc.designed.library.plan.specs, o.doc.photos ?? []) : null,
    // Round R: the photo slides the code added for unused photos (no text on them), as the deck is now
    photoSlidesAdded: o.doc.designed?.library?.plan ? photoSlidesOf(o.doc.designed.library.plan.specs, o.doc.photos ?? []) : null,
    // Round S: the slides the person removed and moved in Edit slides (slide numbers as they were at the time); the slides below are numbered as the deck is now
    manualEdits: o.doc.designed?.library?.manualEdits ? { removed: o.doc.designed.library.manualEdits.removed.map((r) => ({ slide: r.slide, layout: r.layout })), moved: o.doc.designed.library.manualEdits.moved.map((m) => ({ from: m.from, to: m.to })) } : { removed: [], moved: [] },
    // Round T: the slides with text over a picture, measured on the slide as drawn (light text against the 90th percentile of the pixels behind it, dark text against the 10th; 3:1 from 48 px, else 4.5:1)
    // (Round BN: a slide whose picture could not be read says "could not check", with the reason; its roles carry no ratio)
    photoContrast: (o.doc.designed?.library?.photoContrast ?? []).map((r) => ({ slide: r.slide, layout: r.layout, pass: r.pass, ...(r.unchecked ? { result: 'could not check', why: r.unchecked } : {}), roles: r.roles.map((q) => ({ role: q.role, ratio: q.checked === false ? null : q.ratio, threshold: q.threshold, pass: q.pass, ...(q.checked === false ? { result: 'could not check' } : {}), tone: q.tone, size: q.size, repair: q.repair ?? null })) })),
    designed: o.doc.designed ? { calls: o.doc.designed.calls, tokens: o.doc.designed.tokens ?? null, layouts: o.doc.designed.layouts ?? null, fallbacks: o.doc.designed.fallbacks, notes: o.doc.designed.notes, requestBytes: o.doc.designed.requestBytes ?? null, library: o.doc.designed.library ? libraryForReport(o.doc.designed.library) : null, model: 'DRAW_MODEL, else CAROUSEL_MODEL, else sonnet (server setting)' } : o.doc.route?.error ? { failed: true, error: o.doc.route.error, requestBytes: o.doc.route.requestBytes ?? null } : null,
    slides: composed.slides.map((s, i) => ({
      number: i + 1,
      // Round T: this slide's text over its picture, as measured (null: no text crosses a picture)
      photoContrast: ((r) => (r ? r.roles.map((q) => ({ role: q.role, ratio: q.checked === false ? null : q.ratio, threshold: q.threshold, pass: q.pass, ...(q.checked === false ? { result: 'could not check', why: r.unchecked ?? null } : {}), repair: q.repair ?? null })) : null))(o.doc.designed?.library?.photoContrast?.find((r) => r.slide === i + 1)),
      type: s.type,
      // a deck the layout library drew: the library layout each slide really uses, and none of the old route's rule / because / palette lines (they describe a drawing that did not happen)
      ...(libraryLayoutOf(o.doc, i)
        ? { layout: libraryLayoutOf(o.doc, i), drawnBy: 'layout library' }
        : { layout: s.layout, rule: s.rule, palette: s.palette, because: s.because }),
      // Round BG: the closing of a library deck that shows a sentence of the text only in part says which words are missing or out of order
      notes: [...((s as unknown as { notes?: string[] }).notes ?? []).slice(0, 6), ...(libraryLayoutOf(o.doc, i) && i === composed.slides.length - 1 ? sentencesInPartOf(o.doc.topic ?? '', visibleTextOf((s as unknown as { plan?: { layers?: unknown[] } }).plan?.layers ?? [])).map(inPartNote) : [])],
      checks: rendered[i].lint.map((l) => ({ id: l.id, label: l.label, pass: l.pass, ...(l.warn ? { warn: true } : {}), reason: l.reason, ...(l.measured !== undefined ? { measured: l.measured, limit: l.limit } : {}) })),
      failedChecks: rendered[i].lint.filter((l) => !l.pass).map((l) => l.id),
      warnings: rendered[i].warnings.slice(0, 6),
      repairs: [...rendered[i].repairs, ...(o.doc.designed?.library?.repairs ?? []).filter((q) => q.slide === i + 1).map((q) => `${q.from}${q.result === 'repaired' ? ' -> ' + q.to : ''} (${q.result}: ${q.failed.join('; ')})`)],
      /** The final text sizes: each visible text layer's role, final size (px, as fitted) and words. */
      textSizes: textSizesOf((s as unknown as { plan?: { layers?: unknown[] } }).plan?.layers ?? []),
      words: textSizesOf((s as unknown as { plan?: { layers?: unknown[] } }).plan?.layers ?? []).reduce((a, t) => a + t.words, 0),
      verdict: o.verdicts[i] ?? null,
    })),
    whatIWantedAndWhatsWrong: o.note.trim(),
  };
  const refs = o.includeRefs ? (act?.report?.thumbs ?? []) : [];
  const compare = rendered.length || refs.length ? await compareImage(refs, rendered.map((r) => r.png)) : null;
  return { json: JSON.stringify(report, null, 2), compare, slides: rendered.length };
}

/** One picture about 1600 px wide: the reference slides on top (R1, R2...), the generated slides below (1, 2...), up to 6 to a row. Nothing is stored. */
export async function compareImage(refUrls: string[], generated: Blob[]): Promise<Blob> {
  const W = 1600;
  const gap = 16;
  const label = 34;
  const per = 6;
  const sets: { name: string; bms: ImageBitmap[]; tag: string }[] = [];
  if (refUrls.length) sets.push({ name: 'Reference', bms: await Promise.all(refUrls.map((u) => bitmapFromUrl(u))), tag: 'R' });
  if (generated.length) sets.push({ name: 'Generated', bms: await Promise.all(generated.map((b) => createImageBitmap(b))), tag: '' });
  const cols = Math.min(per, Math.max(1, ...sets.map((s) => s.bms.length)));
  const cw = Math.floor((W - gap * (cols + 1)) / cols);
  // Row heights: the tallest picture of a row, scaled to the cell width.
  const rows: { set: number; items: ImageBitmap[]; h: number; start: number }[] = [];
  sets.forEach((s, si) => {
    for (let i = 0; i < s.bms.length; i += cols) {
      const items = s.bms.slice(i, i + cols);
      rows.push({ set: si, items, start: i, h: Math.round(Math.max(...items.map((b) => (b.height / b.width) * cw))) });
    }
  });
  const head = 40;
  const H = rows.reduce((a, r, i) => a + r.h + label + gap + (i === 0 || rows[i - 1].set !== r.set ? head : 0), gap);
  const c = new OffscreenCanvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2f2f2';
  g.fillRect(0, 0, W, H);
  let y = gap;
  rows.forEach((r, ri) => {
    if (ri === 0 || rows[ri - 1].set !== r.set) {
      g.fillStyle = '#111';
      g.font = 'bold 26px sans-serif';
      g.fillText(sets[r.set].name, gap, y + 28);
      y += head;
    }
    r.items.forEach((b, i) => {
      const x = gap + i * (cw + gap);
      const h = Math.round((b.height / b.width) * cw);
      g.fillStyle = '#111';
      g.font = 'bold 22px sans-serif';
      g.fillText(`${sets[r.set].tag}${r.start + i + 1}`, x, y + 24);
      g.drawImage(b, x, y + label, cw, h);
    });
    y += r.h + label + gap;
  });
  sets.forEach((s) => s.bms.forEach((b) => b.close()));
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
}
