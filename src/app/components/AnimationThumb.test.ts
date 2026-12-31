import { describe, expect, it } from 'vitest';
import { ANIMATIONS } from '@/anim/catalog';
import { thumbMarkup } from './AnimationThumb';

describe('animation thumbnails', () => {
  it.each(ANIMATIONS.map((a) => a.type))('%s: a valid, animated SVG', (type) => {
    const def = ANIMATIONS.find((a) => a.type === type)!;
    const markup = thumbMarkup(type, {}, def.duration);
    const dom = new DOMParser().parseFromString(markup, 'image/svg+xml');
    expect(dom.querySelector('parsererror')).toBeNull();
    expect(dom.querySelectorAll('animate, animateTransform, animateMotion').length).toBeGreaterThan(0);
  });
  it('gives each thumbnail its own filter ids', () => {
    const ids = (m: string) => [...m.matchAll(/<filter[^>]* id="([^"]+)"/g)].map((x) => x[1]);
    const a = ids(thumbMarkup('blur', {}, 1));
    expect(a).toHaveLength(1);
    expect(a).not.toEqual(ids(thumbMarkup('blur', {}, 1)));
  });
});
