import { describe, expect, it } from 'vitest';
import { fmt, nice, penPath, shapeGeometry } from './draw';

describe('shape geometry', () => {
  const a = { x: 10, y: 20 };
  it('draws a rectangle from any corner', () => {
    expect(shapeGeometry('rect', a, { x: 50, y: 80 }, false, false)).toEqual({ x: '10', y: '20', width: '40', height: '60' });
    expect(shapeGeometry('rect', a, { x: 0, y: 0 }, false, false)).toEqual({ x: '0', y: '0', width: '10', height: '20' });
  });
  it('constrains to a square and draws from the center', () => {
    expect(shapeGeometry('rect', a, { x: 50, y: 30 }, true, false)).toEqual({ x: '10', y: '20', width: '40', height: '40' });
    expect(shapeGeometry('ellipse', a, { x: 30, y: 30 }, false, true)).toEqual({ cx: '10', cy: '20', rx: '20', ry: '10' });
  });
  it('snaps lines to 45°', () => {
    const g = shapeGeometry('line', { x: 0, y: 0 }, { x: 10, y: 1 }, true, false);
    expect(g.y2).toBe('0');
    expect(Number(g.x2)).toBeCloseTo(10.05, 1);
  });
});

describe('pen path', () => {
  it('uses lines for corners and curves for smooth points', () => {
    expect(penPath([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe('M0 0L10 0');
    expect(penPath([{ x: 0, y: 0 }, { x: 10, y: 0, hin: { x: 8, y: -2 }, hout: { x: 12, y: 2 } }, { x: 20, y: 0 }])).toBe('M0 0C0 0 8 -2 10 0C12 2 20 0 20 0');
  });
  it('closes back to the first point', () => {
    expect(penPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], true)).toBe('M0 0L10 0L10 10L0 0Z');
  });
});

describe('number helpers', () => {
  it('rounds to friendly values', () => {
    expect(nice(2.3456)).toBe(2.3);
    expect(nice(0.01234)).toBeCloseTo(0.012);
    expect(fmt(1.005)).toBe('1');
    expect(fmt(-0.001)).toBe('0');
  });
});
