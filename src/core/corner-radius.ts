/**
 * Rounded corners of a <rect> (rx/ry), edited from handles inside each
 * corner. Everything here is in the rect's own user units.
 */
import type { Point, Rect } from './geometry';

export type Corner = 'nw' | 'ne' | 'se' | 'sw';
export const CORNERS: readonly Corner[] = ['nw', 'ne', 'se', 'sw'];

/** The corner point and the direction pointing into the rect from it. */
function cornerOf(box: Rect, c: Corner): { at: Point; dir: Point } {
  const right = c === 'ne' || c === 'se';
  const bottom = c === 'se' || c === 'sw';
  return {
    at: { x: right ? box.x + box.width : box.x, y: bottom ? box.y + box.height : box.y },
    dir: { x: right ? -1 : 1, y: bottom ? -1 : 1 },
  };
}

/** Largest radius the rect can show (SVG clamps rx to half the width, ry to half the height). */
export const maxRadius = (box: Rect) => Math.max(0, Math.min(box.width, box.height) / 2);

const num = (v: string | undefined) => {
  const n = parseFloat(v ?? '');
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Effective radius from rx/ry (one alone sets both), clamped like SVG does. */
export function readRadius(attrs: Record<string, string>, box: Rect): { rx: number; ry: number } {
  const rx = num(attrs.rx);
  const ry = num(attrs.ry);
  const x = rx ?? ry ?? 0;
  const y = ry ?? rx ?? 0;
  return { rx: Math.min(x, box.width / 2), ry: Math.min(y, box.height / 2) };
}

/** Radius for a pointer at `p` while dragging a corner's handle along its diagonal. */
export function radiusFromPoint(box: Rect, c: Corner, p: Point): number {
  const { at, dir } = cornerOf(box, c);
  const along = ((p.x - at.x) * dir.x + (p.y - at.y) * dir.y) / 2;
  return Math.min(maxRadius(box), Math.max(0, along));
}

/**
 * Where a corner's handle sits: on the diagonal, `r` in from the corner,
 * but never closer than `minOffset` (so it can be grabbed when r is 0).
 */
export function radiusHandle(box: Rect, c: Corner, r: number, minOffset: number): Point {
  const { at, dir } = cornerOf(box, c);
  const off = Math.min(maxRadius(box), Math.max(r, minOffset));
  return { x: at.x + dir.x * off, y: at.y + dir.y * off };
}

/** Attributes for a uniform radius (ry follows rx when absent). */
export function radiusAttrs(r: number, format: (v: number) => string): Record<string, string | null> {
  return r > 0 ? { rx: format(r), ry: null } : { rx: null, ry: null };
}
