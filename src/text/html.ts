/**
 * Rich text ⇄ HTML. The inline editor and the layout measurer render the
 * same markup at the same scale `k` (CSS px per user unit), so what you type
 * is laid out exactly as it is drawn afterwards.
 */
import { fontStack, primaryFamily } from './fonts';
import { diffStyle, LINE_HEIGHT, listMarkers, normalizeRuns, styleOf, type Paragraph, type RichText, type Run, type RunStyle } from './rich';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function runCss(s: Partial<RunStyle>, base: RunStyle | undefined, k = 1): string {
  const parts: string[] = [];
  if (s.fontFamily !== undefined && s.fontFamily !== base?.fontFamily) parts.push(`font-family:${esc(fontStack(s.fontFamily))}`);
  if (s.fontSize !== undefined && s.fontSize !== base?.fontSize) parts.push(`font-size:${s.fontSize * k}px`);
  if (s.fontWeight !== undefined && s.fontWeight !== base?.fontWeight) parts.push(`font-weight:${s.fontWeight}`);
  if (s.italic !== undefined && s.italic !== base?.italic) parts.push(`font-style:${s.italic ? 'italic' : 'normal'}`);
  if ((s.underline !== undefined && s.underline !== base?.underline) || (s.strike !== undefined && s.strike !== base?.strike)) {
    const u = s.underline ?? base?.underline;
    const t = s.strike ?? base?.strike;
    parts.push(`text-decoration-line:${[u ? 'underline' : '', t ? 'line-through' : ''].filter(Boolean).join(' ') || 'none'}`);
  }
  if (s.fill !== undefined && s.fill !== base?.fill) parts.push(`color:${esc(s.fill)}`);
  return parts.join(';');
}

/** Padding-left of a paragraph: its list indent. */
export const paragraphIndent = (r: RichText, p: Pick<Paragraph, 'list' | 'level'>) => (p.list ? r.listIndent * (p.level ?? 1) : 0);

/** Font size of a paragraph's first run (its marker uses it). */
export const firstSize = (r: RichText, p: Paragraph) => p.runs[0]?.style?.fontSize ?? r.base.fontSize;

/** Gap between a list marker and the text, as a share of the marker size. */
export const MARKER_GAP = 0.4;

/** Inline style of a paragraph block. */
export function paragraphStyle(r: RichText, p: Paragraph, k = 1): string {
  return [
    `line-height:${p.lineHeight ?? LINE_HEIGHT}`,
    p.spaceBefore ? `padding-top:${p.spaceBefore * k}px` : '',
    p.spaceAfter ? `padding-bottom:${p.spaceAfter * k}px` : '',
    p.align && p.align !== 'left' ? `text-align:${p.align}` : '',
    p.list ? `padding-left:${paragraphIndent(r, p) * k}px` : '',
    p.list ? `--indent:${paragraphIndent(r, p) * k}px;--marker-size:${firstSize(r, p) * k}px;--sb:${(p.spaceBefore ?? 0) * k}px` : '',
  ]
    .filter(Boolean)
    .join(';');
}

function paragraphAttrs(r: RichText, p: Paragraph, marker: string, k: number): Record<string, string | null> {
  return {
    class: 'rt-p',
    'data-list': p.list ?? null,
    'data-level': p.list ? String(p.level ?? 1) : null,
    'data-marker': p.list ? marker : null,
    'data-lh': p.lineHeight !== undefined ? String(p.lineHeight) : null,
    'data-sb': p.spaceBefore ? String(p.spaceBefore) : null,
    'data-sa': p.spaceAfter ? String(p.spaceAfter) : null,
    'data-align': p.align ?? null,
    style: paragraphStyle(r, p, k),
  };
}

export function toHtml(r: RichText, k = 1): string {
  const markers = listMarkers(r);
  return r.paragraphs
    .map((p, i) => {
      const attrs = Object.entries(paragraphAttrs(r, p, markers[i]!, k))
        .filter(([, v]) => v !== null)
        .map(([key, v]) => `${key}="${esc(v!)}"`)
        .join(' ');
      const runs = p.runs
        .filter((run) => run.text)
        .map((run) => {
          const css = run.style ? runCss(run.style, r.base, k) : '';
          return css ? `<span style="${css}">${esc(run.text)}</span>` : `<span>${esc(run.text)}</span>`;
        })
        .join('');
      // An empty paragraph keeps its style for what will be typed: a styled placeholder.
      const empty = p.runs[0]?.style ? `<span style="${runCss(p.runs[0].style, r.base, k)}"><br></span>` : '<br>';
      return `<div ${attrs}>${runs || empty}</div>`;
    })
    .join('');
}

/** Update list markers and paragraph styles in place while typing (blocks copied by Enter carry stale ones). */
export function refreshBlocks(root: HTMLElement, r: RichText, k: number): void {
  const blocks = Array.from(root.children) as HTMLElement[];
  const paras = blocks.map((b) => paragraphProps(b));
  const fake: RichText = { ...r, paragraphs: paras.map((p) => ({ ...p, runs: [{ text: '' }] })) };
  const markers = listMarkers(fake);
  blocks.forEach((block, i) => {
    const p = paras[i]!;
    // Keep the first run's size for the marker from what is shown.
    const first = block.querySelector('span') ?? block;
    const size = parseFloat(getComputedStyle(first).fontSize) / k || r.base.fontSize;
    const attrs = paragraphAttrs(r, { ...p, runs: [{ text: '', style: { fontSize: size } }] }, markers[i]!, k);
    for (const [key, v] of Object.entries(attrs)) {
      if (v === null) block.removeAttribute(key);
      else if (block.getAttribute(key) !== v) block.setAttribute(key, v);
    }
  });
}

/** Root CSS of the box (font, color, width). */
export function boxCss(r: RichText, k = 1): Record<string, string> {
  return {
    fontFamily: fontStack(r.base.fontFamily),
    fontSize: `${r.base.fontSize * k}px`,
    fontWeight: String(r.base.fontWeight),
    fontStyle: r.base.italic ? 'italic' : 'normal',
    textDecorationLine: [r.base.underline ? 'underline' : '', r.base.strike ? 'line-through' : ''].filter(Boolean).join(' ') || 'none',
    color: r.base.fill,
    width: r.width === null ? 'max-content' : `${r.width * k}px`,
  };
}

/** Scale at which a box is measured and edited: the base size becomes 100px, so rounding stays negligible. */
export const measureScale = (r: RichText) => 100 / r.base.fontSize;

// ---------- Editor DOM → rich text ----------

let probe: CanvasRenderingContext2D | null = null;
export function cssHex(color: string): string {
  probe ??= document.createElement('canvas').getContext('2d');
  if (!probe) return color;
  probe.fillStyle = '#000';
  probe.fillStyle = color;
  return String(probe.fillStyle);
}

/** Style of a node as the browser shows it inside the editor, in user units. */
export function computedRunStyle(node: Node, root: HTMLElement, k: number): RunStyle {
  const el = (node.nodeType === 1 ? (node as HTMLElement) : node.parentElement) ?? root;
  const cs = getComputedStyle(el);
  // Decorations don't inherit as computed values: collect them up the tree.
  let underline = false;
  let strike = false;
  for (let cur: HTMLElement | null = el; cur; cur = cur.parentElement) {
    const line = getComputedStyle(cur).textDecorationLine;
    if (line.includes('underline')) underline = true;
    if (line.includes('line-through')) strike = true;
    if (cur === root) break;
  }
  return {
    fontFamily: primaryFamily(cs.fontFamily),
    fontSize: Math.round((parseFloat(cs.fontSize) / k) * 100) / 100,
    fontWeight: parseInt(cs.fontWeight, 10) || 400,
    italic: cs.fontStyle === 'italic' || cs.fontStyle.startsWith('oblique'),
    underline,
    strike,
    fill: cssHex(cs.color),
  };
}

const BLOCK = /^(DIV|P|LI|H[1-6]|UL|OL|BLOCKQUOTE)$/;

export interface TextPos {
  p: number;
  o: number;
}

export interface DomPoint {
  node: Node;
  offset: number;
}

export function paragraphProps(block: HTMLElement | null): Paragraph {
  const p: Paragraph = { runs: [] };
  const d = block?.dataset ?? {};
  if (d.lh) p.lineHeight = Number(d.lh);
  if (d.sb) p.spaceBefore = Number(d.sb);
  if (d.sa) p.spaceAfter = Number(d.sa);
  if (d.align === 'center' || d.align === 'right' || d.align === 'left') p.align = d.align;
  if (d.list === 'ul' || d.list === 'ol') {
    p.list = d.list;
    p.level = Math.min(5, Math.max(1, Number(d.level) || 1));
  }
  return p;
}

/**
 * Read the editor back into rich text, keeping the box settings of `prev`.
 * `points` (DOM selection ends) come back as paragraph/offset positions.
 */
export function readEditor(root: HTMLElement, prev: RichText, k: number, points: DomPoint[] = []): { rich: RichText; positions: (TextPos | null)[] } {
  const paragraphs: Paragraph[] = [];
  const positions: (TextPos | null)[] = points.map(() => null);
  let length = 0; // characters so far in the current paragraph
  const here = (): TextPos => ({ p: Math.max(0, paragraphs.length - 1), o: length });

  const start = (block: HTMLElement | null) => {
    paragraphs.push(paragraphProps(block));
    length = 0;
  };

  const walk = (node: Node, block: HTMLElement | null) => {
    if (node.nodeType === 3) {
      const text = (node.nodeValue ?? '').replace(/ /g, ' ').replace(/[\r\n]/g, ' ').replace(/​/g, '');
      const raw = node.nodeValue ?? '';
      points.forEach((pt, i) => {
        if (pt.node === node && !positions[i]) {
          const before = raw.slice(0, pt.offset).replace(/​/g, '').length;
          positions[i] = { p: Math.max(0, paragraphs.length - 1), o: length + before };
        }
      });
      if (!text) return;
      paragraphs[paragraphs.length - 1]!.runs.push({ text, style: diffStyle(computedRunStyle(node, root, k), prev.base) });
      length += text.length;
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const pending = points.map((pt, i) => (pt.node === node && !positions[i] ? i : -1)).filter((i) => i >= 0);
    if (node.tagName === 'BR') {
      // A <br> inside a paragraph starts a new one, unless it ends the block.
      for (const i of pending) positions[i] = here();
      let last = true;
      const scope = block ?? root;
      if (scope.contains(node)) {
        const after = document.createRange();
        after.setStartAfter(node);
        after.setEnd(scope, scope.childNodes.length);
        const rest = after.cloneContents();
        last = !rest.textContent?.replace(/​/g, '') && !rest.querySelector('br');
      }
      if (!last) {
        const props = paragraphProps(block);
        const empty = { runs: [{ text: '', style: diffStyle(computedRunStyle(node, root, k), prev.base) }] };
        if (!paragraphs[paragraphs.length - 1]!.runs.length) paragraphs[paragraphs.length - 1]!.runs.push(empty.runs[0]!);
        paragraphs.push(props);
        length = 0;
      } else if (!paragraphs[paragraphs.length - 1]!.runs.length) {
        // Empty paragraph: remember the style of its placeholder.
        paragraphs[paragraphs.length - 1]!.runs.push({ text: '', style: diffStyle(computedRunStyle(node, root, k), prev.base) });
      }
      return;
    }
    const childStarts: TextPos[] = [];
    for (const child of Array.from(node.childNodes)) {
      childStarts.push(here());
      walk(child, block);
    }
    for (const i of pending) {
      const off = points[i]!.offset;
      positions[i] = off < childStarts.length ? childStarts[off]! : here();
    }
  };

  const rootStarts: TextPos[] = [];
  for (const child of Array.from(root.childNodes)) {
    if (child instanceof HTMLElement && BLOCK.test(child.tagName)) {
      start(child);
      rootStarts.push(here());
      walk(child, child);
    } else {
      // Loose content at the root (the browser may put it there): its own paragraph.
      const prevNode = child.previousSibling;
      if (!paragraphs.length || (prevNode instanceof HTMLElement && BLOCK.test(prevNode.tagName))) start(null);
      rootStarts.push(here());
      walk(child, null);
    }
  }
  points.forEach((pt, i) => {
    if (pt.node === root && !positions[i]) positions[i] = pt.offset < rootStarts.length ? rootStarts[pt.offset]! : here();
  });

  const clean = paragraphs.map((p) => ({ ...p, runs: normalizeRuns(p.runs) }));
  const rich: RichText = { ...prev, paragraphs: clean.length ? clean : [{ runs: [{ text: '' }] }] };
  const fixed = positions.map((pos) => {
    if (!pos) return null;
    const p = Math.min(pos.p, rich.paragraphs.length - 1);
    return { p, o: Math.min(pos.o, paraLength(rich.paragraphs[p]!)) };
  });
  return { rich, positions: fixed };
}

/** DOM point for a text position in an editor rendered by toHtml. */
export function domPoint(root: HTMLElement, pos: TextPos): DomPoint {
  const block = root.children[Math.min(pos.p, root.children.length - 1)] as HTMLElement | undefined;
  if (!block) return { node: root, offset: 0 };
  let left = pos.o;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let last: Text | null = null;
  for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
    const len = t.data.length;
    if (left <= len) return { node: t, offset: left };
    left -= len;
    last = t;
  }
  if (last) return { node: last, offset: last.data.length };
  // Empty paragraph: inside its styled placeholder, if any.
  const holder = block.querySelector('span') ?? block;
  return { node: holder, offset: 0 };
}

// ---------- Range edits ----------

export const paraLength = (p: Paragraph) => p.runs.reduce((n, r) => n + r.text.length, 0);

/** Split runs so that `at` falls on a run boundary; returns the index of the run starting there. */
function splitAt(runs: Run[], at: number): number {
  let pos = 0;
  for (let i = 0; i < runs.length; i++) {
    const len = runs[i]!.text.length;
    if (at === pos) return i;
    if (at < pos + len) {
      const run = runs[i]!;
      runs.splice(i, 1, { ...run, text: run.text.slice(0, at - pos) }, { ...run, text: run.text.slice(at - pos) });
      return i + 1;
    }
    pos += len;
  }
  return runs.length;
}

export const ordered = (a: TextPos, b: TextPos): [TextPos, TextPos] => (a.p < b.p || (a.p === b.p && a.o <= b.o) ? [a, b] : [b, a]);

/** Apply a style change to the characters between two positions. */
export function styleRange(r: RichText, from: TextPos, to: TextPos, patch: Partial<RunStyle>): RichText {
  const [a, b] = ordered(from, to);
  const paragraphs = r.paragraphs.map((p, i) => {
    if (i < a.p || i > b.p) return p;
    const len = paraLength(p);
    // An empty paragraph keeps the style for what will be typed in it.
    if (len === 0) return { ...p, runs: [{ text: '', style: diffStyle({ ...styleOf(r, p.runs[0] ?? { text: '' }), ...patch }, r.base) }] };
    const start = i === a.p ? a.o : 0;
    const end = i === b.p ? b.o : len;
    if (end <= start) return p;
    const runs = p.runs.map((run) => ({ ...run }));
    const s = splitAt(runs, start);
    const e = splitAt(runs, end);
    for (let j = s; j < e; j++) runs[j] = { text: runs[j]!.text, style: diffStyle({ ...styleOf(r, runs[j]!), ...patch }, r.base) };
    return { ...p, runs: normalizeRuns(runs) };
  });
  return { ...r, paragraphs };
}

/** Style of the character before a position (after it at a paragraph start). */
export function styleAt(r: RichText, pos: TextPos): RunStyle {
  const p = r.paragraphs[pos.p];
  if (!p) return r.base;
  let at = 0;
  for (const run of p.runs) {
    const end = at + run.text.length;
    if (pos.o <= end && (pos.o > at || at === 0)) return styleOf(r, run);
    at = end;
  }
  return styleOf(r, p.runs[p.runs.length - 1] ?? { text: '' });
}

/** Every style used between two positions (for "mixed" states). */
export function stylesIn(r: RichText, from: TextPos, to: TextPos): RunStyle[] {
  const [a, b] = ordered(from, to);
  if (a.p === b.p && a.o === b.o) return [styleAt(r, a)];
  const out: RunStyle[] = [];
  r.paragraphs.forEach((p, i) => {
    if (i < a.p || i > b.p) return;
    const start = i === a.p ? a.o : 0;
    const end = i === b.p ? b.o : paraLength(p);
    let at = 0;
    for (const run of p.runs) {
      const s = at;
      at += run.text.length;
      if (at > start && s < end) out.push(styleOf(r, run));
    }
    if (!p.runs.some((x) => x.text)) out.push(styleOf(r, p.runs[0] ?? { text: '' }));
  });
  return out.length ? out : [styleAt(r, a)];
}
