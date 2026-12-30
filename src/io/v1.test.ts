/**
 * The fixtures were produced by the real v1 editor (public/editor.html):
 * an SVG with a gradient-filled rect (beating + spin), a circle without id
 * (tremble), a group (boiled); and one with an offset-path circle and a fade.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ElementNode, Subtree } from '@/core/model';
import { importText } from './import';

const fixture = (name: string) => readFileSync(resolve(import.meta.dirname, '__fixtures__', name), 'utf8');

const elements = (s: Subtree) => s.nodes.filter((n): n is ElementNode => n.kind === 'element');
const find = (s: Subtree, tag: string) => elements(s).find((n) => n.tag === tag)!;
const outline = (s: Subtree): string => {
  const byId = new Map(s.nodes.map((n) => [n.id, n]));
  const render = (id: string): string => {
    const n = byId.get(id)!;
    if (n.kind === 'text') return '';
    const kids = n.children.map(render).filter(Boolean).join(' ');
    return kids ? `${n.tag}(${kids})` : n.tag;
  };
  return render(s.rootId);
};

describe('v1 exported SVG', () => {
  const result = importText(fixture('v1-animated.svg'), 'animated.svg');
  const { subtree } = result;

  it('is detected as v1', () => {
    expect(result.format).toBe('v1-svg');
    expect(result.warnings).toEqual([]);
  });

  it('gets back the drawing as it was before animating', () => {
    expect(outline(subtree)).toBe('svg(defs(linearGradient(stop stop)) rect circle g(path))');
    const json = JSON.stringify(subtree.nodes);
    expect(json).not.toMatch(/anim-wrapper|anikit|boilEffect|animation-class|transform-origin/);
  });

  it('keeps user ids and the references to them, drops v1 auto ids', () => {
    expect(find(subtree, 'rect').attrs).toEqual({ id: 'box', x: '10', y: '10', width: '40', height: '40', fill: 'url(#grad)' });
    expect(find(subtree, 'linearGradient').attrs.id).toBe('grad');
    expect(find(subtree, 'circle').attrs.id).toBeUndefined();
    expect(find(subtree, 'svg').attrs.id).toBeUndefined();
    expect(find(subtree, 'defs').attrs.id).toBeUndefined();
  });

  it('recovers every animation with its duration, in order, with params in the current format', () => {
    const anims = (tag: string) => subtree.animations[find(subtree, tag).id];
    expect(anims('rect')?.map((a) => [a.type, a.duration, a.params])).toEqual([
      ['beating', 1.5, { amplitude: 1.2 }],
      ['spin', 2, { direction: 'cw', easing: 'smooth' }],
    ]);
    expect(anims('circle')?.map((a) => [a.type, a.duration, a.params])).toEqual([['tremble', 0.8, { intensity: 4 }]]);
    const boiled = anims('g')?.[0];
    expect(boiled).toMatchObject({ type: 'boiled', duration: 5, params: { intensity: 4, frequency: 0.02, to: 60 } });
    expect(boiled?.origin).toBeUndefined();
  });

  it('recovers named destinations, linked to their animation', () => {
    expect(subtree.destinations).toHaveLength(3);
    const rectDest = subtree.destinations.find((d) => d.nodeId === find(subtree, 'rect').id)!;
    expect(rectDest.name).toBe('box (beating)');
    expect(rectDest.animationId).toBe(subtree.animations[find(subtree, 'rect').id]![0]!.id);
  });
});

describe('v1 offset-path', () => {
  const { subtree, format } = importText(fixture('v1-offset-path.svg'), 'x.svg');

  it('restores the position v1 had zeroed and keeps the path', () => {
    expect(format).toBe('v1-svg');
    const circle = find(subtree, 'circle');
    expect(circle.attrs).toEqual({ id: 'dot', cx: '20', cy: '50', r: '8', fill: '#e33' });
    const [anim] = subtree.animations[circle.id]!;
    expect(anim).toMatchObject({
      type: 'offset-path',
      duration: 4,
      params: { direction: 'reverse', orient: true, path: 'M 10,50 C 60,0 140,100 190,50' },
    });
  });

  it('unwraps the fade and drops its style', () => {
    expect(outline(subtree)).toBe('svg(circle rect)');
    expect(subtree.animations[find(subtree, 'rect').id]?.[0]).toMatchObject({ type: 'fade', duration: 0.5 });
  });
});

describe('v1 .svganim project', () => {
  it('imports like the SVG it contains', () => {
    const { subtree, format } = importText(fixture('v1-project.svganim'), 'my.svganim');
    expect(format).toBe('v1-project');
    expect(outline(subtree)).toBe('svg(defs(linearGradient(stop stop)) rect circle g(path))');
    expect(Object.values(subtree.animations).flat().map((a) => a.type)).toEqual(['beating', 'spin', 'tremble', 'boiled']);
  });

  it('rejects a damaged project', () => {
    expect(() => importText('{"nope": true}', 'bad.svganim')).toThrow(/project/);
  });
});

describe('plain SVG', () => {
  it('keeps every id, even ones that look generated', () => {
    const { subtree, format } = importText(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect id="id-abcdefghi"/></svg>',
      'plain.svg',
    );
    expect(format).toBe('svg');
    expect(find(subtree, 'rect').attrs.id).toBe('id-abcdefghi');
  });
});
