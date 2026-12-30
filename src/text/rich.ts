/**
 * Rich text: what a text box contains, independent of how SVG draws it.
 * Stored as JSON on the <text> element (data-sa-text), laid out into
 * <tspan>s by layout.ts. Sizes are in the element's user units.
 */

export interface RunStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  fill: string;
}

export type ListType = 'ul' | 'ol';
export type Numbering = 'decimal' | 'lower-alpha' | 'upper-alpha' | 'lower-roman' | 'upper-roman';
export type Align = 'left' | 'center' | 'right';

export interface Run {
  text: string;
  /** Differences from the box's base style. */
  style?: Partial<RunStyle>;
}

export interface Paragraph {
  runs: Run[];
  /** Line height as a multiple of the font size. */
  lineHeight?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  align?: Align;
  list?: ListType;
  /** List nesting, 1…5. */
  level?: number;
}

export interface RichText {
  v: 1;
  /** Top-left of the box, in the element's user units. */
  x: number;
  y: number;
  /** Wrapping width; null grows with the text. */
  width: number | null;
  base: RunStyle;
  paragraphs: Paragraph[];
  /** Indent per list level. */
  listIndent: number;
  /** Bullet per level (repeats past the last). */
  bullets: string[];
  numbering: Numbering[];
}

export const DEFAULT_STYLE: RunStyle = {
  fontFamily: 'system-ui',
  fontSize: 24,
  fontWeight: 400,
  italic: false,
  underline: false,
  strike: false,
  fill: '#1b1f27',
};

export const BULLETS = ['•', '◦', '▪', '–', '›', '✓', '★'];
export const NUMBERINGS: { value: Numbering; label: string }[] = [
  { value: 'decimal', label: '1. 2. 3.' },
  { value: 'lower-alpha', label: 'a. b. c.' },
  { value: 'upper-alpha', label: 'A. B. C.' },
  { value: 'lower-roman', label: 'i. ii. iii.' },
  { value: 'upper-roman', label: 'I. II. III.' },
];

export const LINE_HEIGHT = 1.25;

export function emptyRich(x: number, y: number, base: Partial<RunStyle> = {}, width: number | null = null): RichText {
  const style = { ...DEFAULT_STYLE, ...base };
  return {
    v: 1,
    x,
    y,
    width,
    base: style,
    paragraphs: [{ runs: [{ text: '' }] }],
    listIndent: Math.round(style.fontSize * 1.5 * 100) / 100,
    bullets: ['•', '◦', '▪'],
    numbering: ['decimal', 'lower-alpha', 'lower-roman'],
  };
}

export const plainText = (r: RichText) => r.paragraphs.map((p) => p.runs.map((run) => run.text).join('')).join('\n');

// ---------- JSON (untrusted on import) ----------

const num = (v: unknown, fallback: number, min = -Infinity, max = Infinity) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const str = (v: unknown, fallback: string, max = 200) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const COLOR = /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%]+\))$/i;

function cleanStyle(raw: unknown, partial: boolean): Partial<RunStyle> {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Partial<RunStyle> = {};
  if (typeof s.fontFamily === 'string') out.fontFamily = s.fontFamily.replace(/[^\w\s-]/g, '').slice(0, 80) || 'system-ui';
  if (typeof s.fontSize === 'number') out.fontSize = num(s.fontSize, 24, 0.1, 10000);
  if (typeof s.fontWeight === 'number') out.fontWeight = num(s.fontWeight, 400, 100, 900);
  for (const k of ['italic', 'underline', 'strike'] as const) if (typeof s[k] === 'boolean') out[k] = s[k] as boolean;
  if (typeof s.fill === 'string' && COLOR.test(s.fill)) out.fill = s.fill;
  return partial ? out : { ...DEFAULT_STYLE, ...out };
}

/** Parse and validate stored rich text; null if it isn't ours. */
export function parseRich(json: string | undefined | null): RichText | null {
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return null;
  const r = raw as Record<string, unknown>;
  const base = cleanStyle(r.base, false) as RunStyle;
  const paragraphs = (Array.isArray(r.paragraphs) ? r.paragraphs : []).slice(0, 2000).map((p): Paragraph => {
    const q = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    const runs = (Array.isArray(q.runs) ? q.runs : []).slice(0, 2000).map((run): Run => {
      const o = (run && typeof run === 'object' ? run : {}) as Record<string, unknown>;
      const style = cleanStyle(o.style, true);
      return Object.keys(style).length ? { text: str(o.text, '', 100000), style } : { text: str(o.text, '', 100000) };
    });
    const para: Paragraph = { runs: runs.length ? runs : [{ text: '' }] };
    if (typeof q.lineHeight === 'number') para.lineHeight = num(q.lineHeight, LINE_HEIGHT, 0.5, 5);
    if (typeof q.spaceBefore === 'number') para.spaceBefore = num(q.spaceBefore, 0, 0, 10000);
    if (typeof q.spaceAfter === 'number') para.spaceAfter = num(q.spaceAfter, 0, 0, 10000);
    if (q.align === 'center' || q.align === 'right' || q.align === 'left') para.align = q.align;
    if (q.list === 'ul' || q.list === 'ol') {
      para.list = q.list;
      para.level = Math.round(num(q.level, 1, 1, 5));
    }
    return para;
  });
  const numberings = new Set(NUMBERINGS.map((n) => n.value));
  return {
    v: 1,
    x: num(r.x, 0),
    y: num(r.y, 0),
    width: r.width === null ? null : num(r.width, 200, 1, 100000),
    base,
    paragraphs: paragraphs.length ? paragraphs : [{ runs: [{ text: '' }] }],
    listIndent: num(r.listIndent, base.fontSize * 1.5, 0, 10000),
    bullets: (Array.isArray(r.bullets) ? r.bullets : ['•']).slice(0, 5).map((b) => str(b, '•', 4)),
    numbering: (Array.isArray(r.numbering) ? r.numbering : ['decimal']).slice(0, 5).map((n) => (numberings.has(n as Numbering) ? (n as Numbering) : 'decimal')),
  };
}

export const serializeRich = (r: RichText) => JSON.stringify(r);

// ---------- Styles ----------

export const styleOf = (r: RichText, run: Run): RunStyle => ({ ...r.base, ...run.style });

/** Only the keys that differ from base. */
export function diffStyle(style: RunStyle, base: RunStyle): Partial<RunStyle> | undefined {
  const out: Partial<RunStyle> = {};
  for (const k of Object.keys(base) as (keyof RunStyle)[]) if (style[k] !== base[k]) (out as Record<string, unknown>)[k] = style[k];
  return Object.keys(out).length ? out : undefined;
}

const sameStyle = (a?: Partial<RunStyle>, b?: Partial<RunStyle>) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

/** Join neighbours with the same style; drop empty runs (keeping one per paragraph). */
export function normalizeRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const last = out[out.length - 1];
    if (last && sameStyle(last.style, run.style)) last.text += run.text;
    else out.push(run.style ? { text: run.text, style: { ...run.style } } : { text: run.text });
  }
  return out.length ? out : [{ text: '', style: runs[0]?.style }];
}

/** Apply a style change to every run (inspector edits with no text selected). */
export function styleAll(r: RichText, patch: Partial<RunStyle>): RichText {
  const base = { ...r.base, ...patch };
  const paragraphs = r.paragraphs.map((p) => ({
    ...p,
    runs: normalizeRuns(p.runs.map((run) => ({ text: run.text, style: diffStyle({ ...r.base, ...run.style, ...patch }, base) }))),
  }));
  return { ...r, base, paragraphs };
}

// ---------- List markers ----------

function roman(n: number): string {
  const map: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let out = '';
  for (const [v, s] of map) while (n >= v) (out += s), (n -= v);
  return out;
}

function alpha(n: number): string {
  let out = '';
  while (n > 0) {
    n--;
    out = String.fromCharCode(97 + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

export function formatNumber(n: number, style: Numbering): string {
  switch (style) {
    case 'decimal':
      return `${n}.`;
    case 'lower-alpha':
      return `${alpha(n)}.`;
    case 'upper-alpha':
      return `${alpha(n).toUpperCase()}.`;
    case 'lower-roman':
      return `${roman(n)}.`;
    case 'upper-roman':
      return `${roman(n).toUpperCase()}.`;
  }
}

/** The marker text of each paragraph ('' when not a list item). Numbers restart after a non-list paragraph. */
export function listMarkers(r: RichText): string[] {
  const counters: number[] = [];
  return r.paragraphs.map((p) => {
    if (!p.list) {
      counters.length = 0;
      return '';
    }
    const level = p.level ?? 1;
    counters.length = level;
    for (let i = 0; i < level - 1; i++) counters[i] ??= 0;
    if (p.list === 'ul') {
      counters[level - 1] = 0;
      return r.bullets[(level - 1) % r.bullets.length] ?? '•';
    }
    counters[level - 1] = (counters[level - 1] ?? 0) + 1;
    return formatNumber(counters[level - 1]!, r.numbering[(level - 1) % r.numbering.length] ?? 'decimal');
  });
}

// ---------- Plain SVG text → rich text ----------

export interface PlainTextSource {
  x: number;
  y: number;
  base: Partial<RunStyle>;
  /** Lines (from tspans with their own position, or one line). */
  lines: Run[][];
}

/** Rich text for an imported <text> (first edit). y is the first baseline in SVG, the top here. */
export function richFromPlain(src: PlainTextSource): RichText {
  const base = { ...DEFAULT_STYLE, ...src.base };
  const r = emptyRich(src.x, src.y - base.fontSize * 0.9, base);
  r.paragraphs = (src.lines.length ? src.lines : [[{ text: '' }]]).map((runs) => ({ runs: normalizeRuns(runs) }));
  return r;
}
