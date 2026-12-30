/**
 * Outline of a basic shape as path data, in the element's own units
 * (without its transform). Used by the pathfinder, which works on paths.
 */
import type { ElementNode } from './model';

const n = (v: string | undefined, fallback = 0) => {
  const x = parseFloat(v ?? '');
  return Number.isFinite(x) ? x : fallback;
};
const f = (v: number) => String(Math.round(v * 1000) / 1000);

/** Shapes the pathfinder can combine: those that enclose an area. */
export const FILLABLE = new Set(['rect', 'circle', 'ellipse', 'polygon', 'polyline', 'path']);

function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  if (rx <= 0 || ry <= 0) return '';
  return `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)}Z`;
}

function points(list: string | undefined, close: boolean): string {
  const v = (list ?? '').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
  if (v.length < 4) return '';
  let d = `M${f(v[0]!)} ${f(v[1]!)}`;
  for (let i = 2; i + 1 < v.length; i += 2) d += `L${f(v[i]!)} ${f(v[i + 1]!)}`;
  return close ? `${d}Z` : d;
}

/** Path data of `el`, or '' when it has no area (or isn't a shape). */
export function shapePathData(el: Pick<ElementNode, 'tag' | 'attrs'>): string {
  const a = el.attrs;
  switch (el.tag) {
    case 'path':
      return (a.d ?? '').trim();
    case 'rect': {
      const x = n(a.x), y = n(a.y), w = n(a.width), h = n(a.height);
      if (w <= 0 || h <= 0) return '';
      const rxa = parseFloat(a.rx ?? ''), rya = parseFloat(a.ry ?? '');
      let rx = rxa > 0 ? rxa : rya > 0 ? rya : 0;
      let ry = rya > 0 ? rya : rxa > 0 ? rxa : 0;
      rx = Math.min(rx, w / 2);
      ry = Math.min(ry, h / 2);
      if (!rx || !ry) return `M${f(x)} ${f(y)}H${f(x + w)}V${f(y + h)}H${f(x)}Z`;
      const arc = (ex: number, ey: number) => `A${f(rx)} ${f(ry)} 0 0 1 ${f(ex)} ${f(ey)}`;
      return (
        `M${f(x + rx)} ${f(y)}H${f(x + w - rx)}${arc(x + w, y + ry)}V${f(y + h - ry)}${arc(x + w - rx, y + h)}` +
        `H${f(x + rx)}${arc(x, y + h - ry)}V${f(y + ry)}${arc(x + rx, y)}Z`
      );
    }
    case 'circle':
      return ellipse(n(a.cx), n(a.cy), n(a.r), n(a.r));
    case 'ellipse':
      return ellipse(n(a.cx), n(a.cy), n(a.rx), n(a.ry));
    case 'polygon':
      return points(a.points, true);
    case 'polyline':
      return points(a.points, true);
    default:
      return '';
  }
}

/** Attributes that only describe geometry: the rest (style) carries over to the result. */
export const GEOMETRY_ATTRS = new Set([
  'id', 'd', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'points', 'x1', 'y1', 'x2', 'y2', 'transform', 'pathLength',
]);
