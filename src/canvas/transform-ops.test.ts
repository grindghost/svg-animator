import { describe, expect, it } from 'vitest';
import { rotationAngle } from './transform-ops';

describe('rotation angle', () => {
  const pivot = { x: 0, y: 0 };
  it('measures the turn from the start point', () => {
    expect(rotationAngle(pivot, { x: 10, y: 0 }, { x: 0, y: 10 })).toBeCloseTo(90);
    expect(rotationAngle(pivot, { x: 10, y: 0 }, { x: 0, y: -10 })).toBeCloseTo(-90);
    // Crossing ±180° stays a small turn.
    expect(rotationAngle(pivot, { x: -10, y: 1 }, { x: -10, y: -1 })).toBeCloseTo(11.42, 1);
  });
  it('snaps to 15° with Shift', () => {
    expect(rotationAngle(pivot, { x: 10, y: 0 }, { x: 10, y: 4 }, true)).toBe(15);
  });
});
