/**
 * Resizing the artboard: the root <svg>'s viewBox. Content keeps its place
 * in user units; only the visible area changes. A width/height given in
 * pixels (or no unit) scales along, so the drawing keeps its printed size.
 */
import { effect, signal } from '@preact/signals';
import { SetAttrsCommand } from '@/core/commands';
import { unionRects, type Point, type Rect } from '@/core/geometry';
import { doc, docVersion, history } from '@/state/editor';
import { selection } from '@/state/selection';
import { artboardBox } from '@/state/view';
import { HANDLE_POS, type Handle } from './transform-ops';
import { fmt } from './draw';
import { getRenderer, parentSpaceBox } from './stage';

/** True while the artboard shows its own resize handles. */
export const artboardEditing = signal(false);

// Selecting something, or closing the document, ends the mode.
effect(() => {
  docVersion.value;
  if (selection.value.length || doc.isEmpty) artboardEditing.value = false;
});

const LENGTH = /^\s*([\d.]+(?:e[-+]?\d+)?)\s*(px)?\s*$/i;

/** Root attributes for a new artboard rectangle. */
export function artboardAttrs(next: Rect, current: Rect, attrs: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = { viewBox: [next.x, next.y, next.width, next.height].map(fmt).join(' ') };
  for (const [key, from, to] of [['width', current.width, next.width], ['height', current.height, next.height]] as const) {
    const m = attrs[key]?.match(LENGTH);
    if (m && from > 0) out[key] = fmt((Number(m[1]) * to) / from) + (m[2] ?? '');
  }
  return out;
}

export function setArtboard(next: Rect, label = 'Resize artboard'): void {
  const root = doc.root;
  if (!root || next.width <= 0 || next.height <= 0) return;
  history.execute(SetAttrsCommand.one(doc, root.id, artboardAttrs(next, artboardBox(), root.attrs), label));
}

/**
 * Artboard after dragging `handle` by `delta` (user units). Whole units,
 * at least 1×1. Shift keeps the ratio, Alt resizes around the center.
 */
export function resizedArtboard(start: Rect, handle: Handle, delta: Point, keepAspect = false, fromCenter = false): Rect {
  const [hx, hy] = HANDLE_POS[handle];
  const dx = hx === 0.5 ? 0 : hx === 0 ? -delta.x : delta.x;
  const dy = hy === 0.5 ? 0 : hy === 0 ? -delta.y : delta.y;
  const k = fromCenter ? 2 : 1;
  let w = Math.max(1, Math.round(start.width + dx * k));
  let h = Math.max(1, Math.round(start.height + dy * k));
  if (keepAspect) {
    const ratio = start.width / start.height;
    if (hx === 0.5) w = Math.max(1, Math.round(h * ratio));
    else if (hy === 0.5) h = Math.max(1, Math.round(w / ratio));
    else if (Math.abs(w / start.width) > Math.abs(h / start.height)) h = Math.max(1, Math.round(w / ratio));
    else w = Math.max(1, Math.round(h * ratio));
  }
  const x = fromCenter ? start.x + (start.width - w) / 2 : hx === 0 ? start.x + start.width - w : hx === 1 ? start.x : start.x + (start.width - w) / 2;
  const y = fromCenter ? start.y + (start.height - h) / 2 : hy === 0 ? start.y + start.height - h : hy === 1 ? start.y : start.y + (start.height - h) / 2;
  return { x: Math.round(x), y: Math.round(y), width: w, height: h };
}

/** Shrink or grow the artboard to the drawing's bounds. */
export function fitArtboardToContent(): boolean {
  const root = doc.root;
  if (!root) return false;
  const boxes = root.children.flatMap((id) => {
    const node = doc.get(id);
    if (node.kind !== 'element' || node.tag === 'defs' || node.tag === 'metadata') return [];
    const b = parentSpaceBox(id);
    if (!b || (b.width <= 0 && b.height <= 0)) return [];
    // getBBox leaves strokes out: add half of the widest stroke inside.
    const pad = strokePad(id);
    return [{ x: b.x - pad, y: b.y - pad, width: b.width + pad * 2, height: b.height + pad * 2 }];
  });
  if (!boxes.length) return false;
  const u = unionRects(boxes)!;
  const x = Math.floor(u.x);
  const y = Math.floor(u.y);
  setArtboard({ x, y, width: Math.max(1, Math.ceil(u.x + u.width) - x), height: Math.max(1, Math.ceil(u.y + u.height) - y) }, 'Fit artboard to content');
  return true;
}

function strokePad(id: string): number {
  const el = getRenderer()?.domOf(id);
  if (!(el instanceof Element)) return 0;
  let max = 0;
  for (const node of [el, ...el.querySelectorAll('*')]) {
    const style = getComputedStyle(node);
    if (style.stroke && style.stroke !== 'none') max = Math.max(max, parseFloat(style.strokeWidth) || 0);
  }
  return max / 2;
}
