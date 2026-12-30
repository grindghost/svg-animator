/**
 * The friendly numbers behind an element's `transform`: where it is, how big,
 * how much it is scaled and turned. Edits rebuild the matrix from these
 * parts, keeping an anchor point still (the top-left corner, or the center
 * for rotation), so typing one value never shifts the others.
 */
import { apply, matrix, type Matrix, type Rect } from './geometry';

export interface TransformParts {
  /** Degrees, -180…180. */
  rotation: number;
  scaleX: number;
  /** Negative when the element is mirrored. */
  scaleY: number;
  /** Shear left after removing rotation and scale (rarely non-zero). */
  shear: number;
}

export interface TransformProps {
  /** Top-left corner of the element's box, in its parent's units. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Percent. */
  scaleX: number;
  scaleY: number;
  rotation: number;
}

export type TransformKey = keyof TransformProps;

const normalize = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

export function decompose(m: Matrix): TransformParts {
  const sx = Math.hypot(m.a, m.b);
  if (sx < 1e-12) return { rotation: 0, scaleX: 0, scaleY: m.d, shear: 0 };
  const r = Math.atan2(m.b, m.a);
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return { rotation: normalize((r * 180) / Math.PI), scaleX: sx, scaleY: -sin * m.c + cos * m.d, shear: cos * m.c + sin * m.d };
}

/** Linear part from parts (translation 0). */
export function compose(p: TransformParts): Matrix {
  const r = (p.rotation * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return matrix(cos * p.scaleX, sin * p.scaleX, cos * p.shear - sin * p.scaleY, sin * p.shear + cos * p.scaleY, 0, 0);
}

export function readProps(own: Matrix, box: Rect): TransformProps {
  const parts = decompose(own);
  const origin = apply(own, { x: box.x, y: box.y });
  return {
    x: origin.x,
    y: origin.y,
    width: box.width * parts.scaleX,
    height: box.height * Math.abs(parts.scaleY),
    scaleX: parts.scaleX * 100,
    scaleY: parts.scaleY * 100,
    rotation: parts.rotation,
  };
}

/** The element's own matrix after setting one property. Null when the value can't apply (a size on a flat box). */
export function writeProp(own: Matrix, box: Rect, key: TransformKey, value: number): Matrix | null {
  if (!Number.isFinite(value)) return null;
  const current = readProps(own, box);
  if (key === 'x' || key === 'y') {
    const d = value - current[key];
    return { ...own, e: own.e + (key === 'x' ? d : 0), f: own.f + (key === 'y' ? d : 0) };
  }
  const parts = decompose(own);
  let anchor = { x: box.x, y: box.y };
  switch (key) {
    case 'rotation':
      parts.rotation = value;
      anchor = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      break;
    case 'width':
      if (box.width < 1e-9 || value <= 0) return null;
      parts.scaleX = value / box.width;
      break;
    case 'height':
      if (box.height < 1e-9 || value <= 0) return null;
      parts.scaleY = Math.sign(parts.scaleY || 1) * (value / box.height);
      break;
    case 'scaleX':
    case 'scaleY':
      if (Math.abs(value) < 1e-6) return null;
      parts[key] = value / 100;
      break;
  }
  const linear = compose(parts);
  // Keep the anchor where it is now.
  const was = apply(own, anchor);
  const now = apply(linear, anchor);
  return { ...linear, e: was.x - now.x, f: was.y - now.y };
}
