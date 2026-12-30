/**
 * Pure math behind move, resize and snapping. Interactions work in screen
 * space (what the user sees); these helpers turn a screen-space change into
 * the element's own `transform`, whatever its ancestors and viewBoxes do.
 */
import { invert, multiplyAll, scaleAround, translate, type Matrix, type Point, type Rect } from '@/core/geometry';

/**
 * New own matrix of an element after applying `screenTransform` on screen.
 * `own` is the element's current transform attribute, `parentToScreen` maps
 * its parent's user space to the screen.
 */
export function applyScreenTransform(own: Matrix, parentToScreen: Matrix, screenTransform: Matrix): Matrix {
  return multiplyAll(invert(parentToScreen), screenTransform, parentToScreen, own);
}

export const moveBy = (dx: number, dy: number): Matrix => translate(dx, dy);

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** Where a handle sits on a box, in fractions of width/height. */
export const HANDLE_POS: Record<Handle, [number, number]> = {
  nw: [0, 0],
  n: [0.5, 0],
  ne: [1, 0],
  e: [1, 0.5],
  se: [1, 1],
  s: [0.5, 1],
  sw: [0, 1],
  w: [0, 0.5],
};

export interface ResizeOptions {
  /** Keep the width/height ratio (Shift). Corner handles only scale uniformly. */
  keepAspect?: boolean;
  /** Scale around the center instead of the opposite side (Alt). */
  fromCenter?: boolean;
}

/** Screen-space scale for dragging `handle` of `box` by `delta`. */
export function resizeTransform(box: Rect, handle: Handle, delta: Point, opts: ResizeOptions = {}): Matrix {
  const [hx, hy] = HANDLE_POS[handle];
  const movesX = hx !== 0.5;
  const movesY = hy !== 0.5;
  const pivot: Point = opts.fromCenter
    ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    : { x: box.x + box.width * (1 - hx), y: box.y + box.height * (1 - hy) };

  // Distance from pivot to the dragged handle, before and after.
  const handlePt = { x: box.x + box.width * hx, y: box.y + box.height * hy };
  const span = (from: number, to: number) => (Math.abs(to - from) < 1e-9 ? 1e-9 : to - from);
  let sx = movesX ? (handlePt.x + delta.x - pivot.x) / span(pivot.x, handlePt.x) : 1;
  let sy = movesY ? (handlePt.y + delta.y - pivot.y) / span(pivot.y, handlePt.y) : 1;

  // Degenerate boxes (a horizontal line has no height) can't scale on that axis.
  if (box.width < 1e-6) sx = 1;
  if (box.height < 1e-6) sy = 1;

  if (opts.keepAspect) {
    if (movesX && movesY) {
      // Same magnitude on both axes; each axis keeps its own flip.
      const m = Math.max(Math.abs(sx), Math.abs(sy));
      sx = Math.sign(sx || 1) * m;
      sy = Math.sign(sy || 1) * m;
    } else if (movesX) sy = Math.abs(sx);
    else sx = Math.abs(sy);
  }
  return scaleAround(sx, sy, pivot);
}

/**
 * Rotation in degrees for dragging from `start` to `current` around `pivot`,
 * between -180 and 180. With `snap`, rounded to multiples of 15°.
 */
export function rotationAngle(pivot: Point, start: Point, current: Point, snap = false): number {
  const a0 = Math.atan2(start.y - pivot.y, start.x - pivot.x);
  const a1 = Math.atan2(current.y - pivot.y, current.x - pivot.x);
  let deg = ((a1 - a0) * 180) / Math.PI;
  deg = ((((deg + 180) % 360) + 360) % 360) - 180;
  return snap ? Math.round(deg / 15) * 15 : deg;
}

// ---------- Snapping ----------

export interface SnapTargets {
  xs: number[];
  ys: number[];
}

export interface SnapResult {
  dx: number;
  dy: number;
  /** Screen x/y of the lines snapped to, for drawing guides. */
  guideX: number | null;
  guideY: number | null;
}

/** Correction that aligns an edge or the center of `box` with the nearest target line. */
export function snapBox(box: Rect, targets: SnapTargets, threshold: number): SnapResult {
  const best = (values: number[], lines: number[]) => {
    let found: { d: number; line: number } | null = null;
    for (const v of values) {
      for (const line of lines) {
        const d = line - v;
        if (Math.abs(d) <= threshold && (!found || Math.abs(d) < Math.abs(found.d))) found = { d, line };
      }
    }
    return found;
  };
  const x = best([box.x, box.x + box.width / 2, box.x + box.width], targets.xs);
  const y = best([box.y, box.y + box.height / 2, box.y + box.height], targets.ys);
  return { dx: x?.d ?? 0, dy: y?.d ?? 0, guideX: x?.line ?? null, guideY: y?.line ?? null };
}

/** Edges and centers of rects, as snap lines. */
export function snapLines(rects: Rect[]): SnapTargets {
  return {
    xs: rects.flatMap((r) => [r.x, r.x + r.width / 2, r.x + r.width]),
    ys: rects.flatMap((r) => [r.y, r.y + r.height / 2, r.y + r.height]),
  };
}
