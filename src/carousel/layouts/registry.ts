// Round BV: the layout table on its own. library.ts fills it once every layout list has loaded; the layout lists look a layout up here (only while drawing, never as they load),
// so they need not import library.ts.
import type { LayoutDef, LayoutId } from './types';

export const LAYOUTS_BY_ID = {} as Record<LayoutId, LayoutDef>;
export const layoutDef = (id: string): LayoutDef | undefined => LAYOUTS_BY_ID[id as LayoutId];
