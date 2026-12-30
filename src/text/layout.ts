/**
 * Rich text → positioned lines. The browser lays the box out as HTML (same
 * markup as the editor, in a hidden host); each character's box tells which
 * line it fell on. Lines then become absolutely positioned <tspan>s, so the
 * SVG needs no layout of its own and renders the same everywhere.
 */
import type { ElementNode, NodeId, Subtree, TextNode } from '@/core/model';
import { fontStack } from './fonts';
import { boxCss, firstSize, MARKER_GAP, measureScale, paragraphIndent, toHtml } from './html';
import { listMarkers, serializeRich, styleOf, type Align, type RichText, type RunStyle } from './rich';

export interface Segment {
  text: string;
  style: RunStyle;
}

export interface Line {
  /** Anchor x: left edge, center or right edge depending on `align`. */
  x: number;
  baseline: number;
  align: Align;
  segments: Segment[];
}

export interface Marker {
  x: number;
  baseline: number;
  text: string;
  style: RunStyle;
}

export interface Layout {
  lines: Line[];
  markers: Marker[];
  /** Box size in user units. */
  width: number;
  height: number;
}

let host: HTMLDivElement | null = null;
function measureHost(): HTMLDivElement {
  if (host?.isConnected) return host;
  host = document.createElement('div');
  host.className = 'rt-box rt-measure';
  host.setAttribute('aria-hidden', 'true');
  document.body.appendChild(host);
  return host;
}

const ascents = new Map<string, number>();
let ctx: CanvasRenderingContext2D | null = null;

/** Font ascent as a share of the font size (where the baseline sits in a glyph box). */
export function ascentRatio(style: Pick<RunStyle, 'fontFamily' | 'fontWeight' | 'italic'>): number {
  const key = `${style.fontFamily}|${style.fontWeight}|${style.italic}`;
  const known = ascents.get(key);
  if (known !== undefined) return known;
  ctx ??= document.createElement('canvas').getContext('2d');
  let ratio = 0.9;
  if (ctx) {
    ctx.font = `${style.italic ? 'italic ' : ''}${style.fontWeight} 100px ${fontStack(style.fontFamily)}`;
    const m = ctx.measureText('Hg');
    if (Number.isFinite(m.fontBoundingBoxAscent) && m.fontBoundingBoxAscent > 0) ratio = m.fontBoundingBoxAscent / 100;
  }
  ascents.set(key, ratio);
  return ratio;
}

/** Forget cached metrics (a font finished loading). */
export function resetMetrics(): void {
  ascents.clear();
}

export function layoutRich(r: RichText): Layout {
  const k = measureScale(r);
  const box = measureHost();
  Object.assign(box.style, boxCss(r, k));
  box.innerHTML = toHtml(r, k);
  const origin = box.getBoundingClientRect();
  const toX = (v: number) => (v - origin.left) / k + r.x;
  const toY = (v: number) => (v - origin.top) / k + r.y;
  const range = document.createRange();
  const lines: Line[] = [];
  const markers: Marker[] = [];
  const markerText = listMarkers(r);

  Array.from(box.children).forEach((block, i) => {
    const p = r.paragraphs[i];
    if (!p) return;
    const runs = p.runs.filter((run) => run.text);
    const spans = Array.from(block.children).filter((c) => c.tagName === 'SPAN');
    const align = p.align ?? 'left';
    let line: { segments: Segment[]; left: number; right: number; baseline: number; minTop: number; prevRight: number } | null = null;
    const paraLines: Line[] = [];

    const close = () => {
      if (!line) return;
      // Spaces hanging at a wrap don't count.
      const segs = line.segments;
      while (segs.length && !segs[segs.length - 1]!.text.trim()) segs.pop();
      if (segs.length) segs[segs.length - 1] = { ...segs[segs.length - 1]!, text: segs[segs.length - 1]!.text.replace(/\s+$/, '') };
      if (segs.length && Number.isFinite(line.left)) {
        const x = align === 'center' ? (line.left + line.right) / 2 : align === 'right' ? line.right : line.left;
        paraLines.push({ x: toX(x), baseline: toY(line.baseline), align, segments: segs });
      }
      line = null;
    };

    spans.forEach((span, j) => {
      const run = runs[j];
      const node = span.firstChild;
      if (!run || !node || node.nodeType !== 3) return;
      const style = styleOf(r, run);
      const ascent = ascentRatio(style) * style.fontSize * k;
      const text = (node as Text).data;
      for (let c = 0; c < text.length; ) {
        const code = text.codePointAt(c)!;
        const len = code > 0xffff ? 2 : 1;
        const ch = text.slice(c, c + len);
        range.setStart(node, c);
        range.setEnd(node, c + len);
        const rects = range.getClientRects();
        const rect = rects[rects.length - 1] ?? range.getBoundingClientRect();
        const visible = rect.width > 0 || rect.height > 0;
        const isSpace = !ch.trim();
        if (visible && line && rect.left < line.prevRight - 0.5 && rect.top > line.minTop + 0.5) close();
        if (!line) line = { segments: [], left: Infinity, right: -Infinity, baseline: NaN, minTop: Infinity, prevRight: -Infinity };
        const segs = line.segments;
        const last = segs[segs.length - 1];
        if (last && last.style === style) last.text += ch;
        else segs.push({ text: ch, style });
        if (visible) {
          line.prevRight = rect.right;
          line.minTop = Math.min(line.minTop, rect.top);
          if (!isSpace) {
            if (!Number.isFinite(line.left)) line.left = rect.left;
            line.right = Math.max(line.right, rect.right);
            const base = rect.top + ascent;
            line.baseline = Number.isNaN(line.baseline) ? base : Math.max(line.baseline, base);
          }
        }
        c += len;
      }
    });
    close();
    lines.push(...paraLines);

    if (p.list && paraLines[0] && markerText[i]) {
      const first = runs[0] ?? p.runs[0]!;
      const style = { ...styleOf(r, first), underline: false, strike: false };
      const size = firstSize(r, p);
      markers.push({ x: r.x + paragraphIndent(r, p) - size * MARKER_GAP, baseline: paraLines[0].baseline, text: markerText[i]!, style });
    }
  });

  const width = box.offsetWidth / k;
  const height = box.offsetHeight / k;
  box.innerHTML = '';
  return { lines, markers, width, height };
}

// ---------- Layout → SVG nodes ----------

const num = (v: number) => String(Math.round(v * 1000) / 1000);

/** Attributes of a run that differ from the text element's base (decorations always: they can't be undone by a child). */
export function runAttrs(s: RunStyle, base: RunStyle): Record<string, string> {
  const a: Record<string, string> = {};
  if (s.fontFamily !== base.fontFamily) a['font-family'] = fontStack(s.fontFamily);
  if (s.fontSize !== base.fontSize) a['font-size'] = num(s.fontSize);
  if (s.fontWeight !== base.fontWeight) a['font-weight'] = String(s.fontWeight);
  if (s.italic !== base.italic) a['font-style'] = s.italic ? 'italic' : 'normal';
  if (s.fill !== base.fill) a.fill = s.fill;
  const deco = [s.underline ? 'underline' : '', s.strike ? 'line-through' : ''].filter(Boolean).join(' ');
  if (deco) a['text-decoration'] = deco;
  return a;
}

/** Attributes the <text> element gets (the base style, the model, a fallback position). */
export function textAttrs(r: RichText, layout: Layout): Record<string, string | null> {
  const first = layout.lines[0];
  return {
    'data-sa-text': serializeRich(r),
    x: num(r.x),
    y: num(first ? first.baseline : r.y + r.base.fontSize * 0.9),
    'font-family': fontStack(r.base.fontFamily),
    'font-size': num(r.base.fontSize),
    'font-weight': r.base.fontWeight === 400 ? null : String(r.base.fontWeight),
    'font-style': r.base.italic ? 'italic' : null,
    fill: r.base.fill,
    'text-decoration': null,
    'text-anchor': null,
    'dominant-baseline': null,
    'xml:space': 'preserve',
  };
}

/** The tspans of a laid out box, as detached subtrees. */
export function textChildren(r: RichText, layout: Layout, newId: () => NodeId): Subtree[] {
  const out: Subtree[] = [];
  const el = (attrs: Record<string, string>, parent: NodeId | null): ElementNode => ({ kind: 'element', id: newId(), tag: 'tspan', attrs, children: [], parent });
  const text = (value: string, parent: NodeId): TextNode => ({ kind: 'text', id: newId(), text: value, parent });

  for (const m of layout.markers) {
    const node = el({ x: num(m.x), y: num(m.baseline), 'text-anchor': 'end', ...runAttrs(m.style, r.base) }, null);
    const t = text(m.text, node.id);
    node.children.push(t.id);
    out.push({ rootId: node.id, nodes: [node, t], animations: {}, destinations: [] });
  }
  for (const line of layout.lines) {
    const attrs: Record<string, string> = { x: num(line.x), y: num(line.baseline) };
    if (line.align === 'center') attrs['text-anchor'] = 'middle';
    if (line.align === 'right') attrs['text-anchor'] = 'end';
    const node = el(attrs, null);
    const nodes: Subtree['nodes'] = [node];
    for (const seg of line.segments) {
      const a = runAttrs(seg.style, r.base);
      if (!Object.keys(a).length) {
        const t = text(seg.text, node.id);
        node.children.push(t.id);
        nodes.push(t);
      } else {
        const child = el(a, node.id);
        const t = text(seg.text, child.id);
        child.children.push(t.id);
        node.children.push(child.id);
        nodes.push(child, t);
      }
    }
    out.push({ rootId: node.id, nodes, animations: {}, destinations: [] });
  }
  return out;
}
