import { describe, expect, it } from 'vitest';
import {
  apply,
  formatTransform,
  invert,
  multiply,
  parseTransform,
  rotate,
  scale,
  translate,
  unionRects,
  type Matrix,
} from './geometry';
import { applyScreenTransform, resizeTransform, snapBox, snapLines } from '@/canvas/transform-ops';

const close = (m: Matrix, n: Matrix) => {
  for (const k of ['a', 'b', 'c', 'd', 'e', 'f'] as const) expect(m[k]).toBeCloseTo(n[k], 6);
};

describe('transform attribute', () => {
  it('parses lists in SVG order', () => {
    close(parseTransform('translate(10, 20) scale(2)'), multiply(translate(10, 20), scale(2)));
    close(parseTransform('rotate(90 10 10)'), rotate(90, 10, 10));
    close(parseTransform('matrix(1 0 0 1 5 6)'), translate(5, 6));
    close(parseTransform('translate(5)'), translate(5, 0));
    close(parseTransform('scale(2,-1e1)'), scale(2, -10));
    close(parseTransform('nonsense'), translate(0, 0));
  });

  it('formats readably', () => {
    expect(formatTransform(translate(0, 0))).toBe('');
    expect(formatTransform(translate(10.123456, -0.00001))).toBe('translate(10.1235 0)');
    expect(formatTransform(scale(2))).toBe('matrix(2 0 0 2 0 0)');
  });

  it('inverts', () => {
    const m = parseTransform('translate(3 4) rotate(30) scale(2 3)');
    close(multiply(m, invert(m)), translate(0, 0));
  });
});

describe('applyScreenTransform', () => {
  it('moves an element by a screen delta whatever its parent does', () => {
    // Parent space is scaled ×2 and rotated 90° on screen.
    const parentToScreen = multiply(translate(100, 50), multiply(rotate(90), scale(2)));
    const own = translate(5, 5);
    const next = applyScreenTransform(own, parentToScreen, translate(20, 0));
    // A point of the element must end up exactly 20px to the right on screen.
    const before = apply(multiply(parentToScreen, own), { x: 1, y: 1 });
    const after = apply(multiply(parentToScreen, next), { x: 1, y: 1 });
    expect(after.x - before.x).toBeCloseTo(20);
    expect(after.y - before.y).toBeCloseTo(0);
  });
});

describe('resizeTransform', () => {
  const box = { x: 0, y: 0, width: 100, height: 50 };

  it('scales from the opposite corner', () => {
    const m = resizeTransform(box, 'se', { x: 100, y: 50 });
    expect(apply(m, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(apply(m, { x: 100, y: 50 })).toEqual({ x: 200, y: 100 });
  });

  it('scales one axis from an edge', () => {
    const m = resizeTransform(box, 'w', { x: -50, y: 999 });
    expect(apply(m, { x: 100, y: 50 })).toEqual({ x: 100, y: 50 });
    expect(apply(m, { x: 0, y: 0 })).toEqual({ x: -50, y: 0 });
  });

  it('keeps the aspect ratio with shift', () => {
    const m = resizeTransform(box, 'se', { x: 100, y: 0 }, { keepAspect: true });
    expect(apply(m, { x: 100, y: 50 })).toEqual({ x: 200, y: 100 });
  });

  it('scales around the center with alt', () => {
    const m = resizeTransform(box, 'e', { x: 50, y: 0 }, { fromCenter: true });
    expect(apply(m, { x: 50, y: 25 })).toEqual({ x: 50, y: 25 });
    expect(apply(m, { x: 100, y: 0 }).x).toBeCloseTo(150);
  });

  it('does not blow up on a zero-height box', () => {
    const m = resizeTransform({ x: 0, y: 10, width: 100, height: 0 }, 'se', { x: 100, y: 30 });
    expect(m.d).toBe(1);
  });
});

describe('snapping', () => {
  const targets = snapLines([{ x: 100, y: 100, width: 50, height: 50 }]);

  it('snaps the nearest edge or center within the threshold', () => {
    const r = snapBox({ x: 97, y: 0, width: 20, height: 20 }, targets, 5);
    expect(r).toMatchObject({ dx: 3, guideX: 100, dy: 0, guideY: null });
    const c = snapBox({ x: 113, y: 116, width: 20, height: 20 }, targets, 5); // center 123 → 125
    expect(c).toMatchObject({ dx: 2, guideX: 125, dy: -1, guideY: 125 });
  });

  it('ignores lines out of reach', () => {
    expect(snapBox({ x: 0, y: 0, width: 10, height: 10 }, targets, 5)).toMatchObject({ dx: 0, dy: 0 });
  });

  it('unions rectangles', () => {
    expect(unionRects([{ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: -5, width: 10, height: 5 }])).toEqual({ x: 0, y: -5, width: 15, height: 15 });
  });
});
