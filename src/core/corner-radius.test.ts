import { describe, expect, it } from 'vitest';
import { maxRadius, radiusAttrs, radiusFromPoint, radiusHandle, readRadius } from './corner-radius';

const box = { x: 10, y: 20, width: 100, height: 60 };

describe('corner radius', () => {
  it('reads rx and ry like SVG does', () => {
    expect(readRadius({}, box)).toEqual({ rx: 0, ry: 0 });
    expect(readRadius({ rx: '8' }, box)).toEqual({ rx: 8, ry: 8 });
    expect(readRadius({ ry: '5' }, box)).toEqual({ rx: 5, ry: 5 });
    expect(readRadius({ rx: '80', ry: 'auto' }, box)).toEqual({ rx: 50, ry: 30 });
  });

  it('follows the pointer along each corner diagonal, clamped', () => {
    expect(radiusFromPoint(box, 'nw', { x: 22, y: 32 })).toBe(12);
    expect(radiusFromPoint(box, 'se', { x: 100, y: 70 })).toBe(10);
    expect(radiusFromPoint(box, 'ne', { x: 0, y: 200 })).toBe(maxRadius(box));
    expect(radiusFromPoint(box, 'sw', { x: 0, y: 100 })).toBe(0);
  });

  it('keeps handles grabbable inside the corner', () => {
    expect(radiusHandle(box, 'nw', 0, 6)).toEqual({ x: 16, y: 26 });
    expect(radiusHandle(box, 'se', 12, 6)).toEqual({ x: 98, y: 68 });
    expect(radiusHandle(box, 'ne', 100, 6)).toEqual({ x: 80, y: 50 });
  });

  it('writes one radius or none', () => {
    expect(radiusAttrs(4.5, String)).toEqual({ rx: '4.5', ry: null });
    expect(radiusAttrs(0, String)).toEqual({ rx: null, ry: null });
  });
});
