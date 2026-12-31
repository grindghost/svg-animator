import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SvgDocument, type AnimationSpec } from '@/core/model';
import { importText } from '@/io/import';
import { serializeDocument } from '@/io/serialize';
import { ANIMATIONS, createAnimation, normalizeAnimation } from './catalog';
import { bezierAt, smilKeys } from './keyframes';
import { animationMarkup } from './smil';

const box = { x: 10, y: 20, width: 40, height: 60 };
let n = 0;
const ctx = { box, uid: () => `fx${++n}` };

function parse(markup: string): Document {
  const dom = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`, 'image/svg+xml');
  expect(dom.querySelector('parsererror')).toBeNull();
  return dom;
}

describe('keyframes', () => {
  it('evaluates CSS easings', () => {
    expect(bezierAt([0, 0, 1, 1], 0.3)).toBeCloseTo(0.3, 4);
    expect(bezierAt([0.42, 0, 0.58, 1], 0.5)).toBeCloseTo(0.5, 4);
  });
  it('splits overshooting easings into linear pieces', () => {
    const keys = smilKeys([{ t: 0, value: { v: 0 }, ease: [0.25, 1.5, 0.5, 1] }, { t: 1, value: { v: 10 } }], { v: 0 }, 10);
    expect(keys).toHaveLength(11);
    expect(Math.max(...keys.map((k) => k.value.v))).toBeGreaterThan(10); // the overshoot survives
  });
});

describe('SMIL generation', () => {
  it.each(ANIMATIONS.map((a) => a.type))('%s renders valid SMIL', (type) => {
    const spec = createAnimation(type);
    if (type === 'offset-path') spec.params.path = 'M0 0 L100 0';
    const out = animationMarkup([spec], ctx);
    const dom = parse(out.before + '<rect/>' + out.after + out.defs.join('') + out.inside);
    const anims = [...dom.querySelectorAll('animate, animateTransform, animateMotion')];
    expect(anims.length).toBeGreaterThan(0);
    for (const a of anims) {
      expect(a.getAttribute('data-sa-generated')).not.toBeNull();
      expect(a.getAttribute('repeatCount')).toBe('indefinite');
      const values = a.getAttribute('values');
      const times = a.getAttribute('keyTimes');
      if (values && times) {
        expect(values.split(';').length).toBe(times.split(';').length);
        const t = times.split(';').map(Number);
        expect(t[0]).toBe(0);
        expect(t.at(-1)).toBe(1);
        t.forEach((v, i) => i && expect(v).toBeGreaterThanOrEqual(t[i - 1]!));
      }
      const splines = a.getAttribute('keySplines');
      if (splines) {
        expect(splines.split(';').length).toBe(times!.split(';').length - 1);
        for (const v of splines.split(/[;\s]+/).map(Number)) expect(v >= 0 && v <= 1).toBe(true);
      }
    }
  });

  it('pivots scaling on the element center, in the parent space', () => {
    const out = animationMarkup([createAnimation('beating')], ctx);
    expect(out.before).toContain('type="translate" values="30 50;');
    expect(out.before).toContain('type="scale"');
    expect(out.before).toContain('values="-30 -50;-30 -50"');
  });

  it('nests one wrapper per animation and applies timing', () => {
    const a: AnimationSpec = { ...createAnimation('spin'), delay: 0.5, repeat: 3 };
    const out = animationMarkup([a, createAnimation('fade')], ctx);
    expect(out.before.match(/<g data-sa-generated="wrap"/g)).toHaveLength(2);
    expect(out.after).toBe('</g></g>');
    expect(out.before).toContain('begin="0.5s"');
    expect(out.before).toContain('repeatCount="3" fill="freeze"');
  });

  it('puts filters in defs and dashes on the element', () => {
    const blur = animationMarkup([createAnimation('blur')], ctx);
    expect(blur.defs[0]).toContain('<feGaussianBlur');
    expect(blur.before).toMatch(/filter="url\(#fx\d+\)"/);
    const dash = animationMarkup([createAnimation('stroke-dash')], ctx);
    expect(dash.before).toBe('');
    expect(dash.inside).toContain('stroke-dashoffset');
  });

  it('skips a path animation without a path, and unknown types', () => {
    expect(animationMarkup([createAnimation('offset-path')], ctx).before).toBe('');
    expect(animationMarkup([{ id: 'x', type: 'warp-drive', duration: 1, params: {} }], ctx).before).toBe('');
  });
});

describe('v1 parameters', () => {
  const v1 = (type: string, params: AnimationSpec['params'], duration = 1) =>
    normalizeAnimation({ id: 'a', type, duration, params, origin: 'v1' });
  it('maps numeric directions to named ones', () => {
    expect(v1('spin', { direction: -1 }).params.direction).toBe('ccw');
    expect(v1('yoyo', { distance: 30, direction: 2 }).params).toEqual({ distance: 30, direction: 'up' });
    expect(v1('bungee', { distance: 80, direction: 4 }).params.direction).toBe('left');
    expect(v1('orbit', { diameter: 100, direction: -1, orient: 1 }).params).toEqual({ diameter: 100, direction: 'ccw', orient: true });
  });
  it('takes the boiling speed as the duration and fills defaults', () => {
    const spec = v1('boiled', { intensity: 4, frequency: 0.02, speed: 7, to: 60 }, 5);
    expect(spec.duration).toBe(7);
    expect(spec.origin).toBeUndefined();
    expect(v1('beating', {}).params.amplitude).toBe(1.2);
  });
  it('coerces untrusted values', () => {
    const spec = normalizeAnimation({ id: '', type: 'spin', duration: 'x' as unknown as number, params: { direction: 'sideways' }, delay: -3 });
    expect(spec.id).not.toBe('');
    expect(spec.duration).toBe(1);
    expect(spec.delay).toBe(0);
    expect(spec.params.direction).toBe('cw');
  });
});

describe('export round trip', () => {
  const fixture = readFileSync(join(import.meta.dirname, '../io/__fixtures__/v1-animated.svg'), 'utf8');

  it('exports SMIL and reopens to the same model', () => {
    const doc = new SvgDocument();
    const first = importText(fixture, 'logo.svg');
    doc.load(first.subtree);
    const render = (_: unknown, anims: readonly AnimationSpec[], uid: () => string) => animationMarkup(anims, { box, uid });
    const out = serializeDocument(doc, { renderAnimations: render });
    expect(out).toContain('<animateTransform');
    expect(out).toContain('data-sa-generated="wrap"');

    const again = importText(out, 'logo.svg');
    const reopened = new SvgDocument();
    reopened.load(again.subtree);
    const tags = (d: SvgDocument) => [...d.walk()].flatMap((n) => (n.kind === 'element' ? [n.tag] : [])).join(' ');
    expect(tags(reopened)).toBe(tags(doc));
    const anims = (d: SvgDocument) => d.animatedNodes().map((id) => d.animationsOf(id).map((a) => [a.type, a.duration, a.params]));
    expect(anims(reopened)).toEqual(anims(doc));
  });
});

describe('animation origin', () => {
  const spinAt = (anchor?: { x: number; y: number }) => {
    const spec = createAnimation('spin');
    if (anchor) spec.anchor = anchor;
    const dom = parse(animationMarkup([spec], ctx).before + '<rect/></g>');
    return [...dom.querySelectorAll('animateTransform[type="translate"]')].map((a) => a.getAttribute('values')!.split(';')[0]);
  };
  it('turns around the center by default', () => {
    expect(spinAt()).toEqual(['30 50', '-30 -50']);
  });
  it('turns around the chosen point of the box', () => {
    expect(spinAt({ x: 0, y: 0 })).toEqual(['10 20', '-10 -20']);
    expect(spinAt({ x: 1, y: 1.5 })).toEqual(['50 110', '-50 -110']);
  });
  it('replaces the bottom pivot of bounces', () => {
    const spec = createAnimation('bounce');
    const bottom = parse(animationMarkup([spec], ctx).before + '<rect/></g>').querySelector('animateTransform')!.getAttribute('values')!.split(';')[0];
    expect(bottom).toBe('30 80');
    spec.anchor = { x: 0.5, y: 0 };
    const top = parse(animationMarkup([spec], ctx).before + '<rect/></g>').querySelector('animateTransform')!.getAttribute('values')!.split(';')[0];
    expect(top).toBe('30 20');
  });
  it('keeps a valid origin from a file and drops a broken one', () => {
    const base = createAnimation('spin');
    expect(normalizeAnimation({ ...base, anchor: { x: 0, y: 1 } }).anchor).toEqual({ x: 0, y: 1 });
    expect(normalizeAnimation({ ...base, anchor: { x: 'a', y: 1 } as never }).anchor).toBeUndefined();
  });
});

describe('muted animations', () => {
  it('are left out of the SMIL, the others still stack', () => {
    const spin = createAnimation('spin');
    const fade = { ...createAnimation('fade'), muted: true };
    const out = animationMarkup([fade, spin], ctx);
    const dom = parse(out.before + '<rect/>' + out.after);
    expect(dom.querySelectorAll('[data-sa-generated="wrap"]')).toHaveLength(1);
    expect(out.before).not.toContain('opacity');
    expect(animationMarkup([fade], ctx)).toMatchObject({ before: '', after: '', inside: '' });
  });
  it('keep their flag through a file, and only a true flag counts', () => {
    expect(normalizeAnimation({ ...createAnimation('spin'), muted: true }).muted).toBe(true);
    expect('muted' in normalizeAnimation({ ...createAnimation('spin'), muted: 'yes' as unknown as boolean })).toBe(false);
  });
});

describe('filter regions', () => {
  const region = (markup: string, id: string) => {
    const f = parse(markup).getElementById(id)!;
    return { x: Number(f.getAttribute('x')), width: Number(f.getAttribute('width')) };
  };
  it('reach as far as the inner animations move the element, and the paint bleeds', () => {
    const boil = createAnimation('boiled');
    const alone = animationMarkup([boil], { box, uid: () => 'a' });
    const moved = animationMarkup([boil, createAnimation('yoyo')], { box, uid: () => 'b', bleed: 20 });
    const a = region(alone.defs.join('') + alone.before + alone.after, 'a');
    const b = region(moved.defs.join('') + moved.before + moved.after, 'b');
    // Yo-yo goes 50 left; the bleed adds 20 on every side.
    expect(a.x - b.x).toBeGreaterThanOrEqual(70);
    expect(b.width - a.width).toBeGreaterThanOrEqual(140);
  });
  it('come with an invisible rect as big as the region, inside the wrapper', () => {
    const out = animationMarkup([createAnimation('blur')], ctx);
    const dom = parse(out.defs.join('') + out.before + '<circle/>' + out.after);
    const spacer = dom.querySelector('[data-sa-generated="wrap"] > rect')!;
    const f = dom.querySelector('filter')!;
    expect(spacer.getAttribute('fill-opacity')).toBe('0');
    expect(spacer.getAttribute('pointer-events')).toBe('none');
    expect(spacer.getAttribute('width')).toBe(f.getAttribute('width'));
  });
  it('add no rect inside a clip shape, where SMIL goes on the element', () => {
    const out = animationMarkup([createAnimation('blur'), createAnimation('spin')], { ...ctx, direct: true });
    expect(out.before + out.inside).not.toContain('<rect');
  });
});
