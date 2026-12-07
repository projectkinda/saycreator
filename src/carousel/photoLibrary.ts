// The person's own pictures, in the app. Adding turns a file into a stored picture (original kept, a working copy made, EXIF
// rotation applied, very large ones scaled down for drawing), keeps it in this browser, and hands the composer the numbers it
// needs. Browser only. Nothing here sends a picture anywhere.
import { useSyncExternalStore } from 'react';
import { analyseImage } from '../image-engine/photo/analyse';
import { coverCrop } from '../image-engine/draw/geometry';
import { THRESHOLDS } from '../image-engine/lint/thumbnail-lint';
import type { ObjectInput } from '../image-engine/photo/objects';
import type { PhotoInput } from '../image-engine/photo/zones';
import { setPictureResolver } from '../reference/faithful';
import { readContentOf, type ContentReading, type PictureContent } from './pictureKind';
import { cropOfBars, findBars, findGreyBars, mergeCrops, type CropRect } from './letterbox';
import { deletePicture, getPicture, isQuotaError, putPicture, storageRoom, type StoredPicture } from './photoStore';

/** What the project remembers about a picture (the picture itself is in the browser's storage). */
export interface PictureMeta {
  id: string;
  kind: 'photo' | 'object';
  name: string;
  width: number;
  height: number;
  bytes: number;
  /** A screenshot or a photo, read from its pixels when it was added (the person can switch it). Missing on an older project: treated as a screenshot (safe by default, see contentOr). */
  content?: PictureContent;
  /** Round BY: the person switched the reading with the Screenshot / Photo chip (missing: the reading made from the pixels when the picture was added). */
  contentSwitched?: true;
  /** Round 18: what the person says this picture is ("What is this?", at most 40 characters). Saved with the project; the code (and the writer) place the picture on the slide whose words match it. */
  label?: string;
  /** Round AE: the name box was filled by the automatic description (the person has not typed it). Typing in the box clears this; a typed name is never overwritten. */
  labelAuto?: boolean;
  /** Round N: black letterbox bars (Round BO: or flat dark-grey ones, tone 'grey') found when the picture was added (a photo only): the part of the picture without them, in its own pixels. The file is never changed. */
  crop?: CropRect;
  /** Round N: the person switched on "Keep the full picture": the crop is not used. */
  fullPicture?: boolean;
  /** Round U: "Fill the slide" as the person set it: 'on' fills even when the measure says no (at most 40% cut), 'off' keeps the photo whole; missing: the measure decides. */
  fill?: 'on' | 'off';
}

export const MAX_FILE_BYTES = 60 * 1024 * 1024;
export const MAX_PIXELS = 120_000_000;
export const WORK_MAX = 3000;
/** The longest side the working copy keeps. The final slide is 1080 by 1350, so nothing is drawn below that unless the original was. */
export class PictureError extends Error {}

const SAME_BROWSER = 'Your pictures stay in this browser. They are never sent anywhere.';
export const PRIVACY_LINE = SAME_BROWSER;

export interface Prepared {
  stored: StoredPicture;
  /** Plain notes (for example a photo that is small, or an object with no transparent parts). */
  notes: string[];
  /** What the pixels say: a screenshot or a photo, with the numbers (a photo kind only). */
  reading?: ContentReading;
  /** Round N: the letterbox crop of a photo (null: no bars). */
  crop?: CropRect | null;
}

const newId = () => 'p-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);

const canvasBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new PictureError('This browser could not make a copy of the picture.'))), type, q));

/** The screenshot-or-photo reading of the working copy (nothing when the canvas cannot be read: the picture counts as a screenshot). */
function readingOf(c: HTMLCanvasElement, w: number, h: number, png = false, name = ''): { reading?: ContentReading } {
  try {
    return { reading: readContentOf(c, w, h, png, name) };
  } catch {
    return {};
  }
}

/** The letterbox crop of a picture (in its own pixels W x H), read on a small copy of the working canvas; null when it has no bars or cannot be read. */
function barsCrop(c: HTMLCanvasElement, W: number, H: number): CropRect | null {
  try {
    const k = Math.min(1, 600 / Math.max(c.width, c.height));
    const w = Math.max(8, Math.round(c.width * k)), h = Math.max(8, Math.round(c.height * k));
    const s = document.createElement('canvas');
    s.width = w;
    s.height = h;
    const g = s.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(c, 0, 0, w, h);
    const b = findBars(g.getImageData(0, 0, w, h).data, w, h);
    const black = cropOfBars(b, w, h, W, H);
    // Round BO: flat dark-grey bars on a side pair without black ones, read on the full working copy (a small copy averages a dark photo's grain away)
    // (its own guard: when the grey look-up cannot read the copy, the black crop stands as it always did)
    const rows = !b.top && !b.bottom, cols = !b.left && !b.right;
    let grey: CropRect | null = null;
    if (rows || cols) {
      try {
        const gc = cropOfBars(findGreyBars(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { rows, cols }), c.width, c.height, W, H);
        grey = gc ? { ...gc, tone: 'grey' } : null;
      } catch {
        grey = null;
      }
    }
    return mergeCrops(black, grey, W, H);
  } catch {
    return null;
  }
}

/** Turns a file into a stored picture. Throws PictureError with a plain message when the file cannot be used. */
export async function prepare(file: File, kind: 'photo' | 'object'): Promise<Prepared> {
  if (file.size === 0) throw new PictureError(`"${file.name}" is empty, so it cannot be used.`);
  if (file.size > MAX_FILE_BYTES) throw new PictureError(`"${file.name}" is ${(file.size / 1048576).toFixed(0)} MB. The limit is ${MAX_FILE_BYTES / 1048576} MB: make it smaller and add it again.`);
  let bm: ImageBitmap;
  try {
    // 'from-image' turns a phone photo the right way up from its EXIF orientation.
    bm = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Browsers that read HEIC themselves (Safari) get here only if the file is damaged; the others cannot read it at all.
    const heic = /heic|heif/i.test(file.type + file.name);
    throw new PictureError(heic ? `"${file.name}": This is an HEIC photo. Convert it to JPG or PNG, then add it again.` : `"${file.name}" could not be read as a picture. It may be damaged or not a picture. JPEG, PNG and WebP files work.`);
  }
  try {
    const { width, height } = bm;
    if (width * height > MAX_PIXELS) throw new PictureError(`"${file.name}" is ${width} by ${height} pixels, which is too big to open safely (the limit is ${MAX_PIXELS / 1e6} million pixels). Make it smaller and add it again.`);
    const k = Math.min(1, WORK_MAX / Math.max(width, height));
    const ww = Math.max(1, Math.round(width * k));
    const wh = Math.max(1, Math.round(height * k));
    const c = document.createElement('canvas');
    c.width = ww;
    c.height = wh;
    const g = c.getContext('2d')!;
    if (kind === 'photo') {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, ww, wh);
    }
    g.imageSmoothingQuality = 'high';
    g.drawImage(bm, 0, 0, ww, wh);
    const notes: string[] = [];
    if (kind === 'object') {
      // Does it have any see-through part? Looked for on a small copy.
      const s = document.createElement('canvas');
      s.width = 48;
      s.height = 48;
      const sg = s.getContext('2d', { willReadFrequently: true })!;
      sg.drawImage(bm, 0, 0, 48, 48);
      const d = sg.getImageData(0, 0, 48, 48).data;
      let clear = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 250) clear++;
      if (clear === 0) notes.push(`"${file.name}" has no transparent parts, so it will show as a plain rectangle. A PNG with a see-through background works best.`);
    }
    const work = kind === 'photo' ? await canvasBlob(c, 'image/jpeg', 0.92) : await canvasBlob(c, 'image/png');
    if (kind === 'photo' && Math.min(width, height) < 700) notes.push(`"${file.name}" is small (${width} by ${height} pixels), so it will look soft on a full slide.`);
    const rd = kind === 'photo' ? readingOf(c, ww, wh, /png/i.test(file.type), file.name) : {};
    // Round N: black letterbox bars (Round BO: and flat dark-grey ones on both sides), looked for on a copy at most 600 px on its long side; the crop is used only while the picture counts as a photo (never for a screenshot)
    const crop = kind === 'photo' ? barsCrop(c, width, height) : null;
    return { stored: { id: newId(), kind, name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'picture', original: file, work, width, height, workWidth: ww, workHeight: wh, addedAt: Date.now() }, notes, ...rd, ...(crop ? { crop } : {}) };
  } finally {
    bm.close();
  }
}

// ---------- what is in memory ----------

interface Live {
  meta: PictureMeta;
  url: string;
  work: Blob;
  /** The file as added (a photo's work copy is a JPEG, so a transparent background is only visible here). */
  original: Blob;
  stats?: PhotoInput['stats'];
  /** Kept only in this tab: the browser would not store it. */
  memoryOnly: boolean;
  workWidth: number;
  workHeight: number;
}
const live = new Map<string, Live>();
const missing = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
let storageProblem = '';
const bump = () => {
  version++;
  listeners.forEach((l) => l());
};

async function statsOf(work: Blob): Promise<PhotoInput['stats']> {
  const bm = await createImageBitmap(work);
  try {
    return analyseImage(bm as unknown as Parameters<typeof analyseImage>[0], 1080 / 1350);
  } finally {
    bm.close();
  }
}

function toLive(p: StoredPicture, memoryOnly: boolean): Live {
  return { meta: { id: p.id, kind: p.kind, name: p.name, width: p.width, height: p.height, bytes: p.original.size }, url: URL.createObjectURL(p.work), work: p.work, original: p.original, memoryOnly, workWidth: p.workWidth, workHeight: p.workHeight };
}

/** Adds a picture. Resolves with its meta, whether the browser kept it, and notes; rejects with a PictureError for an unusable file. */
export async function addPicture(file: File, kind: 'photo' | 'object'): Promise<{ meta: PictureMeta; kept: boolean; notes: string[] }> {
  const { stored, notes, reading, crop } = await prepare(file, kind);
  let kept = true;
  try {
    await putPicture(stored);
  } catch (e) {
    kept = false;
    storageProblem = isQuotaError(e) ? 'This browser has no room left for your pictures, so they will be lost when you refresh. Remove some, or free space, and add them again.' : 'This browser would not keep your pictures, so they will be lost when you refresh. The project still works here.';
  }
  const l = toLive(stored, !kept);
  if (reading) l.meta.content = reading.content;
  if (crop) l.meta.crop = crop;
  if (kind === 'photo') l.stats = await statsOf(stored.work).catch(() => undefined);
  live.set(stored.id, l);
  bump();
  return { meta: l.meta, kept, notes };
}

export async function removePicture(id: string) {
  dropUrls(id);
  const l = live.get(id);
  if (l) URL.revokeObjectURL(l.url);
  live.delete(id);
  missing.delete(id);
  bump();
  await deletePicture(id).catch(() => undefined);
}

/** After a refresh: gets the pictures the project remembers back out of the browser's storage. */
export async function hydrate(metas: PictureMeta[]) {
  for (const m of metas) {
    if (live.has(m.id)) continue;
    try {
      const p = await getPicture(m.id);
      if (!p) {
        missing.add(m.id);
        continue;
      }
      const l = toLive(p, false);
      if (p.kind === 'photo') l.stats = await statsOf(p.work).catch(() => undefined);
      live.set(m.id, l);
      missing.delete(m.id);
    } catch {
      missing.add(m.id);
    }
  }
  bump();
}

// ---------- pictures inside a drawn slide ----------
// A slide drawn by the layout library holds a picture as a reference ("picture:<id>#..."); when the slide is turned into a picture (the preview, the gallery, the export) the reference is
// replaced by the stored picture, scaled to at most 1600 px on its long side (a slot is never wider than 1080), as a data: URL. Cached per picture.
const dataUrls = new Map<string, Promise<string | null>>();
/** Round N: the letterbox crop in use for each picture (set from the project's pictures by syncPictureCrops). */
const crops = new Map<string, { crop: CropRect; width: number; height: number }>();
/** Round N: tells the drawing which pictures are drawn without their bars (a photo with a crop, unless the person keeps the full picture). Pictures whose crop changed are drawn again. */
export function syncPictureCrops(metas: PictureMeta[]) {
  let changed = false;
  const want = new Map(metas.filter((m) => m.crop && !m.fullPicture && m.content !== 'screenshot').map((m) => [m.id, { crop: m.crop!, width: m.width, height: m.height }]));
  for (const id of new Set([...crops.keys(), ...want.keys()])) {
    const a = crops.get(id), b = want.get(id);
    if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) continue;
    if (b) crops.set(id, b);
    else crops.delete(id);
    dropUrls(id);
    changed = true;
  }
  if (changed) bump();
}
export const PICTURE_DRAW_MAX = 1600;
/** Round AL part 3: the long side of a picture inside a layout picker tile (a tile is 220 px wide: a 480 px copy is sharp there and much quicker to draw than the 1600 px one). */
export const PICTURE_THUMB_MAX = 480;
/** Forgets every copy of a picture (the full one and the small ones). */
const dropUrls = (id: string) => { for (const k of [...dataUrls.keys()]) if (k === id || k.startsWith(id + '@')) dataUrls.delete(k); };
/** The picture as a data: URL, at most `max` px on its long side (the full drawing size by default). Cached per picture and size. */
export function pictureDataUrl(id: string, max = PICTURE_DRAW_MAX): Promise<string | null> {
  const key = max === PICTURE_DRAW_MAX ? id : `${id}@${max}`;
  let p = dataUrls.get(key);
  if (!p) {
    p = (async () => {
      const blob = live.get(id)?.work;
      if (!blob) return null;
      const bm = await createImageBitmap(blob);
      try {
        // the part of the picture without its letterbox bars (the crop is in the original's pixels; the working copy may be smaller)
        const cr = crops.get(id);
        const kx = cr ? bm.width / cr.width : 1, ky = cr ? bm.height / cr.height : 1;
        const src = cr ? { x: cr.crop.x * kx, y: cr.crop.y * ky, w: cr.crop.w * kx, h: cr.crop.h * ky } : { x: 0, y: 0, w: bm.width, h: bm.height };
        const k = Math.min(1, max / Math.max(src.w, src.h));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(src.w * k));
        c.height = Math.max(1, Math.round(src.h * k));
        c.getContext('2d')!.drawImage(bm, src.x, src.y, src.w, src.h, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.88);
      } finally {
        bm.close();
      }
    })();
    dataUrls.set(key, p);
    p.then((v) => v === null && dataUrls.delete(key));
  }
  return p;
}
setPictureResolver(async (ref, max) => pictureDataUrl(ref.slice('picture:'.length).split('#')[0], max));

/** Changes whenever a picture becomes available or goes: a slide drawn before its pictures were loaded must not be reused afterwards. */
export const pictureStamp = () => version;
export const isMissing = (id: string) => missing.has(id);
export const memoryOnlyCount = () => [...live.values()].filter((l) => l.memoryOnly).length;

/** The photos in the order of the project's list, as the composer takes them. */
export function photoInputs(metas: PictureMeta[]): PhotoInput[] {
  const out: PhotoInput[] = [];
  for (const m of metas) {
    const l = live.get(m.id);
    if (l && l.meta.kind === 'photo') out.push({ id: m.id, src: l.url, width: l.workWidth, height: l.workHeight, label: m.name, ...(l.stats ? { stats: l.stats } : {}) });
  }
  return out;
}
export function objectInputs(metas: PictureMeta[]): ObjectInput[] {
  const out: ObjectInput[] = [];
  for (const m of metas) {
    const l = live.get(m.id);
    if (l && l.meta.kind === 'object') out.push({ id: m.id, src: l.url, width: l.workWidth, height: l.workHeight });
  }
  return out;
}
export const urlOf = (id: string) => live.get(id)?.url ?? null;
export const workBlobOf = (id: string) => live.get(id)?.work ?? null;
export const originalBlobOf = (id: string) => live.get(id)?.original ?? null;
export const sizeOf = (id: string) => (live.get(id) ? { width: live.get(id)!.meta.width, height: live.get(id)!.meta.height } : null);
export const nameOf = (id: string) => live.get(id)?.meta.name ?? null;

/** The existing "photo resolution for this crop" rule, applied to a photo in a box on a slide: is it stretched too much? */
export function resolutionNote(id: string, boxWidth: number, boxHeight: number, focal?: { x: number; y: number }): string | null {
  const s = sizeOf(id);
  if (!s) return null;
  const crop = coverCrop(s.width, s.height, boxWidth, boxHeight, focal);
  const upscale = boxWidth / crop.sw;
  if (upscale <= THRESHOLDS.maxUpscale) return null;
  return `After cropping, the photo is only ${Math.round(crop.sw)} px wide and is stretched ${upscale.toFixed(2)}x to fill ${Math.round(boxWidth)} px, so it will look soft. Use a bigger photo.`;
}

export const currentStorageProblem = () => storageProblem;

// ---------- React ----------

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** Re-renders when pictures are added, removed or read back. Returns a number that changes each time. */
export const useLibraryVersion = () => useSyncExternalStore(subscribe, () => version);

/** Test hook: forget everything in memory (the stored pictures stay). */
export function forgetMemory() {
  dataUrls.clear();
  live.forEach((l) => URL.revokeObjectURL(l.url));
  live.clear();
  missing.clear();
  storageProblem = '';
  bump();
}

/** A plain sentence when the browser's storage is nearly full (null when there is plenty of room or it does not say). */
export async function storageRoomNote(): Promise<string> {
  const r = await storageRoom();
  if (!r || r.used / r.quota < 0.8) return '';
  return `This browser’s storage for this site is ${Math.round((r.used / r.quota) * 100)}% full. Remove pictures you no longer need so new ones can be kept.`;
}
