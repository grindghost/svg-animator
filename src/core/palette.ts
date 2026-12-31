/**
 * The document's palette: every color it uses, wherever it is written, and
 * a way to rewrite them all at once.
 *
 * A color can live in a paint attribute (`fill="#f00"`), an inline style
 * (`style="stroke: red"`), a <style> sheet, a gradient stop, a shadow
 * filter, a marker, a rich text box (its JSON model and its tspans), or an
 * imported SMIL animation of a color. Shapes with no fill at all are drawn
 * black: that implicit black is part of the palette too.
 *
 * Each place is a `ColorSource`. Rewriting maps every color token of every
 * source through one function and returns attribute and text patches; the
 * sources keep their original strings, so a slider can always rewrite from
 * the same starting point instead of compounding its own rounding.
 */
import type { Command } from './history';
import type { NodeId, SvgDocument } from './model';
import { distance, formatColor, parseColor, rgbHex, rgbToLch, type Rgba } from './color';
import { parseRich, serializeRich } from '@/text/rich';

/** What a color paints, to filter what an operation touches. */
export type ColorRole = 'fill' | 'stroke' | 'text' | 'gradient' | 'effect';

export const ROLES: readonly { value: ColorRole; label: string }[] = [
  { value: 'fill', label: 'Fills' },
  { value: 'stroke', label: 'Strokes' },
  { value: 'text', label: 'Text' },
  { value: 'gradient', label: 'Gradients' },
  { value: 'effect', label: 'Shadows' },
];

export interface ColorSource {
  nodeId: NodeId;
  /** Attribute name; `#text` for the content of a <style>. */
  field: string;
  kind: 'attr' | 'style' | 'css' | 'rich' | 'implicit';
  /** The string as it was when collected. */
  value: string;
  /** For `attr` and `implicit`: what the whole value paints. */
  role?: ColorRole;
  /** For `style`: the element's tag context, to tell text fills from shape fills. */
  textual?: boolean;
  inMarker?: boolean;
}

/** Maps one color; return the same object (or an equal color) to keep it. */
export type ColorMap = (color: Rgba, role: ColorRole) => Rgba;

/** Properties whose value is (or contains) a color. */
const COLOR_PROPS = new Set([
  'fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color', 'solid-color',
  'background', 'background-color', 'border-color', 'outline-color',
]);

const SMIL_TAGS = new Set(['animate', 'set', 'animateColor']);
const SMIL_VALUE_ATTRS = ['values', 'from', 'to', 'by'];
const TEXT_TAGS = new Set(['text', 'tspan', 'textPath']);
const SHAPE_TAGS = new Set(['rect', 'circle', 'ellipse', 'path', 'polygon', 'polyline', 'text']);
/** Where paint is never shown: clip and mask shapes only cut. */
const NO_PAINT = new Set(['clipPath', 'mask']);
/** Plumbing whose content isn't drawn by itself (a shape there is drawn where it's used). */
const SKIP = new Set(['script', 'metadata', 'title', 'desc']);
const GENERATED = 'data-sa-generated';
const RICH_ATTR = 'data-sa-text';

function roleOf(prop: string, textual: boolean, inMarker: boolean): ColorRole {
  if (prop === 'stop-color') return 'gradient';
  if (prop === 'flood-color' || prop === 'lighting-color') return 'effect';
  if (prop === 'stroke' || inMarker) return 'stroke';
  return textual ? 'text' : 'fill';
}

// ---------- Tokens ----------

const TOKEN = /url\([^)]*\)|#[0-9a-f]{3,8}(?![\w-])|\b(?:rgba?|hsla?)\([^()]*\)|(?<![\w#.-])[a-z]+(?![\w(-])/gi;

/** Map every color token of a value, keeping everything else (and unchanged colors) byte for byte. */
export function mapValue(value: string, fn: (c: Rgba) => Rgba): string {
  return value.replace(TOKEN, (token) => {
    if (/^url\(/i.test(token)) return token;
    const color = parseColor(token);
    if (!color) return token;
    const next = fn(color);
    if (next === color || (rgbHex(next) === rgbHex(color) && Math.abs(next.a - color.a) < 0.0005)) return token;
    return formatColor(next, token);
  });
}

/** Map colors in `prop: value` declarations (inline style or a whole sheet). */
export function mapDeclarations(css: string, fn: (c: Rgba, prop: string) => Rgba): string {
  // Comments can hold anything; leave them alone.
  return css.replace(/(\/\*[\s\S]*?\*\/)|([\w-]+)(\s*:\s*)([^;{}]+)/g, (all, comment, prop: string, colon: string, value: string) => {
    if (comment) return all;
    const p = prop.toLowerCase();
    if (!COLOR_PROPS.has(p)) return all;
    return `${prop}${colon}${mapValue(value, (c) => fn(c, p))}`;
  });
}

function mapRich(json: string, fn: ColorMap): string {
  const rich = parseRich(json);
  if (!rich) return json;
  let changed = false;
  const map = (v: string): string => {
    const next = mapValue(v, (c) => fn(c, 'text'));
    if (next !== v) changed = true;
    return next;
  };
  rich.base.fill = map(rich.base.fill);
  for (const p of rich.paragraphs) for (const run of p.runs) if (run.style?.fill) run.style.fill = map(run.style.fill);
  return changed ? serializeRich(rich) : json;
}

/** The new string of a source after mapping its colors (equal to `value` when nothing changed). */
export function rewrite(source: ColorSource, fn: ColorMap): string {
  switch (source.kind) {
    case 'attr':
      return mapValue(source.value, (c) => fn(c, source.role!));
    case 'implicit': {
      const black: Rgba = { r: 0, g: 0, b: 0, a: 1 };
      const next = fn(black, source.role!);
      return rgbHex(next) === '#000000' && next.a === 1 ? '' : formatColor(next);
    }
    case 'style':
      return mapDeclarations(source.value, (c, prop) => fn(c, roleOf(prop, !!source.textual, !!source.inMarker)));
    case 'css':
      return mapDeclarations(source.value, (c, prop) => fn(c, roleOf(prop, prop === 'color', false)));
    case 'rich':
      return mapRich(source.value, fn);
  }
}

// ---------- Collecting ----------

function declares(style: string | undefined, prop: string): boolean {
  return !!style && new RegExp(`(?:^|;)\\s*${prop}\\s*:`, 'i').test(style);
}

/**
 * Every place a color is written, in document order. With `within`, only
 * what those elements show: their subtrees and the definitions (gradients,
 * filters, markers, patterns) they point to.
 */
export function collectSources(doc: SvgDocument, within?: Iterable<NodeId>): ColorSource[] {
  if (!doc.root) return [];
  const roots = within ? expandScope(doc, within) : [doc.rootId!];
  const sheets = [...doc.walk()].some((n) => n.kind === 'element' && n.tag === 'style' && /fill/i.test(textOf(doc, n.id)));
  const seen = new Set<NodeId>();
  const out: ColorSource[] = [];

  const visit = (id: NodeId, ctx: { textual: boolean; inMarker: boolean; noPaint: boolean; fillSet: boolean }) => {
    if (seen.has(id)) return;
    seen.add(id);
    const node = doc.get(id);
    if (node.kind !== 'element') return;
    if (SKIP.has(node.tag) || GENERATED in node.attrs) return;
    const a = node.attrs;
    const textual = ctx.textual || TEXT_TAGS.has(node.tag);
    const inMarker = ctx.inMarker || node.tag === 'marker';
    const noPaint = ctx.noPaint || NO_PAINT.has(node.tag);
    const fillSet = ctx.fillSet || a.fill !== undefined || declares(a.style, 'fill');

    if (node.tag === 'style') {
      for (const child of node.children) {
        const t = doc.get(child);
        if (t.kind === 'text' && !('data-sa-fonts' in a) && /:/.test(t.text)) out.push({ nodeId: child, field: '#text', kind: 'css', value: t.text });
      }
      return;
    }

    if (!noPaint) {
      for (const [key, value] of Object.entries(a)) {
        if (COLOR_PROPS.has(key) && parseableSomewhere(value)) out.push({ nodeId: id, field: key, kind: 'attr', value, role: roleOf(key, textual, inMarker) });
      }
      if (a.style && /[\w-]\s*:/.test(a.style)) out.push({ nodeId: id, field: 'style', kind: 'style', value: a.style, textual, inMarker });
      if (a[RICH_ATTR]) out.push({ nodeId: id, field: RICH_ATTR, kind: 'rich', value: a[RICH_ATTR] });
      if (SMIL_TAGS.has(node.tag)) {
        const target = (a.attributeName ?? '').trim();
        if (COLOR_PROPS.has(target)) {
          for (const key of SMIL_VALUE_ATTRS) {
            if (a[key] !== undefined) out.push({ nodeId: id, field: key, kind: 'attr', value: a[key]!, role: roleOf(target, textual, inMarker) });
          }
        }
      }
      // Drawn black because nothing says otherwise.
      if (SHAPE_TAGS.has(node.tag) && !fillSet && !sheets) out.push({ nodeId: id, field: 'fill', kind: 'implicit', value: '', role: roleOf('fill', textual, inMarker) });
      if (node.tag === 'stop' && a['stop-color'] === undefined && !declares(a.style, 'stop-color')) {
        out.push({ nodeId: id, field: 'stop-color', kind: 'implicit', value: '', role: 'gradient' });
      }
      if (node.tag === 'feDropShadow' && a['flood-color'] === undefined && !declares(a.style, 'flood-color')) {
        out.push({ nodeId: id, field: 'flood-color', kind: 'implicit', value: '', role: 'effect' });
      }
    }

    const next = { textual, inMarker, noPaint, fillSet };
    for (const child of node.children) visit(child, next);
  };

  for (const root of roots) {
    // A scoped subtree inherits its ancestors' fill.
    let inheritedFill = false;
    let textual = false;
    for (let cur = doc.get(root).parent; cur; cur = doc.get(cur).parent) {
      const el = doc.element(cur);
      if (el.attrs.fill !== undefined || declares(el.attrs.style, 'fill')) inheritedFill = true;
      if (TEXT_TAGS.has(el.tag)) textual = true;
    }
    visit(root, { textual, inMarker: false, noPaint: false, fillSet: inheritedFill });
  }
  return out;
}

function parseableSomewhere(value: string): boolean {
  let found = false;
  mapValue(value, (c) => {
    found = true;
    return c;
  });
  return found;
}

function textOf(doc: SvgDocument, id: NodeId): string {
  let s = '';
  for (const n of doc.walk(id)) if (n.kind === 'text') s += n.text;
  return s;
}

/** The elements themselves plus every definition they (and those definitions) refer to. */
function expandScope(doc: SvgDocument, ids: Iterable<NodeId>): NodeId[] {
  const byAttrId = new Map<string, NodeId>();
  for (const n of doc.walk()) if (n.kind === 'element' && n.attrs.id) byAttrId.set(n.attrs.id, n.id);
  const out: NodeId[] = [];
  const queued = new Set<NodeId>();
  const queue = [...ids].filter((id) => doc.has(id));
  while (queue.length) {
    const id = queue.shift()!;
    if (queued.has(id)) continue;
    queued.add(id);
    out.push(id);
    for (const n of doc.walk(id)) {
      if (n.kind !== 'element') continue;
      for (const [key, value] of Object.entries(n.attrs)) {
        const refs = [...value.matchAll(/url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/g)].map((m) => m[1]!);
        if ((key === 'href' || key === 'xlink:href') && value.startsWith('#')) refs.push(value.slice(1));
        for (const ref of refs) {
          const target = byAttrId.get(ref);
          if (target && !queued.has(target)) queue.push(target);
        }
      }
    }
  }
  // Drop nodes inside another collected subtree (visited with it).
  return out.filter((id) => !out.some((other) => other !== id && doc.contains(other, id)));
}

// ---------- The palette ----------

export interface PaletteEntry {
  /** `#rrggbb`: one swatch per color, whatever its alpha. */
  hex: string;
  color: Rgba;
  /** How many places use it. */
  count: number;
  roles: Partial<Record<ColorRole, number>>;
  /** Nodes that write it (attributes' owners; a <style>'s text node). */
  nodes: Set<NodeId>;
  /** Order of first appearance in the document. */
  order: number;
}

/** One swatch per distinct color, counting each use. `roles` limits what is counted. */
export function buildPalette(sources: readonly ColorSource[], roles?: ReadonlySet<ColorRole>): PaletteEntry[] {
  const map = new Map<string, PaletteEntry>();
  for (const source of sources) {
    // A rich text model mirrors its tspans: rewritten with them, counted once through them.
    if (source.kind === 'rich') continue;
    rewrite(source, (color, role) => {
      if (roles && !roles.has(role)) return color;
      const hex = rgbHex(color);
      let entry = map.get(hex);
      if (!entry) map.set(hex, (entry = { hex, color: { ...color, a: 1 }, count: 0, roles: {}, nodes: new Set(), order: map.size }));
      entry.count++;
      entry.roles[role] = (entry.roles[role] ?? 0) + 1;
      entry.nodes.add(source.nodeId);
      return color;
    });
  }
  return [...map.values()];
}

// ---------- Rewriting ----------

export interface RecolorPatches {
  attrs: Map<NodeId, Record<string, string | null>>;
  texts: Map<NodeId, string>;
}

/**
 * Patches that write `fn` over `sources`. Every source gets an entry, changed
 * or not, so successive rewrites of the same sources (a slider drag) have the
 * same shape and merge into one undo step.
 */
export function recolor(sources: readonly ColorSource[], fn: ColorMap): RecolorPatches {
  const attrs = new Map<NodeId, Record<string, string | null>>();
  const texts = new Map<NodeId, string>();
  for (const source of sources) {
    const next = rewrite(source, fn);
    if (source.kind === 'css') {
      texts.set(source.nodeId, next);
      continue;
    }
    const patch = attrs.get(source.nodeId) ?? {};
    patch[source.field] = source.kind === 'implicit' && next === '' ? null : next;
    attrs.set(source.nodeId, patch);
  }
  return { attrs, texts };
}

/** True if the patches change anything in the document as it is now. */
export function changesAnything(doc: SvgDocument, patches: RecolorPatches): boolean {
  for (const [id, patch] of patches.attrs) {
    if (!doc.has(id)) continue;
    const attrs = doc.element(id).attrs;
    for (const [key, value] of Object.entries(patch)) if ((attrs[key] ?? null) !== value) return true;
  }
  for (const [id, text] of patches.texts) {
    const node = doc.has(id) ? doc.get(id) : null;
    if (node?.kind === 'text' && node.text !== text) return true;
  }
  return false;
}

/** One undoable recolor; successive ones over the same places merge (live drags). */
export class RecolorCommand implements Command {
  private previousAttrs: Map<NodeId, Record<string, string | null>> | null = null;
  private previousTexts: Map<NodeId, string> | null = null;

  constructor(
    private readonly doc: SvgDocument,
    private patches: RecolorPatches,
    readonly label = 'Recolor',
  ) {}

  do(): void {
    const prevAttrs = new Map<NodeId, Record<string, string | null>>();
    const prevTexts = new Map<NodeId, string>();
    for (const [id, patch] of this.patches.attrs) if (this.doc.has(id)) prevAttrs.set(id, this.doc.setAttrs(id, patch));
    for (const [id, text] of this.patches.texts) if (this.doc.has(id)) prevTexts.set(id, this.doc.setText(id, text));
    this.previousAttrs ??= prevAttrs;
    this.previousTexts ??= prevTexts;
  }

  undo(): void {
    for (const [id, text] of this.previousTexts ?? []) if (this.doc.has(id)) this.doc.setText(id, text);
    for (const [id, patch] of this.previousAttrs ?? []) if (this.doc.has(id)) this.doc.setAttrs(id, patch);
  }

  merge(next: Command): boolean {
    if (!(next instanceof RecolorCommand) || next.doc !== this.doc) return false;
    if (!sameShape(this.patches, next.patches)) return false;
    this.patches = next.patches;
    return true;
  }
}

function sameShape(a: RecolorPatches, b: RecolorPatches): boolean {
  if (a.attrs.size !== b.attrs.size || a.texts.size !== b.texts.size) return false;
  for (const [id, patch] of a.attrs) {
    const other = b.attrs.get(id);
    if (!other || Object.keys(patch).sort().join('\0') !== Object.keys(other).sort().join('\0')) return false;
  }
  for (const id of a.texts.keys()) if (!b.texts.has(id)) return false;
  return true;
}

// ---------- Sorting and grouping ----------

export type PaletteSort = 'usage' | 'hue' | 'lightness' | 'saturation' | 'similarity' | 'document';

const GRAY_CHROMA = 0.025;

/** Order swatches for display. `similarity` chains each color to its nearest unvisited neighbor, from the darkest. */
export function sortPalette(entries: readonly PaletteEntry[], by: PaletteSort): PaletteEntry[] {
  const list = [...entries];
  const lch = new Map(list.map((e) => [e.hex, rgbToLch(e.color)]));
  const L = (e: PaletteEntry) => lch.get(e.hex)!;
  switch (by) {
    case 'document':
      return list.sort((a, b) => a.order - b.order);
    case 'usage':
      return list.sort((a, b) => b.count - a.count || a.order - b.order);
    case 'lightness':
      return list.sort((a, b) => L(a).l - L(b).l);
    case 'saturation':
      return list.sort((a, b) => L(b).c - L(a).c || L(a).l - L(b).l);
    case 'hue': {
      const gray = (e: PaletteEntry) => L(e).c < GRAY_CHROMA;
      return list.sort((a, b) => {
        if (gray(a) !== gray(b)) return gray(a) ? 1 : -1;
        if (gray(a)) return L(a).l - L(b).l;
        return L(a).h - L(b).h || L(a).l - L(b).l;
      });
    }
    case 'similarity': {
      if (list.length < 3) return list.sort((a, b) => L(a).l - L(b).l);
      const out: PaletteEntry[] = [];
      const left = new Set(list);
      let cur = list.reduce((d, e) => (L(e).l < L(d).l ? e : d));
      while (left.size) {
        left.delete(cur);
        out.push(cur);
        let best: PaletteEntry | null = null;
        let bestD = Infinity;
        for (const e of left) {
          const d = distance(cur.color, e.color);
          if (d < bestD) [best, bestD] = [e, d];
        }
        if (!best) break;
        cur = best;
      }
      return out;
    }
  }
}

/**
 * Groups of colors closer than `threshold` (OKLab ΔE), each led by its most
 * used color. Returns where each non-leading color goes.
 */
export function similarMerges(entries: readonly PaletteEntry[], threshold: number): Map<string, Rgba> {
  const leaders: PaletteEntry[] = [];
  const moves = new Map<string, Rgba>();
  for (const e of [...entries].sort((a, b) => b.count - a.count || a.order - b.order)) {
    const leader = leaders.find((l) => distance(l.color, e.color) <= threshold);
    if (leader) moves.set(e.hex, leader.color);
    else leaders.push(e);
  }
  return moves;
}
