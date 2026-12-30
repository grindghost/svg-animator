import { describe, expect, it } from 'vitest';
import { parseFontCss, fontCss, fontStack, primaryFamily } from './fonts';
import { ordered, paraLength, styleRange, stylesIn } from './html';
import { emptyRich, formatNumber, listMarkers, normalizeRuns, parseRich, plainText, serializeRich, styleAll, type RichText } from './rich';

function sample(): RichText {
  const r = emptyRich(10, 20, { fontSize: 20 });
  r.paragraphs = [{ runs: [{ text: 'Hello world' }] }, { runs: [{ text: 'Second' }] }];
  return r;
}

describe('rich text model', () => {
  it('round-trips through JSON', () => {
    const r = sample();
    expect(parseRich(serializeRich(r))).toEqual(r);
  });

  it('rejects foreign or broken data and cleans values', () => {
    expect(parseRich('{"v":2}')).toBeNull();
    expect(parseRich('not json')).toBeNull();
    const r = parseRich(JSON.stringify({ v: 1, x: 'a', base: { fontFamily: 'Inter";}<x>', fontSize: -4, fill: 'url(javascript:1)' }, paragraphs: [{ runs: [{ text: 5 }], list: 'zz', align: 'top' }] }))!;
    expect(r.x).toBe(0);
    expect(r.base.fontFamily).toBe('Interx');
    expect(r.base.fontSize).toBe(0.1);
    expect(r.base.fill).toBe('#1b1f27');
    expect(r.paragraphs[0]).toEqual({ runs: [{ text: '' }] });
  });

  it('joins runs with the same style and keeps one empty run', () => {
    expect(normalizeRuns([{ text: 'a' }, { text: 'b' }, { text: '', style: { italic: true } }, { text: 'c', style: { italic: true } }])).toEqual([
      { text: 'ab' },
      { text: 'c', style: { italic: true } },
    ]);
    expect(normalizeRuns([{ text: '', style: { fontSize: 9 } }])).toEqual([{ text: '', style: { fontSize: 9 } }]);
  });

  it('styles everything by changing the base', () => {
    const r = styleAll(sample(), { fontWeight: 700 });
    expect(r.base.fontWeight).toBe(700);
    expect(r.paragraphs[0]!.runs).toEqual([{ text: 'Hello world' }]);
    expect(plainText(r)).toBe('Hello world\nSecond');
  });
});

describe('ranges', () => {
  it('styles part of a paragraph', () => {
    const r = styleRange(sample(), { p: 0, o: 6 }, { p: 0, o: 11 }, { italic: true });
    expect(r.paragraphs[0]!.runs).toEqual([{ text: 'Hello ' }, { text: 'world', style: { italic: true } }]);
    expect(r.paragraphs[1]!.runs).toEqual([{ text: 'Second' }]);
  });

  it('styles across paragraphs, in either direction', () => {
    const r = styleRange(sample(), { p: 1, o: 3 }, { p: 0, o: 6 }, { fill: '#ff0000' });
    expect(r.paragraphs[0]!.runs[1]).toEqual({ text: 'world', style: { fill: '#ff0000' } });
    expect(r.paragraphs[1]!.runs[0]).toEqual({ text: 'Sec', style: { fill: '#ff0000' } });
    expect(paraLength(r.paragraphs[1]!)).toBe(6);
  });

  it('reports every style in a range', () => {
    const r = styleRange(sample(), { p: 0, o: 0 }, { p: 0, o: 5 }, { fontWeight: 700 });
    const weights = stylesIn(r, { p: 0, o: 3 }, { p: 0, o: 8 }).map((s) => s.fontWeight);
    expect(weights).toEqual([700, 400]);
    expect(ordered({ p: 1, o: 0 }, { p: 0, o: 4 })).toEqual([{ p: 0, o: 4 }, { p: 1, o: 0 }]);
  });
});

describe('lists', () => {
  it('formats numbers', () => {
    expect(formatNumber(4, 'decimal')).toBe('4.');
    expect(formatNumber(28, 'lower-alpha')).toBe('ab.');
    expect(formatNumber(14, 'upper-roman')).toBe('XIV.');
  });

  it('numbers by level and restarts after normal paragraphs', () => {
    const r = sample();
    r.paragraphs = [
      { runs: [{ text: 'a' }], list: 'ol', level: 1 },
      { runs: [{ text: 'b' }], list: 'ol', level: 2 },
      { runs: [{ text: 'c' }], list: 'ol', level: 2 },
      { runs: [{ text: 'd' }], list: 'ol', level: 1 },
      { runs: [{ text: 'e' }], list: 'ul', level: 1 },
      { runs: [{ text: 'text' }] },
      { runs: [{ text: 'f' }], list: 'ol', level: 1 },
    ];
    expect(listMarkers(r)).toEqual(['1.', 'a.', 'b.', '2.', '•', '', '1.']);
  });
});

describe('fonts', () => {
  it('builds stacks and reads the primary family', () => {
    expect(fontStack('Playfair Display')).toBe("'Playfair Display', serif");
    expect(primaryFamily("'Inter', sans-serif")).toBe('Inter');
  });

  it('round-trips embedded faces and ignores remote or unsafe sources', () => {
    const rule = { family: 'Inter', weight: 700, style: 'italic' as const, unicodeRange: 'U+0000-00FF', src: 'data:font/woff2;base64,AAAA' };
    expect(parseFontCss(fontCss([rule]))).toEqual([rule]);
    expect(parseFontCss("@font-face{font-family:'X';src:url(https://evil.example/x.woff2)}")).toEqual([]);
  });
});
