import { describe, expect, it } from 'vitest';
import { distributeOffsets } from './align';

const box = (x: number, w = 10) => ({ x, y: 0, width: w, height: 10 });

describe('distribute with a master', () => {
  const boxes = [box(0), box(14), box(60)];
  it('spaces evenly between the outer boxes', () => {
    expect(distributeOffsets(boxes, 'x').map((o) => o.x)).toEqual([0, 16, 0]);
  });
  it('keeps the master in place', () => {
    const out = distributeOffsets(boxes, 'x', 1).map((o) => o.x);
    expect(out).toEqual([-16, 0, -16]);
  });
});
