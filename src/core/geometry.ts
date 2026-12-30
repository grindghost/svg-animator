/**
 * 2D affine math, SVG `transform` parsing/formatting and rectangles.
 * Pure: no DOM, so it runs in tests and workers.
 *
 * A matrix [a b c d e f] maps (x, y) to (a·x + c·y + e, b·x + d·y + f),
 * same convention as SVG and DOMMatrix.
 */

export interface Matrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const IDENTITY: Matrix = Object.freeze({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

export const matrix = (a: number, b: number, c: number, d: number, e: number, f: number): Matrix => ({ a, b, c, d, e, f });

/** `m · n`: apply n first, then m. */
export function multiply(m: Matrix, n: Matrix): Matrix {
  return {
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f,
  };
}

export function multiplyAll(...ms: Matrix[]): Matrix {
  return ms.reduce((acc, m) => multiply(acc, m), IDENTITY);
}

export function invert(m: Matrix): Matrix {
  const det = m.a * m.d - m.b * m.c;
  if (!det) throw new Error('Matrix is not invertible');
  return {
    a: m.d / det,
    b: -m.b / det,
    c: -m.c / det,
    d: m.a / det,
    e: (m.c * m.f - m.d * m.e) / det,
    f: (m.b * m.e - m.a * m.f) / det,
  };
}

export const translate = (x: number, y: number): Matrix => matrix(1, 0, 0, 1, x, y);
export const scale = (sx: number, sy = sx): Matrix => matrix(sx, 0, 0, sy, 0, 0);
export function rotate(deg: number, cx = 0, cy = 0): Matrix {
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return multiplyAll(translate(cx, cy), matrix(cos, sin, -sin, cos, 0, 0), translate(-cx, -cy));
}
/** Scale by (sx, sy) keeping `pivot` fixed. */
export const scaleAround = (sx: number, sy: number, pivot: Point): Matrix =>
  multiplyAll(translate(pivot.x, pivot.y), scale(sx, sy), translate(-pivot.x, -pivot.y));

export function apply(m: Matrix, p: Point): Point {
  return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
}

/** Apply only the linear part (for vectors/deltas). */
export function applyVector(m: Matrix, v: Point): Point {
  return { x: m.a * v.x + m.c * v.y, y: m.b * v.x + m.d * v.y };
}

/** Express a transform given in outer space in the inner space of `toOuter`: `T⁻¹ · m · T`. */
export function conjugate(m: Matrix, toOuter: Matrix): Matrix {
  return multiplyAll(invert(toOuter), m, toOuter);
}

const EPS = 1e-9;
export const isIdentity = (m: Matrix) =>
  Math.abs(m.a - 1) < EPS && Math.abs(m.b) < EPS && Math.abs(m.c) < EPS && Math.abs(m.d - 1) < EPS && Math.abs(m.e) < EPS && Math.abs(m.f) < EPS;

// ---------- SVG transform attribute ----------

/** Parse an SVG `transform` attribute. Invalid input yields identity. */
export function parseTransform(value: string | undefined | null): Matrix {
  if (!value) return IDENTITY;
  let result = IDENTITY;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  for (const m of value.matchAll(re)) {
    const nums = (m[2]!.match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    const [p0 = 0, p1, p2, p3 = 0, p4 = 0, p5 = 0] = nums;
    let t: Matrix;
    switch (m[1]) {
      case 'matrix':
        t = matrix(p0, p1 ?? 0, p2 ?? 0, p3, p4, p5);
        break;
      case 'translate':
        t = translate(p0, p1 ?? 0);
        break;
      case 'scale':
        t = scale(p0, p1 ?? p0);
        break;
      case 'rotate':
        t = rotate(p0, p1 ?? 0, p2 ?? 0);
        break;
      case 'skewX':
        t = matrix(1, 0, Math.tan((p0 * Math.PI) / 180), 1, 0, 0);
        break;
      default:
        t = matrix(1, Math.tan((p0 * Math.PI) / 180), 0, 1, 0, 0);
    }
    result = multiply(result, t);
  }
  return result;
}

/** Compact number for attributes: at most 4 decimals, no trailing zeros, no `-0`. */
export function num(n: number): string {
  const r = Math.round(n * 10000) / 10000;
  return Object.is(r, -0) ? '0' : String(r);
}

/** Readable transform: empty for identity, `translate()` when possible, else `matrix()`. */
export function formatTransform(m: Matrix): string {
  if (isIdentity(m)) return '';
  const linearIdentity = Math.abs(m.a - 1) < EPS && Math.abs(m.b) < EPS && Math.abs(m.c) < EPS && Math.abs(m.d - 1) < EPS;
  if (linearIdentity) return `translate(${num(m.e)} ${num(m.f)})`;
  return `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map(num).join(' ')})`;
}

// ---------- Rectangles ----------

export function rectFromPoints(points: Point[]): Rect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function rectCorners(r: Rect): [Point, Point, Point, Point] {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.height },
    { x: r.x, y: r.y + r.height },
  ];
}

export function unionRects(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  return rectFromPoints(rects.flatMap(rectCorners));
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

export function rectContains(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}
