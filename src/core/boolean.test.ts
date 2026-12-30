// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { combine, compact, type Operand } from './boolean';
import { IDENTITY, translate } from './geometry';
import { shapePathData } from './shape-path';

const square = (x: number, y: number, s = 10): Operand => [{ d: `M${x} ${y}h${s}v${s}h${-s}z`, matrix: IDENTITY }];

/** Signed area sum of straight path data (shoelace per subpath): holes cancel only if drawn the other way. */
function area(d: string): number {
  let total = 0;
  for (const sub of d.split(/(?=M)/)) {
    const pts: [number, number][] = [];
    let cur: [number, number] = [0, 0];
    for (const [, cmd, args] of sub.matchAll(/([MLHVZmlhvz])([^MLHVZmlhvz]*)/g)) {
      const v = (args!.match(/-?\d*\.?\d+/g) ?? []).map(Number);
      if (cmd === 'M' || cmd === 'L') cur = [v[0]!, v[1]!];
      else if (cmd === 'l') cur = [cur[0] + v[0]!, cur[1] + v[1]!];
      else if (cmd === 'H') cur = [v[0]!, cur[1]];
      else if (cmd === 'h') cur = [cur[0] + v[0]!, cur[1]];
      else if (cmd === 'V') cur = [cur[0], v[0]!];
      else if (cmd === 'v') cur = [cur[0], cur[1] + v[0]!];
      else continue;
      pts.push(cur);
    }
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i]!;
      const [x2, y2] = pts[(i + 1) % pts.length]!;
      a += x1 * y2 - x2 * y1;
    }
    total += a / 2;
  }
  return Math.abs(total);
}

describe('pathfinder', () => {
  it('unites, subtracts, intersects and excludes overlapping squares', () => {
    const a = square(0, 0);
    const b = square(5, 5);
    expect(area(combine('unite', [a, b]))).toBeCloseTo(175);
    expect(area(combine('subtract', [a, b]))).toBeCloseTo(75);
    expect(area(combine('intersect', [a, b]))).toBeCloseTo(25);
    // Exclude: two L shapes of 75 each, both drawn clockwise.
    const x = combine('exclude', [a, b]);
    expect(x.match(/M/g)).toHaveLength(2);
    expect(area(x)).toBeCloseTo(150);
  });

  it('subtracts every front shape from the back one', () => {
    const r = combine('subtract', [square(0, 0, 30), square(0, 0), square(20, 20)]);
    expect(area(r)).toBeCloseTo(700);
  });

  it('returns nothing when shapes do not overlap', () => {
    expect(combine('intersect', [square(0, 0), square(50, 50)])).toBe('');
  });

  it('applies each piece matrix', () => {
    const moved: Operand = [{ d: 'M0 0h10v10h-10z', matrix: translate(5, 5) }];
    expect(area(combine('intersect', [square(0, 0), moved]))).toBeCloseTo(25);
  });

  it('keeps curves from circles', () => {
    const c: Operand = [{ d: shapePathData({ tag: 'circle', attrs: { cx: '10', cy: '10', r: '10' } }), matrix: IDENTITY }];
    const d = combine('unite', [c, square(10, 0, 20)]);
    expect(d).toMatch(/[cC]/);
  });

  it('compacts numbers', () => {
    expect(compact('M0.12345,-0.5 L 10.00001 , 3')).toBe('M.123-.5L10 3');
    expect(compact('M0,0h10v5h-5v5h-5z')).toBe('M0 0h10v5h-5v5h-5z');
  });
});

describe('shape outlines', () => {
  it('draws rects, rounded rects, ellipses and polygons', () => {
    expect(shapePathData({ tag: 'rect', attrs: { x: '1', y: '2', width: '3', height: '4' } })).toBe('M1 2H4V6H1Z');
    expect(shapePathData({ tag: 'rect', attrs: { width: '10', height: '10', rx: '2' } })).toContain('A2 2 0 0 1 10 2');
    expect(shapePathData({ tag: 'ellipse', attrs: { cx: '5', cy: '5', rx: '5', ry: '2' } })).toMatch(/^M0 5A5 2/);
    expect(shapePathData({ tag: 'polygon', attrs: { points: '0,0 10,0 5,8' } })).toBe('M0 0L10 0L5 8Z');
    expect(shapePathData({ tag: 'line', attrs: {} })).toBe('');
  });
});
