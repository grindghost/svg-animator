import { describe, expect, it } from 'vitest';
import { artboardAttrs, resizedArtboard } from './artboard';

const start = { x: 0, y: 0, width: 200, height: 100 };

describe('artboard resize', () => {
  it('grows from the dragged side, the other side stays', () => {
    expect(resizedArtboard(start, 'se', { x: 20, y: 10 })).toEqual({ x: 0, y: 0, width: 220, height: 110 });
    expect(resizedArtboard(start, 'w', { x: -30, y: 99 })).toEqual({ x: -30, y: 0, width: 230, height: 100 });
  });
  it('keeps the ratio with Shift and grows around the center with Alt', () => {
    expect(resizedArtboard(start, 'e', { x: 100, y: 0 }, true)).toEqual({ x: 0, y: -25, width: 300, height: 150 });
    expect(resizedArtboard(start, 'e', { x: 10, y: 0 }, false, true)).toEqual({ x: -10, y: 0, width: 220, height: 100 });
  });
  it('never goes below 1×1', () => {
    expect(resizedArtboard(start, 'nw', { x: 500, y: 500 })).toMatchObject({ width: 1, height: 1 });
  });
  it('scales a pixel width/height along, leaves other units alone', () => {
    expect(artboardAttrs({ x: 0, y: 0, width: 400, height: 100 }, start, { width: '200px', height: '50%' })).toEqual({ viewBox: '0 0 400 100', width: '400px' });
    expect(artboardAttrs({ x: -5, y: 0, width: 100, height: 50 }, start, { width: '400', height: '200' })).toEqual({ viewBox: '-5 0 100 50', width: '200', height: '100' });
  });
});
