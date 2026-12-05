// Round BS: words centred in their box, measured on the drawing.
// A layout that means its words to sit in the middle of a card, plate, panel or pill says so (Draw.centreIn: the box, and whether across as well as up and down). After the slide is drawn,
// the words inside that box are moved as one group (headline, its highlight bar, kicker and caption together) so the centre of their INK (the glyphs as the font draws them, not their line
// boxes) is the box's centre; the text layers move with them, so the layer boxes the other checks read stay where the words are. The box is written on the drawing (data-centre-in), and the
// check "centred-in-box" measures the ink against it again. A layout that declares no box is not moved and not checked.

/** A box the words inside it are centred in: across and up and down ('both'), or only up and down ('vertical': the words are set flush left by design). */
export interface CentreBox { x: number; y: number; w: number; h: number; axes: 'both' | 'vertical' }
interface Box { x: number; y: number; w: number; h: number }

/** How far the ink's centre may sit from the box's centre: 3% of the box's height (or width), and never less than 12 px. */
export const centreTolerance = (dim: number): number => Math.max(0.03 * dim, 12);

let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
const g2 = () => (ctx ??= typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(8, 8).getContext('2d') : typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null);
const num = (e: Element, n: string, d = NaN) => { const v = e.getAttribute(n); return v === null || v === '' ? d : Number(v); };
const union = (a: Box | null, b: Box | null): Box | null => {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
/** A translate(dx dy) on an element (the only transform these moves write); other transforms are not read. */
const offsetOf = (e: Element): { x: number; y: number } => {
  const m = /translate\(\s*([-\d.]+)[ ,]+([-\d.]+)\s*\)/.exec(e.getAttribute('transform') ?? '');
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 };
};

/** The ink box of one SVG text element: every tspan measured with the loaded font (canvas measureText bounding box), placed by its x / y and the text-anchor. null when it cannot be measured. */
export function inkOfTextElement(t: Element): Box | null {
  const g = g2();
  if (!g) return null;
  const family = t.getAttribute('font-family');
  const size0 = num(t, 'font-size');
  if (!family || !size0) return null;
  const anchor = t.getAttribute('text-anchor') ?? 'start';
  const off = offsetOf(t);
  const parts = t.querySelectorAll('tspan').length ? [...t.querySelectorAll('tspan')] : [t];
  let box: Box | null = null;
  let penX = num(t, 'x', 0), penY = num(t, 'y', 0);
  for (const p of parts) {
    const text = p.textContent ?? '';
    const size = num(p, 'font-size', size0);
    g.font = `${p.getAttribute('font-weight') ?? t.getAttribute('font-weight') ?? '400'} ${size}px "${p.getAttribute('font-family') ?? family}"`;
    g.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left';
    const x = num(p, 'x', NaN), y = num(p, 'y', NaN);
    if (Number.isFinite(x)) penX = x;
    if (Number.isFinite(y)) penY = y;
    const m = g.measureText(text);
    if (text.trim()) {
      const l = -m.actualBoundingBoxLeft, r = m.actualBoundingBoxRight, a = m.actualBoundingBoxAscent, dsc = m.actualBoundingBoxDescent;
      if (r > l && a + dsc > 0) box = union(box, { x: penX + l + off.x, y: penY - a + off.y, w: r - l, h: a + dsc });
    }
    penX += m.width;
  }
  return box;
}

/** The words a box holds: the content text elements (a data-role that is not the page chrome) whose first line starts inside it. */
function textsIn(doc: Document, b: Box): Element[] {
  return [...doc.querySelectorAll('text')].filter((t) => {
    const role = t.getAttribute('data-role');
    if (!role || role === 'recurring') return false;
    const p = t.querySelector('tspan') ?? t;
    const o = offsetOf(t), go = t.parentElement && t.parentElement.tagName.toLowerCase() === 'g' ? offsetOf(t.parentElement) : { x: 0, y: 0 };
    const x = num(p, 'x', num(t, 'x', NaN)) + o.x + go.x, y = num(p, 'y', num(t, 'y', NaN)) + o.y + go.y;
    return x >= b.x - 1 && x <= b.x + b.w + 1 && y >= b.y - 1 && y <= b.y + b.h + 1;
  });
}
/** A text's own group: the <g> the drawing puts a text and its highlight bars in (never the whole slide). */
const ownGroup = (t: Element): Element | null => {
  const p = t.parentElement;
  return p && p.tagName.toLowerCase() === 'g' && [...p.children].every((c) => c === t || c.tagName.toLowerCase() === 'rect') ? p : null;
};
/** The ink of the words in a box: their glyphs and the highlight bars drawn with them. */
function groupInk(texts: Element[]): Box | null {
  let ink: Box | null = null;
  for (const t of texts) {
    const grp = ownGroup(t);
    const go = grp ? offsetOf(grp) : { x: 0, y: 0 };
    const ti = inkOfTextElement(t);
    ink = union(ink, ti ? { ...ti, x: ti.x + go.x, y: ti.y + go.y } : null);
    if (grp) {
      for (const r of grp.querySelectorAll('rect')) ink = union(ink, { x: num(r, 'x', 0) + go.x, y: num(r, 'y', 0) + go.y, w: num(r, 'width', 0), h: num(r, 'height', 0) });
    }
  }
  return ink;
}
const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const ser = (doc: Document) => new XMLSerializer().serializeToString(doc.documentElement);
const fmt = (n: number) => String(Math.round(n * 100) / 100);
const ATTR = 'data-centre-in';
const writeBoxes = (bs: CentreBox[]) => bs.map((b) => [b.x, b.y, b.w, b.h].map(fmt).join(' ') + ' ' + b.axes).join(';');
/** The boxes written on a drawing (data-centre-in on the svg). */
export function centreBoxesOfSvg(svg: string): CentreBox[] {
  const m = new RegExp(`<svg[^>]*\\s${ATTR}="([^"]*)"`).exec(svg);
  if (!m) return [];
  return m[1].split(';').map((s) => s.trim().split(/\s+/)).filter((p) => p.length === 5).map(([x, y, w, h, a]) => ({ x: +x, y: +y, w: +w, h: +h, axes: a === 'vertical' ? 'vertical' : 'both' }));
}

/** How far the words in each box sit from its centre (ink centre minus box centre); null for a box with no words in it. */
export function centreOffsets(svg: string, boxes: CentreBox[] = centreBoxesOfSvg(svg)): ({ box: CentreBox; ink: Box; dx: number; dy: number } | null)[] {
  if (!boxes.length) return [];
  const doc = parse(svg);
  return boxes.map((b) => {
    const ink = groupInk(textsIn(doc, b));
    return ink ? { box: b, ink, dx: ink.x + ink.w / 2 - (b.x + b.w / 2), dy: ink.y + ink.h / 2 - (b.y + b.h / 2) } : null;
  });
}

/**
 * Centre the words of each box on its centre (the ink of the group, moved as one) and write the boxes on the drawing. The text layers inside a box move by the same amount (the drawing and the
 * layers agree). Nothing is resized and no word changes. Returns the new svg and layers and what moved.
 */
export function centreTextInBoxes<L extends { kind: string; name?: string; x: number; y: number; width: number; height: number }>(svg: string, layers: L[], boxes: CentreBox[]): { svg: string; layers: L[]; moves: { dx: number; dy: number }[] } {
  if (!boxes.length) return { svg, layers, moves: [] };
  const doc = parse(svg);
  const moves: { dx: number; dy: number }[] = [];
  let out = layers;
  for (const b of boxes) {
    const texts = textsIn(doc, b);
    const ink = groupInk(texts);
    if (!ink) { moves.push({ dx: 0, dy: 0 }); continue; }
    const dx = b.axes === 'both' ? Math.round((b.x + b.w / 2 - (ink.x + ink.w / 2)) * 100) / 100 : 0;
    const dy = Math.round((b.y + b.h / 2 - (ink.y + ink.h / 2)) * 100) / 100;
    moves.push({ dx, dy });
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    // the move is written into the coordinates (each line's x / y, the highlight bars' x / y), not as a transform: the stages after this one (the accent devices: an italic run, a pen
    // ring round the accent) read those coordinates and stay with the words
    const moveXY = (e: Element) => {
      if (e.hasAttribute('x')) e.setAttribute('x', fmt(num(e, 'x', 0) + dx));
      if (e.hasAttribute('y')) e.setAttribute('y', fmt(num(e, 'y', 0) + dy));
    };
    for (const t of texts) {
      moveXY(t);
      t.querySelectorAll('tspan').forEach(moveXY);
      ownGroup(t)?.querySelectorAll('rect').forEach(moveXY);
    }
    // the layers whose box is centred inside this box move with their words
    out = out.map((l) => {
      if (l.kind !== 'text' || l.name === 'recurring') return l;
      const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
      return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h ? { ...l, x: l.x + dx, y: l.y + dy } : l;
    });
  }
  doc.documentElement.setAttribute(ATTR, writeBoxes(boxes));
  return { svg: ser(doc), layers: out, moves };
}

const where = (dx: number, dy: number, b: CentreBox) => {
  const parts: string[] = [];
  if (Math.abs(dy) > centreTolerance(b.h)) parts.push(`${Math.round(Math.abs(dy))} px ${dy < 0 ? 'above' : 'below'} its centre (${Math.round((Math.abs(dy) / b.h) * 100)}% of its height)`);
  if (b.axes === 'both' && Math.abs(dx) > centreTolerance(b.w)) parts.push(`${Math.round(Math.abs(dx))} px ${dx < 0 ? 'left' : 'right'} of its centre (${Math.round((Math.abs(dx) / b.w) * 100)}% of its width)`);
  return parts.join(' and ');
};
/**
 * Round BS: the check "centred-in-box". For every box the layout declared (data-centre-in), the ink of the words in it must sit within 3% of the box's height (and width, when centred across too),
 * and at least 12 px, of its centre. null when the drawing declares no box (the check does not apply) or no box holds words.
 */
export function centredInBoxCheck(svg: string): { pass: boolean; reason: string } | null {
  const offs = centreOffsets(svg).filter((o): o is NonNullable<typeof o> => !!o);
  if (!offs.length) return null;
  const bad = offs.filter((o) => Math.abs(o.dy) > centreTolerance(o.box.h) || (o.box.axes === 'both' && Math.abs(o.dx) > centreTolerance(o.box.w)));
  return bad.length
    ? { pass: false, reason: `The words are not centred in their box: ${bad.map((o) => `the words in the box at ${Math.round(o.box.x)}, ${Math.round(o.box.y)} sit ${where(o.dx, o.dy, o.box)}`).join('; ')}.` }
    : { pass: true, reason: `The words are centred in their box (${offs.length === 1 ? 'one box' : offs.length + ' boxes'}, within 3% and 12 px).` };
}
