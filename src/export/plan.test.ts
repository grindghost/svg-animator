import { describe, expect, it } from 'vitest';
import { SubtreeBuilder, SvgDocument, type AnimationSpec } from '@/core/model';
import { frameCount, loopSeconds, videoSize } from './plan';

function animated(...specs: Partial<AnimationSpec>[]): SvgDocument {
  const b = new SubtreeBuilder();
  const root = b.element('svg', { viewBox: '0 0 10 10' }, null);
  const animations: Record<string, AnimationSpec[]> = {};
  specs.forEach((s, i) => {
    animations[b.element('rect', {}, root).id] = [{ id: `a${i}`, type: 'spin', duration: 1, params: {}, ...s }];
  });
  const doc = new SvgDocument();
  doc.load({ rootId: root.id, nodes: b.nodes, animations, destinations: [] });
  return doc;
}

describe('loopSeconds', () => {
  it('finds when every animation starts over together', () => {
    expect(loopSeconds(animated({ duration: 2 }))).toBe(2);
    expect(loopSeconds(animated({ duration: 2 }, { duration: 3 }))).toBe(6);
    expect(loopSeconds(animated({ duration: 0.8 }, { duration: 1.2 }))).toBe(2.4);
  });

  it('ignores muted animations', () => {
    expect(loopSeconds(animated({ duration: 2 }, { duration: 3, muted: true }))).toBe(2);
  });

  it('gives up when there is no clean loop', () => {
    expect(loopSeconds(animated())).toBeNull();
    expect(loopSeconds(animated({ delay: 1 }))).toBeNull();
    expect(loopSeconds(animated({ repeat: 2 }))).toBeNull();
    expect(loopSeconds(animated({ duration: 7.01 }, { duration: 9.97 }))).toBeNull();
  });
});

describe('videoSize', () => {
  it('sets the short side and keeps the proportions', () => {
    expect(videoSize({ width: 800, height: 600 }, 1080)).toEqual({ width: 1440, height: 1080 });
    expect(videoSize({ width: 600, height: 800 }, 720)).toEqual({ width: 720, height: 960 });
  });

  it('always gives even sizes and caps long strips', () => {
    const s = videoSize({ width: 333, height: 100 }, 721);
    expect([s.width % 2, s.height % 2]).toEqual([0, 0]);
    expect(videoSize({ width: 10000, height: 100 }, 1080)).toEqual({ width: 3840, height: 38 });
  });
});

it('counts frames without repeating the first one at the end', () => {
  expect(frameCount(2, 30)).toBe(60);
  expect(frameCount(0.001, 30)).toBe(1);
});
