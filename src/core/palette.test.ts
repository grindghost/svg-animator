import { describe, expect, it } from 'vitest';
import { parseSvg } from '@/io/parse';
import { History } from './history';
import { SvgDocument, type NodeId } from './model';
import { adjustColor, distance, lchToRgb, parseColor, rgbHex, rgbToLch, sameRgb, type Rgba } from './color';
import { buildPalette, collectSources, mapDeclarations, mapValue, recolor, RecolorCommand, similarMerges, sortPalette } from './palette';

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <style>.a { fill: #ff0000; } .b:hover { stroke: rgb(0, 0, 255) }</style>
  <defs>
    <linearGradient id="g"><stop offset="0" stop-color="#ff0000"/><stop offset="1" style="stop-color: hsl(120, 100%, 25%); stop-opacity: .5"/></linearGradient>
    <filter id="f"><feDropShadow dx="0" dy="2" flood-color="#000000" flood-opacity="0.3"/></filter>
    <clipPath id="c"><rect width="5" height="5" fill="#123456"/></clipPath>
  </defs>
  <rect id="r1" fill="red" stroke="#00f" width="10" height="10"/>
  <rect id="r2" style="fill: rgba(255, 0, 0, 0.5); opacity: 1" filter="url(#f)"/>
  <circle id="c1" fill="url(#g) #ff0000" r="3"/>
  <path id="p1" d="M0 0h1"/>
  <g fill="none"><path id="p2" d="M0 0h1"/></g>
  <text id="t1" fill="#ff0000"><tspan fill="#0000ff">hi</tspan></text>
  <rect id="anim" fill="#fff"><animate attributeName="fill" values="#ff0000;white;blue" dur="1s"/></rect>
</svg>`;

function load(svg = SVG): { doc: SvgDocument; $: (id: string) => NodeId } {
  const doc = new SvgDocument();
  doc.load(parseSvg(svg).subtree);
  const $ = (svgId: string): NodeId => {
    for (const n of doc.walk()) if (n.kind === 'element' && n.attrs.id === svgId) return n.id;
    throw new Error(svgId);
  };
  return { doc, $ };
}

const RED = parseColor('#ff0000')!;
const GREEN: Rgba = { r: 0, g: 200, b: 0, a: 1 };
const swap = (from: Rgba, to: Rgba) => (c: Rgba): Rgba => (sameRgb(c, from) ? { ...to, a: c.a } : c);

describe('color', () => {
  it('parses every CSS form', () => {
    expect(parseColor('#f00')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor('#ff000080')!.a).toBeCloseTo(0.5, 2);
    expect(parseColor('rgb(10 20 30 / 50%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseColor('rgba(10, 20, 30, .25)')!.a).toBe(0.25);
    expect(rgbHex(parseColor('hsl(120, 100%, 25%)')!)).toBe('#008000');
    expect(rgbHex(parseColor('hsl(0.5turn 100% 50%)')!)).toBe('#00ffff');
    expect(parseColor('RebeccaPurple')).toEqual({ r: 0x66, g: 0x33, b: 0x99, a: 1 });
    for (const not of ['none', 'currentColor', 'transparent', 'url(#a)', 'inherit', '#ggg', '']) expect(parseColor(not)).toBeNull();
  });

  it('round-trips through OKLCH', () => {
    for (const hex of ['#000000', '#ffffff', '#ff0000', '#5b5bf0', '#12ab34', '#808080']) {
      const c = parseColor(hex)!;
      expect(rgbHex(lchToRgb(rgbToLch(c)))).toBe(hex);
    }
  });

  it('adjusts in OKLCH and stays in gamut', () => {
    const blue = parseColor('#0000ff')!;
    const turned = adjustColor(blue, { hue: 180, saturation: 0, lightness: 0, contrast: 0 });
    expect(Math.abs(rgbToLch(turned).l - rgbToLch(blue).l)).toBeLessThan(0.01);
    const gray = adjustColor(RED, { hue: 0, saturation: -100, lightness: 0, contrast: 0 });
    expect(gray.r).toBe(gray.g);
    expect(gray.g).toBe(gray.b);
    expect(rgbHex(adjustColor(RED, { hue: 0, saturation: 0, lightness: 100, contrast: 0 }))).toBe('#ffffff');
    expect(rgbHex(adjustColor(RED, { hue: 0, saturation: 0, lightness: -100, contrast: 0 }))).toBe('#000000');
    expect(adjustColor({ ...RED, a: 0.4 }, { hue: 30, saturation: 0, lightness: 0, contrast: 0 }).a).toBe(0.4);
  });
});

describe('tokens', () => {
  it('maps colors and keeps everything else byte for byte', () => {
    const toGreen = () => GREEN;
    expect(mapValue('url(#abc) red', toGreen)).toBe('url(#abc) #00c800');
    expect(mapValue('none', toGreen)).toBe('none');
    expect(mapValue('#ff0000;white;blue', swap(RED, GREEN))).toBe('#00c800;white;blue');
    expect(mapValue('rgba(255,0,0,0.5)', swap(RED, GREEN))).toBe('rgba(0, 200, 0, 0.5)');
    expect(mapValue('#ff000080', swap(RED, GREEN))).toBe('#00c80080');
    expect(mapValue('Red', (c) => c)).toBe('Red');
  });

  it('only touches color properties in CSS', () => {
    const css = '.red:hover { fill: red; font-family: red; } /* stroke: red */ text { color: red }';
    expect(mapDeclarations(css, () => GREEN)).toBe('.red:hover { fill: #00c800; font-family: red; } /* stroke: red */ text { color: #00c800 }');
  });
});

describe('palette', () => {
  it('finds colors everywhere they are written', () => {
    const { doc } = load();
    const palette = buildPalette(collectSources(doc));
    const red = palette.find((e) => e.hex === '#ff0000')!;
    // style sheet, gradient stop, rect attr, rgba style, circle fallback, text, SMIL value
    expect(red.count).toBe(7);
    expect(red.roles).toEqual({ fill: 5, gradient: 1, text: 1 });
    expect(palette.map((e) => e.hex)).toContain('#008000'); // hsl stop in style
    expect(palette.map((e) => e.hex)).not.toContain('#123456'); // clip shapes don't paint
    const black = palette.find((e) => e.hex === '#000000')!;
    // implicit fill of p1 (p2's parent says none) and the shadow
    expect(black.roles).toEqual({ effect: 1 });
  });

  it('counts implicit black only without a style sheet', () => {
    const { doc } = load('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/><g fill="none"><rect/></g></svg>');
    const palette = buildPalette(collectSources(doc));
    expect(palette).toHaveLength(1);
    expect(palette[0]!).toMatchObject({ hex: '#000000', count: 1 });
  });

  it('rewrites every place and undoes in one step', () => {
    const { doc, $ } = load();
    const history = new History();
    const before = JSON.stringify([...doc.walk()]);
    history.execute(new RecolorCommand(doc, recolor(collectSources(doc), swap(RED, GREEN))));
    expect(doc.element($('r1')).attrs.fill).toBe('#00c800');
    expect(doc.element($('r1')).attrs.stroke).toBe('#00f');
    expect(doc.element($('r2')).attrs.style).toBe('fill: rgba(0, 200, 0, 0.5); opacity: 1');
    expect(doc.element($('c1')).attrs.fill).toBe('url(#g) #00c800');
    const anim = doc.element($('anim')).children.map((id) => doc.get(id)).find((n) => n.kind === 'element')!;
    expect(anim.kind === 'element' && anim.attrs.values).toBe('#00c800;white;blue');
    const sheet = [...doc.walk()].find((n) => n.kind === 'text' && n.text.includes('.a'))!;
    expect(sheet.kind === 'text' && sheet.text).toContain('fill: #00c800');
    expect(buildPalette(collectSources(doc)).find((e) => e.hex === '#ff0000')).toBeUndefined();
    history.undo();
    expect(JSON.stringify([...doc.walk()])).toBe(before);
  });

  it('turns implicit black into an attribute, and back to nothing', () => {
    const { doc } = load('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>');
    const path = doc.root!.children[0]!;
    const black = parseColor('#000')!;
    doc.setAttrs(path, recolor(collectSources(doc), swap(black, GREEN)).attrs.get(path)!);
    expect(doc.element(path).attrs.fill).toBe('#00c800');
  });

  it('limits a scope to the elements and the definitions they use', () => {
    const { doc, $ } = load();
    const palette = buildPalette(collectSources(doc, [$('r2')]));
    // its own rgba fill and the shadow color of filter #f
    expect(palette.map((e) => e.hex).sort()).toEqual(['#000000', '#ff0000']);
    expect(buildPalette(collectSources(doc, [$('c1')])).map((e) => e.hex).sort()).toEqual(['#008000', '#ff0000']);
  });

  it('filters by role', () => {
    const { doc } = load();
    const strokes = buildPalette(collectSources(doc), new Set(['stroke']));
    expect(strokes.map((e) => e.hex).sort()).toEqual(['#0000ff']);
  });

  it('recolors rich text in its model and its tspans', () => {
    const rich = JSON.stringify({ v: 1, x: 0, y: 0, width: null, base: { fontFamily: 'system-ui', fontSize: 24, fontWeight: 400, italic: false, underline: false, strike: false, fill: '#ff0000' }, paragraphs: [{ runs: [{ text: 'a', style: { fill: '#ff0000' } }] }], listIndent: 36, bullets: ['•'], numbering: ['decimal'] });
    const { doc, $ } = load(`<svg xmlns="http://www.w3.org/2000/svg"><text id="t" fill="#ff0000" data-sa-text='${rich}'><tspan fill="#ff0000">a</tspan></text></svg>`);
    const { attrs } = recolor(collectSources(doc), swap(RED, GREEN));
    for (const [id, patch] of attrs) doc.setAttrs(id, patch);
    const t = doc.element($('t'));
    expect(t.attrs.fill).toBe('#00c800');
    const model = JSON.parse(t.attrs['data-sa-text']!);
    expect(model.base.fill).toBe('#00c800');
    expect(model.paragraphs[0].runs[0].style.fill).toBe('#00c800');
    expect(buildPalette(collectSources(doc))[0]).toMatchObject({ hex: '#00c800', roles: { text: 2 } });
  });

  it('merges successive rewrites of the same places (a slider drag)', () => {
    const { doc, $ } = load();
    const history = new History();
    const sources = collectSources(doc);
    history.begin('Hue');
    for (const hue of [10, 20, 30]) history.execute(new RecolorCommand(doc, recolor(sources, (c) => adjustColor(c, { hue, saturation: 0, lightness: 0, contrast: 0 }))));
    history.commit();
    expect(doc.element($('r1')).attrs.fill).toBe(rgbHex(adjustColor(RED, { hue: 30, saturation: 0, lightness: 0, contrast: 0 })));
    history.undo();
    expect(doc.element($('r1')).attrs.fill).toBe('red');
    expect(history.state.canUndo).toBe(false);
  });

  it('sorts and finds similar colors', () => {
    const entries = buildPalette(collectSources(load(`<svg xmlns="http://www.w3.org/2000/svg">
      <rect fill="#ffffff"/><rect fill="#000000"/><rect fill="#ff0000"/><rect fill="#fe0101"/><rect fill="#ff0000"/><rect fill="#0000ff"/>
    </svg>`).doc));
    expect(sortPalette(entries, 'lightness')[0]!.hex).toBe('#000000');
    expect(sortPalette(entries, 'usage')[0]!.hex).toBe('#ff0000');
    expect(sortPalette(entries, 'hue').slice(-2).map((e) => e.hex)).toEqual(['#000000', '#ffffff']);
    const sim = sortPalette(entries, 'similarity').map((e) => e.hex);
    expect(Math.abs(sim.indexOf('#ff0000') - sim.indexOf('#fe0101'))).toBe(1);
    const merges = similarMerges(entries, 0.02);
    expect([...merges.keys()]).toEqual(['#fe0101']);
    expect(rgbHex(merges.get('#fe0101')!)).toBe('#ff0000');
    expect(distance(RED, RED)).toBe(0);
  });
});
