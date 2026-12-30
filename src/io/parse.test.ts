import { describe, expect, it } from 'vitest';
import type { ElementNode, SvgNode } from '@/core/model';
import { parseSvg, SvgParseError } from './parse';
import { dedupeIds, referencedIds } from './ids';

const els = (nodes: SvgNode[]) => nodes.filter((n): n is ElementNode => n.kind === 'element');
const byTag = (nodes: SvgNode[], tag: string) => els(nodes).filter((n) => n.tag === tag);

describe('parseSvg', () => {
  it('keeps structure, attributes and meaningful text', () => {
    const { subtree, warnings } = parseSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">
        <defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs>
        <use xlink:href="#g"/>
        <text x="1">Hello <tspan>world</tspan></text>
        <style>.a{fill:red}</style>
      </svg>`,
    );
    expect(warnings).toEqual([]);
    expect(els(subtree.nodes).map((n) => n.tag)).toEqual(['svg', 'defs', 'linearGradient', 'stop', 'use', 'text', 'tspan', 'style']);
    expect(byTag(subtree.nodes, 'use')[0]!.attrs).toEqual({ 'xlink:href': '#g' });
    const texts = subtree.nodes.filter((n) => n.kind === 'text').map((n) => (n.kind === 'text' ? n.text : ''));
    expect(texts).toEqual(['Hello ', 'world', '.a{fill:red}']);
  });

  it('drops scripts, handlers, foreign content and unsafe links', () => {
    const { subtree, warnings } = parseSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="alert(1)">
        <script>alert(1)</script>
        <foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>
        <a href="javascript:alert(1)"><rect onclick="x()" width="1"/></a>
        <image xlink:href="data:text/html;base64,AAAA"/>
        <image href="data:image/png;base64,AAAA"/>
        <a href="https://example.com"><circle r="1"/></a>
        <set attributeName="href" to="javascript:alert(1)"/>
        <animate attributeName="opacity" values="0;1" dur="1s"/>
      </svg>`,
    );
    const tagsKept = els(subtree.nodes).map((n) => n.tag);
    expect(tagsKept).toEqual(['svg', 'a', 'rect', 'image', 'image', 'a', 'circle', 'animate']);
    const all = JSON.stringify(subtree.nodes);
    expect(all).not.toMatch(/javascript|onload|onclick|text\/html/);
    expect(byTag(subtree.nodes, 'image')[1]!.attrs.href).toBe('data:image/png;base64,AAAA');
    expect(byTag(subtree.nodes, 'a')[1]!.attrs.href).toBe('https://example.com');
    expect(warnings.join(' ')).toMatch(/script/);
  });

  it('strips @import and script urls from CSS', () => {
    const { subtree } = parseSvg(
      `<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://evil.test/x.css);.a{background:url(javascript:x)}</style><rect style="fill:url(javascript:y)"/></svg>`,
    );
    const json = JSON.stringify(subtree.nodes);
    expect(json).not.toMatch(/@import|javascript/);
  });

  it('drops editor namespaces and collects metadata', () => {
    const { subtree, metadata } = parseSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" inkscape:version="1.3">
        <sodipodi:namedview/>
        <metadata>{"a":1}</metadata>
        <g inkscape:label="Layer"><rect/></g>
      </svg>`,
    );
    expect(els(subtree.nodes).map((n) => n.tag)).toEqual(['svg', 'g', 'rect']);
    expect(els(subtree.nodes)[0]!.attrs).toEqual({});
    expect(els(subtree.nodes)[1]!.attrs).toEqual({});
    expect(metadata).toEqual(['{"a":1}']);
  });

  it('derives a viewBox from absolute width and height', () => {
    const { subtree } = parseSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="120px" height="80"/>`);
    expect(els(subtree.nodes)[0]!.attrs.viewBox).toBe('0 0 120 80');
  });

  it('rejects invalid files', () => {
    expect(() => parseSvg('<svg><g></svg>')).toThrow(SvgParseError);
    expect(() => parseSvg('<html xmlns="http://www.w3.org/1999/xhtml"/>')).toThrow(SvgParseError);
  });
});

describe('ids', () => {
  it('finds references in urls, hrefs, timing and CSS', () => {
    const { subtree } = parseSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
        <rect fill="url(#grad)" clip-path="url('#clip')"/><use xlink:href="#sym"/>
        <animate begin="btn.click" attributeName="x"/><style>#logo { fill: red }</style>
      </svg>`,
    );
    expect([...referencedIds(subtree.nodes)].sort()).toEqual(['btn', 'clip', 'grad', 'logo', 'sym']);
  });

  it('renames clashing ids and rewrites their references', () => {
    const { subtree } = parseSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
        <linearGradient id="grad"/><rect id="r" fill="url(#grad)"/><use xlink:href="#r"/>
        <style>#r{opacity:.5} #rx{}</style><circle id="free"/>
      </svg>`,
    );
    dedupeIds(subtree, new Set(['grad', 'r', 'r-2']));
    const json = JSON.stringify(subtree.nodes);
    expect(json).toContain('"id":"grad-2"');
    expect(json).toContain('url(#grad-2)');
    expect(json).toContain('"id":"r-3"');
    expect(json).toContain('"xlink:href":"#r-3"');
    expect(json).toContain('#r-3{opacity:.5} #rx{}');
    expect(json).toContain('"id":"free"');
  });
});
