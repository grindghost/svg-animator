/**
 * Drawing tools: rectangle, ellipse, line, pen and text placement.
 * Shapes are drawn in the user space of the group the user is in (scope),
 * with sizes and stroke widths that look the same at any zoom.
 */
import { signal } from '@preact/signals';
import { InsertCommand, SetAttrsCommand } from '@/core/commands';
import { apply, invert, type Matrix, type Point } from '@/core/geometry';
import type { ElementNode, NodeId, Subtree, TextNode } from '@/core/model';
import { activeTool, doc, history, type ToolId } from '@/state/editor';
import { scopeId, select } from '@/state/selection';
import { elementToCanvas } from './stage';

export type DrawTool = 'rect' | 'ellipse' | 'line';

/** Two significant digits: 2.3456 → 2.3, 0.01234 → 0.012. */
export function nice(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 1;
  const digits = 1 - Math.floor(Math.log10(v));
  return Number((Math.round(v * 10 ** digits) / 10 ** digits).toFixed(Math.max(0, digits)));
}

/** Up to 2 decimals, no trailing zeros. */
export const fmt = (v: number) => {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
};

/** Where new elements go, and how canvas pixels map to its units. */
export interface DrawSpace {
  container: NodeId;
  toCanvas: Matrix;
  toUser: Matrix;
  /** User units per screen pixel. */
  unit: number;
}

export function drawSpace(): DrawSpace | null {
  const container = scopeId();
  if (!container) return null;
  const toCanvas = elementToCanvas(container);
  if (!toCanvas) return null;
  const scale = Math.sqrt(Math.abs(toCanvas.a * toCanvas.d - toCanvas.b * toCanvas.c)) || 1;
  return { container, toCanvas, toUser: invert(toCanvas), unit: 1 / scale };
}

export function defaultStyle(tool: ToolId, unit: number): Record<string, string> {
  switch (tool) {
    case 'rect':
    case 'ellipse':
      return { fill: '#d9d9d9' };
    case 'text':
      return { fill: '#1b1f27', 'font-size': String(nice(24 * unit)), 'font-family': 'system-ui, -apple-system, Segoe UI, sans-serif' };
    default:
      return { fill: 'none', stroke: '#1b1f27', 'stroke-width': String(nice(2 * unit)), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  }
}

function insertElement(tag: string, attrs: Record<string, string>, container: NodeId, label: string, text?: string): ElementNode {
  const el: ElementNode = { kind: 'element', id: doc.newId(), tag, attrs, children: [], parent: null };
  const nodes: Subtree['nodes'] = [el];
  if (text !== undefined) {
    const t: TextNode = { kind: 'text', id: doc.newId(), text, parent: el.id };
    el.children.push(t.id);
    nodes.push(t);
  }
  history.execute(new InsertCommand(doc, { rootId: el.id, nodes, animations: {}, destinations: [] }, container, Infinity, label));
  return el;
}

// ---------- Rectangle, ellipse, line ----------

/** Geometry attributes from two corners (user units) and the modifier keys. */
export function shapeGeometry(tool: DrawTool, a: Point, b: Point, square: boolean, fromCenter: boolean): Record<string, string> {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (tool === 'line') {
    if (square) {
      // Snap to multiples of 45°.
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      dx = Math.cos(angle) * len;
      dy = Math.sin(angle) * len;
    }
    const start = fromCenter ? { x: a.x - dx, y: a.y - dy } : a;
    return { x1: fmt(start.x), y1: fmt(start.y), x2: fmt(a.x + dx), y2: fmt(a.y + dy) };
  }
  if (square) {
    const s = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * s;
    dy = Math.sign(dy || 1) * s;
  }
  const x0 = fromCenter ? a.x - dx : a.x;
  const y0 = fromCenter ? a.y - dy : a.y;
  const x = Math.min(x0, a.x + dx);
  const y = Math.min(y0, a.y + dy);
  const w = Math.abs(a.x + dx - x0);
  const h = Math.abs(a.y + dy - y0);
  if (tool === 'rect') return { x: fmt(x), y: fmt(y), width: fmt(w), height: fmt(h) };
  return { cx: fmt(x + w / 2), cy: fmt(y + h / 2), rx: fmt(w / 2), ry: fmt(h / 2) };
}

const SHAPE_LABEL: Record<DrawTool, string> = { rect: 'Draw rectangle', ellipse: 'Draw ellipse', line: 'Draw line' };
const SHAPE_TAG: Record<DrawTool, string> = { rect: 'rect', ellipse: 'ellipse', line: 'line' };

export interface ShapeDraw {
  begin(start: Point): void;
  move(current: Point, square: boolean, fromCenter: boolean): void;
  /** Click without dragging: a default-sized shape at the point. */
  click(at: Point): void;
  end(): void;
  abort(): void;
}

/** One drawing gesture. Points are canvas pixels. */
export function shapeDraw(tool: DrawTool): ShapeDraw | null {
  const space = drawSpace();
  if (!space) return null;
  let id: NodeId | null = null;
  let start: Point = { x: 0, y: 0 };
  const label = SHAPE_LABEL[tool];
  const finish = () => {
    if (id) select([id]);
    activeTool.value = 'select';
  };
  return {
    begin(p) {
      start = apply(space.toUser, p);
      history.begin(label);
      id = insertElement(SHAPE_TAG[tool], { ...shapeGeometry(tool, start, start, false, false), ...defaultStyle(tool, space.unit) }, space.container, label).id;
    },
    move(p, square, fromCenter) {
      if (!id) return;
      history.execute(SetAttrsCommand.one(doc, id, shapeGeometry(tool, start, apply(space.toUser, p), square, fromCenter), label));
    },
    click(p) {
      const at = apply(space.toUser, p);
      const size = 100 * space.unit;
      const geometry = tool === 'line'
        ? shapeGeometry(tool, at, { x: at.x + size, y: at.y }, false, false)
        : shapeGeometry(tool, at, { x: at.x + size, y: at.y + size }, false, true);
      id = history.transact(label, () => insertElement(SHAPE_TAG[tool], { ...geometry, ...defaultStyle(tool, space.unit) }, space.container, label).id);
      finish();
    },
    end() {
      if (history.inTransaction) history.commit();
      finish();
    },
    abort() {
      if (history.inTransaction) history.rollback();
      id = null;
    },
  };
}

// ---------- Pen ----------

interface Anchor {
  x: number;
  y: number;
  /** Incoming and outgoing control points (absolute), if the point is smooth. */
  hin?: Point;
  hout?: Point;
}

interface PenSession {
  id: NodeId;
  space: DrawSpace;
  anchors: Anchor[];
  /** Pointer position (canvas px) for the rubber band. */
  cursor: Point | null;
}

let pen: PenSession | null = null;

/** What the overlay draws while the pen is active, in canvas pixels. */
export const penOverlay = signal<{ anchors: Point[]; handles: [Point, Point][]; rubber: string | null; closeHint: boolean } | null>(null);

export const penActive = () => pen !== null;

/** Path data for anchors (user units). */
export function penPath(anchors: readonly Anchor[], closed = false): string {
  if (!anchors.length) return '';
  const p = (pt: Point) => `${fmt(pt.x)} ${fmt(pt.y)}`;
  let d = `M${p(anchors[0]!)}`;
  const segment = (a: Anchor, b: Anchor) => (a.hout || b.hin ? `C${p(a.hout ?? a)} ${p(b.hin ?? b)} ${p(b)}` : `L${p(b)}`);
  for (let i = 1; i < anchors.length; i++) d += segment(anchors[i - 1]!, anchors[i]!);
  if (closed && anchors.length > 2) d += `${segment(anchors[anchors.length - 1]!, anchors[0]!)}Z`;
  return d;
}

function refreshPen(closeHint = false): void {
  if (!pen) {
    penOverlay.value = null;
    return;
  }
  const { space, anchors, cursor } = pen;
  const c = (pt: Point) => apply(space.toCanvas, pt);
  const last = anchors[anchors.length - 1];
  const handles: [Point, Point][] = [];
  if (last?.hin) handles.push([c(last), c(last.hin)]);
  if (last?.hout) handles.push([c(last), c(last.hout)]);
  let rubber: string | null = null;
  if (last && cursor) {
    const a = c(last);
    const h = last.hout ? c(last.hout) : null;
    rubber = h ? `M${a.x} ${a.y}Q${h.x} ${h.y} ${cursor.x} ${cursor.y}` : `M${a.x} ${a.y}L${cursor.x} ${cursor.y}`;
  }
  penOverlay.value = { anchors: anchors.map(c), handles, rubber, closeHint };
}

const CLOSE_PX = 8;

function nearFirst(p: Point): boolean {
  if (!pen || pen.anchors.length < 3) return false;
  const first = apply(pen.space.toCanvas, pen.anchors[0]!);
  return Math.hypot(first.x - p.x, first.y - p.y) <= CLOSE_PX;
}

function writePath(closed = false): void {
  if (!pen) return;
  history.execute(SetAttrsCommand.one(doc, pen.id, { d: penPath(pen.anchors, closed) }, 'Draw path'));
}

/**
 * Pen press at canvas point `p`. Returns a drag handler that turns the new
 * point into a smooth one while the button is held.
 */
export function penDown(p: Point): ((current: Point) => void) | null {
  if (pen && nearFirst(p)) {
    finishPen(true);
    return null;
  }
  if (!pen) {
    const space = drawSpace();
    if (!space) return null;
    history.begin('Draw path');
    const at = apply(space.toUser, p);
    const el = insertElement('path', { d: penPath([at]), ...defaultStyle('pen', space.unit) }, space.container, 'Draw path');
    pen = { id: el.id, space, anchors: [at], cursor: null };
  } else {
    pen.anchors.push(apply(pen.space.toUser, p));
    writePath();
  }
  refreshPen();
  const session = pen;
  const anchor = session.anchors[session.anchors.length - 1]!;
  return (current) => {
    if (pen !== session) return;
    const c = apply(session.space.toUser, current);
    anchor.hout = c;
    anchor.hin = { x: 2 * anchor.x - c.x, y: 2 * anchor.y - c.y };
    writePath();
    refreshPen();
  };
}

export function penHover(p: Point | null): void {
  if (!pen) return;
  pen.cursor = p;
  refreshPen(!!p && nearFirst(p));
}

/** Remove the last point; cancels the path when none is left. */
export function penBackspace(): void {
  if (!pen) return;
  pen.anchors.pop();
  if (!pen.anchors.length) return cancelPen();
  writePath();
  refreshPen();
}

export function cancelPen(): void {
  if (!pen) return;
  pen = null;
  if (history.inTransaction) history.rollback();
  refreshPen();
}

/** Keep the path if it has at least two points, then go back to the select tool. */
export function finishPen(closed = false, toSelect = true): void {
  if (!pen) return;
  const session = pen;
  // A double-click adds the same point twice: drop near-duplicates at the end.
  const a = session.anchors;
  while (a.length > 1) {
    const last = apply(session.space.toCanvas, a[a.length - 1]!);
    const prev = apply(session.space.toCanvas, a[a.length - 2]!);
    if (Math.hypot(last.x - prev.x, last.y - prev.y) > 2 || a[a.length - 1]!.hout) break;
    a.pop();
  }
  if (a.length < 2) return cancelPen();
  writePath(closed);
  if (closed) history.execute(SetAttrsCommand.one(doc, session.id, { fill: '#d9d9d9' }, 'Draw path'));
  pen = null;
  if (history.inTransaction) history.commit();
  refreshPen();
  select([session.id]);
  if (toSelect) activeTool.value = 'select';
}

// ---------- Text ----------

/** The text being typed on the canvas. */
export const textEditing = signal<{ id: NodeId; textNode: NodeId; isNew: boolean } | null>(null);

/** Text tool click: a new empty text at the point, ready to type. */
export function placeText(p: Point): void {
  const space = drawSpace();
  if (!space) return;
  const at = apply(space.toUser, p);
  const style = defaultStyle('text', space.unit);
  // The click marks the middle of the first line, like a text cursor.
  const baseline = at.y + Number(style['font-size']) * 0.35;
  history.begin('Add text');
  const el = insertElement('text', { x: fmt(at.x), y: fmt(baseline), ...style }, space.container, 'Add text', '');
  select([el.id]);
  textEditing.value = { id: el.id, textNode: el.children[0]!, isNew: true };
  activeTool.value = 'select';
}

/** Start editing an existing text element, if it has a single run of text. */
export function editText(id: NodeId): boolean {
  const el = doc.element(id);
  if (el.tag !== 'text') return false;
  const texts = el.children.filter((c) => doc.get(c).kind === 'text');
  const elements = el.children.filter((c) => doc.get(c).kind === 'element');
  if (texts.length !== 1 || elements.length) return false;
  history.begin('Edit text');
  textEditing.value = { id, textNode: texts[0]!, isNew: false };
  return true;
}
