import { describe, expect, it } from 'vitest';
import { parseSvg } from '@/io/parse';
import { clipOwner, clipPathOf, clipRef, clipShapesOf, clipUsers } from './clip';
import { SvgDocument, type NodeId } from './model';

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs><clipPath id="c"><rect id="s" width="10" height="10"/><circle id="t" r="3"/></clipPath><clipPath id="unused"><rect id="u"/></clipPath></defs>
  <g id="a" clip-path="url(#c)"><rect width="50" height="50"/></g>
  <image id="b" style="opacity:.5; clip-path: url('#c')"/>
  <rect id="plain"/>
</svg>`;

function load(): { doc: SvgDocument; $: (id: string) => NodeId } {
  const doc = new SvgDocument();
  doc.load(parseSvg(SVG).subtree);
  const $ = (svgId: string): NodeId => {
    for (const n of doc.walk()) if (n.kind === 'element' && n.attrs.id === svgId) return n.id;
    throw new Error(svgId);
  };
  return { doc, $ };
}

describe('clip', () => {
  it('reads clip-path from the attribute or the style', () => {
    expect(clipRef({ 'clip-path': 'url(#x)' })).toBe('x');
    expect(clipRef({ style: 'fill:red; clip-path: url("#y")' })).toBe('y');
    expect(clipRef({ 'clip-path': 'none' })).toBeNull();
  });

  it('finds what a clipPath clips and the shapes that make it', () => {
    const { doc, $ } = load();
    const clip = clipPathOf(doc, $('a'))!;
    expect(doc.element(clip).attrs.id).toBe('c');
    expect(clipUsers(doc, clip)).toEqual([$('a'), $('b')]);
    expect(clipShapesOf(doc, $('a'))).toEqual([$('s'), $('t')]);
    expect(clipOwner(doc, $('s'))).toBe($('a'));
    expect(clipOwner(doc, $('u'))).toBeNull();
    expect(clipOwner(doc, $('plain'))).toBeNull();
  });

  it('follows document changes', () => {
    const { doc, $ } = load();
    expect(clipShapesOf(doc, $('plain'))).toEqual([]);
    doc.setAttrs($('plain'), { 'clip-path': 'url(#unused)' });
    expect(clipShapesOf(doc, $('plain'))).toEqual([$('u')]);
    expect(clipOwner(doc, $('u'))).toBe($('plain'));
  });
});
