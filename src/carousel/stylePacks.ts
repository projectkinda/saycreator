// Round CB: the pack the layout library draws a style with, found by the style's name. A built-in preset comes from presets.ts; the uploaded style on the page ("mine-reference-active",
// in memory only) is the active reference's pack; a SAVED copy of an uploaded style (a Mine style whose pack was read slide by slide from reference slides) is that saved pack. A saved
// uploaded style is drawn exactly like a fresh upload: the same writer call, the layout library, the person's pictures. A Mine style that is a template pack (the basic pack of a
// built-in style, designs drawn by the model, a recipe without a pack) gets null here and keeps the template route. The reference pictures are never needed: the layout library's
// writer call sends none. A colour set chosen on the page recolours an uploaded style the same way it recolours a preset (brandPalette.applyBrand).
import { ACTIVE_STYLE, activeReference } from '../reference/active';
import type { StylePack } from '../reference/pack';
import { isUserStyle, templateOfStyle } from '../reference/templates';
import { applyBrand } from './brandPalette';
import type { ColourScheme } from './colourSchemes';
import { getCurrentScheme, presetPackFor } from './presets';

/** The rules of this round, with switches for before/after comparisons (the app never turns them off). */
export const savedStyleRule = { on: true };
export const uploadColoursRule = { on: true };

/** A pack read slide by slide from reference slides (the whole-slide read keeps every read slide as a variant): not a basic pack built from a style's colours. */
export const isReadPack = (p: StylePack | null | undefined): p is StylePack => !!p && !p.basic && !!p.variants && Object.values(p.variants).some((v) => !!v?.length);

/** The pack of a saved uploaded style (a Mine style whose pack is a read pack), or null. */
export function savedUploadPack(name: string): StylePack | null {
  if (!savedStyleRule.on || !name || name === ACTIVE_STYLE || !isUserStyle(name)) return null;
  const p = templateOfStyle(name)?.pack;
  return isReadPack(p) ? p : null;
}

/** An uploaded style's pack in a colour set (null: its own colours). A pack with no preset look keeps no look (the brand pass only swaps its palette). */
export function recolourUpload(pack: StylePack, scheme: ColourScheme | null): StylePack {
  if (!scheme || !uploadColoursRule.on) return pack;
  const next = applyBrand(pack, { colours: scheme.colours, name: scheme.name }).pack;
  if (pack.look) return next;
  const { look: _look, ...rest } = next;
  return rest;
}

/**
 * The pack of an uploaded style: the one on the page (ACTIVE_STYLE) or a saved copy; null for anything else. `scheme`: undefined = the page's current colours, null = the style's own.
 */
export function uploadedPackFor(name: string, scheme?: ColourScheme | null): StylePack | null {
  const base = name === ACTIVE_STYLE ? (activeReference()?.pack ?? null) : savedUploadPack(name);
  if (!base) return null;
  return recolourUpload(base, scheme === undefined ? getCurrentScheme() : scheme);
}

/** Is this the name of a saved uploaded style (drawn like a fresh upload)? */
export const isSavedUpload = (name: string): boolean => !!savedUploadPack(name);

/** The pack the layout library draws `name` with: a built-in preset, the uploaded style on the page, or a saved uploaded style; null when it has none. */
export function libraryPackFor(name: string, withSaved = true, scheme?: ColourScheme | null): StylePack | null {
  return presetPackFor(name, withSaved, scheme) ?? uploadedPackFor(name, scheme);
}
