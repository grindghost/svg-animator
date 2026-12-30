import { describe, expect, it } from 'vitest';
import { linearPoints } from './gradient';
import { END_SHAPES, shapeSpec } from './markers';
import { dashAttrs } from './stroke';

describe('linearPoints', () => {
  it('runs left to right at 0° and top to bottom at 90°', () => {
    expect(linearPoints(0)).toEqual({ x1: '0', y1: '0.5', x2: '1', y2: '0.5' });
    expect(linearPoints(90)).toEqual({ x1: '0.5', y1: '0', x2: '0.5', y2: '1' });
  });
  it('reverses at 180°', () => {
    expect(linearPoints(180)).toEqual({ x1: '1', y1: '0.5', x2: '0', y2: '0.5' });
  });
});

describe('dashAttrs', () => {
  it('clears dashes for solid strokes', () => {
    expect(dashAttrs({ dash: 'solid', dashLength: 3, gap: 2, width: 1 })).toEqual({ 'stroke-dasharray': null, 'stroke-dashoffset': null });
  });
  it('writes dash and gap', () => {
    expect(dashAttrs({ dash: 'dashed', dashLength: 6, gap: 3, width: 2 })['stroke-dasharray']).toBe('6 3');
  });
  it('draws dots as zero-length dashes with round caps', () => {
    expect(dashAttrs({ dash: 'dotted', dashLength: 6, gap: 4, width: 2 })).toEqual({ 'stroke-dasharray': '0 4', 'stroke-linecap': 'round' });
  });
});

describe('shapeSpec', () => {
  it('has a drawing for every end shape', () => {
    for (const { value } of END_SHAPES) {
      if (value === 'none') continue;
      const spec = shapeSpec(value, '#123456');
      expect(spec.children.length).toBeGreaterThan(0);
      expect(spec.refX).toBeGreaterThan(0);
      expect(JSON.stringify(spec)).toContain('#123456');
    }
  });
});
