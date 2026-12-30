/**
 * Text boxes in the document: reading and writing rich text on <text>
 * elements, the inline editing session, and the style operations the
 * inspector and keyboard shortcuts use (on a selection while typing, on the
 * whole box otherwise).
 */
import { effect, signal } from '@preact/signals';
import { RemoveCommand, ReplaceContentCommand } from '@/core/commands';
import type { NodeId } from '@/core/model';
import { getRenderer } from '@/canvas/stage';
import { doc, history, notify } from '@/state/editor';
import { ensureFace, fontsVersion, primaryFamily, usedFontCss } from './fonts';
import { boxCss, computedRunStyle, cssHex, domPoint, measureScale, ordered, readEditor, refreshBlocks, styleRange, stylesIn, toHtml, type DomPoint, type TextPos } from './html';
import { layoutRich, resetMetrics, textAttrs, textChildren } from './layout';
import { DEFAULT_STYLE, diffStyle, emptyRich, LINE_HEIGHT, normalizeRuns, parseRich, plainText, styleAll, styleOf, type Paragraph, type RichText, type Run, type RunStyle } from './rich';

export const RICH_ATTR = 'data-sa-text';

effect(() => {
  fontsVersion.value;
  resetMetrics();
});

// ---------- Model ⇄ document ----------

const STYLE_PROPS = /^(font|fill|text-anchor|text-decoration|white-space|dominant-baseline|letter-spacing|word-spacing)/;

/** The element's inline style without the properties the text box owns. */
function cleanStyle(style: string | undefined): string | null {
  if (!style) return null;
  const kept = style
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d && !STYLE_PROPS.test(d.split(':')[0]!.trim().toLowerCase()));
  return kept.length ? kept.join('; ') : null;
}

/** Lay out and write a text box into its element (one undo step, merging while dragging a control). */
export function writeRich(id: NodeId, r: RichText, label: string): void {
  const layout = layoutRich(r);
  const attrs: Record<string, string | null> = { ...textAttrs(r, layout), style: cleanStyle(doc.element(id).attrs.style), class: doc.element(id).attrs.class ?? null };
  // Rules from a class can beat presentation attributes: the base font goes inline.
  const base = `font-family:${attrs['font-family']}; font-size:${attrs['font-size']}px${attrs['font-weight'] ? `; font-weight:${attrs['font-weight']}` : ''}${attrs['font-style'] ? `; font-style:${attrs['font-style']}` : ''}; fill:${attrs.fill}; white-space:pre`;
  attrs.style = attrs.style ? `${attrs.style}; ${base}` : base;
  for (const k of ['font-family', 'font-size', 'font-weight', 'font-style', 'fill']) attrs[k] = null;
  history.execute(new ReplaceContentCommand(doc, id, attrs, textChildren(r, layout, () => doc.newId()), label));
}

const isLine = (el: Element) => el.hasAttribute('y') || el.hasAttribute('dy');

/** Rich text for an element made elsewhere (imported plain SVG text), from what is rendered. */
function plainToRich(id: NodeId): RichText {
  const dom = getRenderer()?.domOf(id);
  const el = doc.element(id);
  if (!(dom instanceof SVGTextElement)) return emptyRich(parseFloat(el.attrs.x ?? '0') || 0, parseFloat(el.attrs.y ?? '0') || 0);
  const styleOfNode = (node: Element): RunStyle => {
    const cs = getComputedStyle(node);
    const deco = (node.getAttribute('text-decoration') ?? '') + cs.textDecorationLine;
    return {
      fontFamily: primaryFamily(cs.fontFamily),
      fontSize: Math.round(parseFloat(cs.fontSize) * 100) / 100 || DEFAULT_STYLE.fontSize,
      fontWeight: parseInt(cs.fontWeight, 10) || 400,
      italic: cs.fontStyle === 'italic',
      underline: deco.includes('underline'),
      strike: deco.includes('line-through'),
      fill: cs.fill.startsWith('url') || cs.fill === 'none' ? DEFAULT_STYLE.fill : cssHex(cs.fill),
    };
  };
  const base = styleOfNode(dom);
  const lines: Run[][] = [[]];
  const visit = (node: Node, inherited: RunStyle) => {
    if (node.nodeType === 3) {
      const text = (node.nodeValue ?? '').replace(/\s+/g, ' ');
      if (text) lines[lines.length - 1]!.push({ text, style: diffStyle(inherited, base) });
      return;
    }
    if (!(node instanceof Element) || node.tagName.toLowerCase() === 'title') return;
    if (node !== dom && isLine(node) && lines[lines.length - 1]!.length) lines.push([]);
    const style = node === dom ? base : styleOfNode(node);
    node.childNodes.forEach((c) => visit(c, style));
  };
  visit(dom, base);
  // Trim the outer spaces of each line, as SVG collapses them.
  const cleaned = lines.map((runs) => {
    const out = runs.map((r) => ({ ...r }));
    if (out[0]) out[0].text = out[0].text.replace(/^\s+/, '');
    if (out.length) out[out.length - 1]!.text = out[out.length - 1]!.text.replace(/\s+$/, '');
    return normalizeRuns(out);
  });

  const anchor = getComputedStyle(dom).textAnchor;
  const bbox = dom.getBBox();
  const firstY = dom.getStartPositionOfChar?.(0);
  const x = anchor === 'start' ? parseFloat(el.attrs.x ?? '') || bbox.x : bbox.x;
  const baseline = firstY && dom.getNumberOfChars() > 0 ? firstY.y : parseFloat(el.attrs.y ?? '0') || 0;
  const lh = cleaned.length > 1 && dom.getNumberOfChars() > 0 ? lineHeightOf(dom, cleaned, base) : undefined;
  const r = emptyRich(x, baseline - base.fontSize, base);
  r.paragraphs = cleaned.map((runs): Paragraph => ({
    runs,
    ...(anchor === 'middle' ? { align: 'center' as const } : anchor === 'end' ? { align: 'right' as const } : {}),
    ...(lh ? { lineHeight: lh } : {}),
  }));
  // Keep the first baseline where it was.
  const laid = layoutRich(r);
  if (laid.lines[0]) r.y += baseline - laid.lines[0].baseline;
  return r;
}

/** Spacing between the first two lines of an imported text, as a line height. */
function lineHeightOf(dom: SVGTextElement, lines: Run[][], base: RunStyle): number | undefined {
  const firstLen = lines[0]!.reduce((n, r) => n + r.text.length, 0);
  try {
    const a = dom.getStartPositionOfChar(0).y;
    // Find the first character of the second line by position.
    for (let i = firstLen; i < dom.getNumberOfChars(); i++) {
      const y = dom.getStartPositionOfChar(i).y;
      if (Math.abs(y - a) > 0.01) return Math.round(((y - a) / base.fontSize) * 100) / 100 || LINE_HEIGHT;
    }
  } catch {
    // Characters not laid out (hidden): use the default.
  }
  return undefined;
}

/** The rich text of a <text> element (made from its content the first time). */
export function richOf(id: NodeId): RichText {
  if (session?.id === id && session.el) return readEditor(session.el, session.rich, session.k).rich;
  return parseRich(doc.element(id).attrs[RICH_ATTR]) ?? plainToRich(id);
}

export const isText = (id: NodeId) => doc.has(id) && doc.get(id).kind === 'element' && doc.element(id).tag === 'text';

// ---------- Fonts ----------

/** Download any Google font style the box uses that isn't here yet. */
async function ensureFonts(r: RichText): Promise<void> {
  const combos = new Map<string, RunStyle>();
  const add = (s: RunStyle) => combos.set(`${s.fontFamily}|${s.fontWeight}|${s.italic}`, s);
  add(r.base);
  for (const p of r.paragraphs) for (const run of p.runs) add(styleOf(r, run));
  const slow = setTimeout(() => notify('Downloading the font from Google Fonts…', 'info', 2500), 400);
  const results = await Promise.all([...combos.values()].map(async (s) => ((await ensureFace(s.fontFamily, s.fontWeight, s.italic)) ? null : s.fontFamily)));
  clearTimeout(slow);
  const failed = [...new Set(results.filter((f): f is string => !!f))];
  if (failed.length) notify(`Couldn't download ${failed.join(', ')}. Check your connection; a fallback font is shown.`, 'warning', 6000);
}

/** Families the document uses (for embedding on export). */
function documentFamilies(): Set<string> {
  const out = new Set<string>();
  for (const node of doc.walk()) {
    if (node.kind !== 'element') continue;
    const rich = parseRich(node.attrs[RICH_ATTR]);
    if (rich) {
      out.add(rich.base.fontFamily);
      for (const p of rich.paragraphs) for (const run of p.runs) if (run.style?.fontFamily) out.add(run.style.fontFamily);
    }
    if (node.attrs['font-family']) out.add(primaryFamily(node.attrs['font-family']));
  }
  return out;
}

/** The <style> with the embedded fonts, for the exported file ('' if none). */
export function fontStyleMarkup(): string {
  const css = usedFontCss(documentFamilies());
  return css ? `<style data-sa-fonts="">${css.replace(/</g, '\\3c ')}</style>` : '';
}

// ---------- Editing session ----------

/** The text being typed on the canvas. */
export const textEditing = signal<{ id: NodeId; isNew: boolean } | null>(null);
/** Bumped when the editor's content, selection or box changes (inspector and overlay follow). */
export const editorTick = signal(0);

interface Session {
  id: NodeId;
  isNew: boolean;
  /** Box settings (and content as of the last re-render). */
  rich: RichText;
  k: number;
  el: HTMLElement | null;
  /** Last selection inside the editor (kept while the inspector has the focus). */
  sel: { anchor: DomPoint; focus: DomPoint } | null;
}

let session: Session | null = null;

export const editingSession = () => session;

/** Start typing in a text element (a new one, or an existing one). */
export function startEditing(id: NodeId, isNew: boolean, initial?: RichText): void {
  if (session) finishEditing();
  const rich = initial ?? richOf(id);
  history.begin(isNew ? 'Add text' : 'Edit text');
  session = { id, isNew, rich, k: measureScale(rich), el: null, sel: null };
  textEditing.value = { id, isNew };
  editorTick.value++;
}

/** Hide the drawn text while its editor is on top. */
function setDrawnVisible(id: NodeId, visible: boolean): void {
  const el = getRenderer()?.domOf(id);
  if (el instanceof SVGElement) el.style.visibility = visible ? '' : 'hidden';
}

/** The editor element mounted (or unmounted) by the overlay. */
export function attachEditor(el: HTMLElement | null): void {
  if (!session) return;
  if (session.el && session.el !== el) setDrawnVisible(session.id, true);
  session.el = el;
  if (!el) return;
  render(session.rich);
  setDrawnVisible(session.id, false);
}

function render(r: RichText, positions?: [TextPos, TextPos] | null): void {
  if (!session?.el) return;
  const el = session.el;
  session.rich = r;
  session.k = measureScale(r);
  Object.assign(el.style, boxCss(r, session.k));
  el.innerHTML = toHtml(r, session.k);
  if (positions) {
    const anchor = domPoint(el, positions[0]);
    const focus = domPoint(el, positions[1]);
    session.sel = { anchor, focus };
    if (document.activeElement === el) {
      const s = window.getSelection();
      s?.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
    }
  } else session.sel = null;
  editorTick.value++;
}

/** Remember the selection while it is in the editor. */
export function trackSelection(): void {
  if (!session?.el) return;
  const s = window.getSelection();
  if (!s || !s.anchorNode || !session.el.contains(s.anchorNode) || !s.focusNode || !session.el.contains(s.focusNode)) return;
  session.sel = { anchor: { node: s.anchorNode, offset: s.anchorOffset }, focus: { node: s.focusNode, offset: s.focusOffset } };
  editorTick.value++;
}

/** Current content and selection of the editor, as rich text and positions. */
function readSession(): { rich: RichText; from: TextPos | null; to: TextPos | null } {
  const s = session!;
  const points = s.sel && s.sel.anchor.node.isConnected && s.sel.focus.node.isConnected ? [s.sel.anchor, s.sel.focus] : [];
  const { rich, positions } = readEditor(s.el!, s.rich, s.k, points);
  return { rich, from: positions[0] ?? null, to: positions[1] ?? null };
}

/** After typing: fix up markers and stray markup. */
export function editorInput(): void {
  if (!session?.el) return;
  const el = session.el;
  const loose = Array.from(el.childNodes).some((n) => !(n instanceof HTMLElement && n.classList.contains('rt-p')));
  if (loose || !el.children.length) {
    const s = window.getSelection();
    const points = s?.focusNode && el.contains(s.focusNode) ? [{ node: s.focusNode, offset: s.focusOffset }] : [];
    const { rich, positions } = readEditor(el, session.rich, session.k, points);
    const pos = positions[0] ?? null;
    render(rich, pos ? [pos, pos] : null);
  } else {
    refreshBlocks(el, session.rich, session.k);
  }
  editorTick.value++;
}

export function finishEditing(): void {
  const s = session;
  if (!s) return;
  const rich = s.el ? readEditor(s.el, s.rich, s.k).rich : s.rich;
  setDrawnVisible(s.id, true);
  session = null;
  textEditing.value = null;
  editorTick.value++;
  if (!history.inTransaction) return;
  const empty = !plainText(rich).trim();
  if (!doc.has(s.id)) return history.commit();
  if (empty && s.isNew) return history.rollback();
  if (empty) history.execute(new RemoveCommand(doc, [s.id], 'Delete text'));
  else writeRich(s.id, rich, s.isNew ? 'Add text' : 'Edit text');
  history.commit();
}

/** Escape: keep what was typed. Same as finishing. */
export const cancelEditing = finishEditing;

// ---------- Reading for the inspector ----------

export interface TextState {
  styles: RunStyle[];
  paragraphs: Paragraph[];
  rich: RichText;
  /** Styling applies to selected characters (else to the whole box). */
  partial: boolean;
}

/** What the inspector shows for a text element. */
export function textState(id: NodeId): TextState {
  if (session?.id === id && session.el) {
    const { rich, from, to } = readSession();
    const partial = !!from && !!to && (from.p !== to.p || from.o !== to.o);
    const all = { p: 0, o: 0 };
    const end = { p: rich.paragraphs.length - 1, o: Infinity };
    const [a, b] = from && to ? ordered(from, to) : [all, end];
    const styles = partial ? stylesIn(rich, a, b) : stylesIn(rich, all, { p: end.p, o: Number.MAX_SAFE_INTEGER });
    const paragraphs = from && to ? rich.paragraphs.slice(a.p, b.p + 1) : rich.paragraphs;
    return { styles, paragraphs, rich, partial };
  }
  const rich = richOf(id);
  const styles = stylesIn(rich, { p: 0, o: 0 }, { p: rich.paragraphs.length - 1, o: Number.MAX_SAFE_INTEGER });
  return { styles, paragraphs: rich.paragraphs, rich, partial: false };
}

// ---------- Operations ----------

const needsFont = (patch: Partial<RunStyle>) => patch.fontFamily !== undefined || patch.fontWeight !== undefined || patch.italic !== undefined;

/** Change character styles: the selected characters while typing, else every character of each box. */
export async function applyRunStyle(ids: readonly NodeId[], patch: Partial<RunStyle> | ((s: RunStyle) => Partial<RunStyle>), label: string): Promise<void> {
  const resolve = (s: RunStyle) => (typeof patch === 'function' ? patch(s) : patch);
  if (session?.el && ids.includes(session.id)) {
    const { rich, from, to } = readSession();
    const partial = from && to && (from.p !== to.p || from.o !== to.o);
    const first = stylesIn(rich, from ?? { p: 0, o: 0 }, to ?? { p: 0, o: 0 })[0] ?? rich.base;
    const p = resolve(first);
    let next = partial ? styleRange(rich, from!, to!, p) : styleAll(rich, p);
    if (!partial && p.fontSize !== undefined) next = { ...next, listIndent: next.listIndent * (p.fontSize / rich.base.fontSize) };
    if (needsFont(p)) await ensureFonts(next);
    if (!session?.el) return;
    render(next, from && to ? [from, to] : null);
    return;
  }
  const targets = ids.filter(isText);
  const nexts = targets.map((id) => {
    const rich = richOf(id);
    const p = resolve(rich.base);
    let next = styleAll(rich, p);
    if (p.fontSize !== undefined) next = { ...next, listIndent: next.listIndent * (p.fontSize / rich.base.fontSize) };
    return [id, next, p] as const;
  });
  if (nexts.some(([, , p]) => needsFont(p))) for (const [, next] of nexts) await ensureFonts(next);
  history.transact(label, () => {
    for (const [id, next] of nexts) if (doc.has(id)) writeRich(id, next, label);
  });
}

/** Change paragraph settings: the paragraphs under the caret/selection while typing, else all. */
export function applyParagraph(ids: readonly NodeId[], patch: (p: Paragraph, i: number) => Partial<Paragraph>, label: string): void {
  const change = (rich: RichText, from: number, to: number): RichText => ({
    ...rich,
    paragraphs: rich.paragraphs.map((p, i) => {
      if (i < from || i > to) return p;
      const next = { ...p, ...patch(p, i) };
      for (const key of Object.keys(next) as (keyof Paragraph)[]) if (next[key] === undefined) delete next[key];
      return next;
    }),
  });
  if (session?.el && ids.includes(session.id)) {
    const { rich, from, to } = readSession();
    const [a, b] = from && to ? ordered(from, to) : [{ p: 0, o: 0 }, { p: rich.paragraphs.length - 1, o: 0 }];
    render(change(rich, a.p, b.p), from && to ? [from, to] : null);
    return;
  }
  history.transact(label, () => {
    for (const id of ids.filter(isText)) {
      const rich = richOf(id);
      writeRich(id, change(rich, 0, rich.paragraphs.length - 1), label);
    }
  });
}

/** Change box settings (width, list indent, bullets, numbering). */
export function applyBox(ids: readonly NodeId[], patch: (r: RichText) => Partial<RichText>, label: string): void {
  if (session?.el && ids.includes(session.id)) {
    const { rich, from, to } = readSession();
    render({ ...rich, ...patch(rich) }, from && to ? [from, to] : null);
    return;
  }
  history.transact(label, () => {
    for (const id of ids.filter(isText)) {
      const rich = richOf(id);
      writeRich(id, { ...rich, ...patch(rich) }, label);
    }
  });
}

/** Style at the caret, for keyboard toggles. */
export function editorStyle(): RunStyle | null {
  if (!session?.el) return null;
  const s = window.getSelection();
  const node = s?.anchorNode && session.el.contains(s.anchorNode) ? s.anchorNode : null;
  return node ? computedRunStyle(node, session.el, session.k) : null;
}

/** Re-lay out every rich text box (after fonts arrive for boxes laid out with a fallback). */
export function relayoutAll(label = 'Update text layout'): void {
  const ids = [...doc.walk()].filter((n) => n.kind === 'element' && n.tag === 'text' && n.attrs[RICH_ATTR]).map((n) => n.id);
  if (!ids.length) return;
  history.transact(label, () => ids.forEach((id) => writeRich(id, richOf(id), label)));
}

/** A new text box at a point (user units of `container`). */
export function newRich(x: number, y: number, unit: number): RichText {
  const size = Math.round(24 * unit * 100) / 100;
  return emptyRich(x, y, { fontSize: size, fill: DEFAULT_STYLE.fill });
}
