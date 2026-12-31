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

// ---------- One radius per corner ----------
//
// A <rect> only rounds its four corners alike. A rect with different corners
// becomes a <path> that remembers its box and radii in `data-sa-corners`
// ("x y width height nw ne se sw"), so its handles keep working. Once its
// outline is edited some other way, it is a plain path again.

export type Radii = Record<Corner, number>;
export const CORNERS_ATTR = 'data-sa-corners';

const f = (v: number) => String(Math.round(v * 1000) / 1000);

export const uniformRadii = (r: number): Radii => ({ nw: r, ne: r, se: r, sw: r });

export const sameRadii = (r: Radii) => r.nw === r.ne && r.ne === r.se && r.se === r.sw;

/** Each radius between 0 and half the shorter side (so corners never overlap). */
export function clampRadii(box: Rect, r: Radii): Radii {
  const max = maxRadius(box);
  const c = (v: number) => Math.min(max, Math.max(0, v));
  return { nw: c(r.nw), ne: c(r.ne), se: c(r.se), sw: c(r.sw) };
}

/** Outline of a rect with its own radius at each corner (circular arcs, clockwise from the top left). */
export function roundedRectPath(box: Rect, radii: Radii): string {
  const { x, y, width: w, height: h } = box;
  const { nw, ne, se, sw } = clampRadii(box, radii);
  const arc = (r: number, ex: number, ey: number) => (r > 0 ? `A${f(r)} ${f(r)} 0 0 1 ${f(ex)} ${f(ey)}` : '');
  return (
    `M${f(x + nw)} ${f(y)}H${f(x + w - ne)}${arc(ne, x + w, y + ne)}` +
    `V${f(y + h - se)}${arc(se, x + w - se, y + h)}` +
    `H${f(x + sw)}${arc(sw, x, y + h - sw)}` +
    `V${f(y + nw)}${arc(nw, x + nw, y)}Z`
  );
}

/** Box and radii of a path made by `cornerPathAttrs`, or null (any other element, or an outline edited since). */
export function readCornerPath(el: { tag: string; attrs: Readonly<Record<string, string>> }): { box: Rect; radii: Radii } | null {
  if (el.tag !== 'path') return null;
  const v = (el.attrs[CORNERS_ATTR] ?? '').trim().split(/\s+/).map(Number);
  if (v.length !== 8 || !v.every(Number.isFinite)) return null;
  const [x, y, width, height, nw, ne, se, sw] = v as [number, number, number, number, number, number, number, number];
  if (width <= 0 || height <= 0) return null;
  const box = { x, y, width, height };
  const radii = { nw, ne, se, sw };
  return (el.attrs.d ?? '').trim() === roundedRectPath(box, radii) ? { box, radii } : null;
}

/** Path attributes for a rect with one radius per corner. */
export function cornerPathAttrs(box: Rect, radii: Radii): Record<string, string> {
  const r = clampRadii(box, radii);
  return {
    d: roundedRectPath(box, r),
    [CORNERS_ATTR]: [box.x, box.y, box.width, box.height, r.nw, r.ne, r.se, r.sw].map(f).join(' '),
  };
}
