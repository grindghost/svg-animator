/**
 * Linear and radial gradients for fill and stroke. Each element gets its own
 * gradient (copied on first edit if it shared one from the file), described
 * by an angle and color stops relative to the element's box.
 */
import { SetAttrsCommand } from '@/core/commands';
import type { ElementNode, NodeId } from '@/core/model';
import { doc, history } from '@/state/editor';
import { byAttrId, defOf, insertDef, MANAGED, pruneDef, refOf, setDefChildren, uniqueId, usersOf } from '../defs';
import { toHex } from './color';

export type PaintProp = 'fill' | 'stroke';

export interface GradientStop {
  /** 0…1 */
  offset: number;
  color: string;
  /** 0…1 */
  opacity: number;
}

export interface Gradient {
  type: 'linear' | 'radial';
  /** Linear direction in degrees: 0 = left → right, 90 = top → bottom. */
  angle: number;
  stops: GradientStop[];
}

const pct = (v: string | undefined, fallback: number): number => {
  if (v === undefined) return fallback;
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return fallback;
  return v.trim().endsWith('%') ? n / 100 : n;
};

function styleValue(el: ElementNode, prop: string): string | undefined {
  const m = el.attrs.style?.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`));
  return m ? m[1]!.trim() : el.attrs[prop];
}

/** Stops of a gradient, following `href` to the gradient that defines them. */
function stopsOf(def: ElementNode, depth = 0): GradientStop[] {
  const stops = def.children
    .map((c) => doc.get(c))
    .filter((n): n is ElementNode => n.kind === 'element' && n.tag === 'stop')
    .map((s) => ({
      offset: Math.min(1, Math.max(0, pct(s.attrs.offset, 0))),
      color: toHex(styleValue(s, 'stop-color') ?? '#000000') ?? '#000000',
      opacity: Number(styleValue(s, 'stop-opacity') ?? 1),
    }));
  if (stops.length || depth > 5) return stops;
  const href = def.attrs.href ?? def.attrs['xlink:href'];
  const parent = href?.startsWith('#') ? byAttrId(href.slice(1)) : null;
  return parent ? stopsOf(parent, depth + 1) : [];
}

/** Read a gradient definition into editable settings. */
export function readGradient(def: ElementNode): Gradient | null {
  if (def.tag !== 'linearGradient' && def.tag !== 'radialGradient') return null;
  const stops = stopsOf(def);
  if (def.tag === 'radialGradient') return { type: 'radial', angle: 90, stops };
  let angle = Number(def.attrs['data-sa-angle']);
  if (!Number.isFinite(angle)) {
    const x1 = pct(def.attrs.x1, 0);
    const y1 = pct(def.attrs.y1, 0);
    const x2 = pct(def.attrs.x2, 1);
    const y2 = pct(def.attrs.y2, 0);
    angle = Math.round((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI);
  }
  return { type: 'linear', angle, stops };
}

export type Paint = { kind: 'none' } | { kind: 'solid'; color: string } | { kind: 'gradient'; gradient: Gradient } | { kind: 'other' };

/** What an element is painted with, from its own attributes/style. */
export function readPaint(id: NodeId, prop: PaintProp, computedValue: string): Paint {
  const ref = refOf(styleValue(doc.element(id), prop)) ?? refOf(computedValue);
  if (ref) {
    const def = byAttrId(ref);
    const g = def ? readGradient(def) : null;
    return g ? { kind: 'gradient', gradient: g } : { kind: 'other' };
  }
  const hex = toHex(computedValue);
  return hex ? { kind: 'solid', color: hex } : { kind: 'none' };
}

const r = (v: number) => String(Math.round(v * 10000) / 10000);

/** Endpoints of a linear gradient across the box for an angle. */
export function linearPoints(angle: number): { x1: string; y1: string; x2: string; y2: string } {
  const a = (angle * Math.PI) / 180;
  const cx = Math.cos(a) / 2;
  const cy = Math.sin(a) / 2;
  return { x1: r(0.5 - cx), y1: r(0.5 - cy), x2: r(0.5 + cx), y2: r(0.5 + cy) };
}

function gradientSpec(g: Gradient, id: string) {
  const sorted = [...g.stops].sort((a, b) => a.offset - b.offset);
  const attrs: Record<string, string> =
    g.type === 'linear'
      ? { id, [MANAGED]: 'gradient', 'data-sa-angle': String(Math.round(g.angle * 10) / 10), gradientUnits: 'objectBoundingBox', ...linearPoints(g.angle) }
      : { id, [MANAGED]: 'gradient', gradientUnits: 'objectBoundingBox', cx: '0.5', cy: '0.5', r: '0.5' };
  const children = sorted.map((s) => ({
    tag: 'stop',
    attrs: { offset: r(s.offset), 'stop-color': s.color, ...(s.opacity < 1 ? { 'stop-opacity': r(s.opacity) } : {}) },
  }));
  return { tag: g.type === 'linear' ? 'linearGradient' : 'radialGradient', attrs, children };
}

/** Paint each element with its own copy of gradient `g`. */
export function setGradient(ids: readonly NodeId[], prop: PaintProp, g: Gradient, label: string): void {
  history.transact(label, () => {
    for (const id of ids) {
      const current = defOf(id, prop);
      const ownable = current && current.attrs[MANAGED] === 'gradient' && usersOf(current.attrs.id!, id).length === 0;
      const tag = g.type === 'linear' ? 'linearGradient' : 'radialGradient';
      if (ownable && current.tag === tag) {
        const spec = gradientSpec(g, current.attrs.id!);
        const patch: Record<string, string | null> = { ...spec.attrs };
        for (const key of Object.keys(current.attrs)) if (!(key in spec.attrs)) patch[key] = null;
        history.execute(SetAttrsCommand.one(doc, current.id, patch, label));
        setDefChildren(current, spec.children, label);
        continue;
      }
      const gradId = uniqueId('gradient');
      insertDef(gradientSpec(g, gradId), label);
      setPaintAttr(id, prop, `url(#${gradId})`, label);
      if (ownable) pruneDef(current, label);
    }
  });
}

/** Set fill/stroke as an attribute, dropping the same property from inline style. */
export function setPaintAttr(id: NodeId, prop: string, value: string | null, label: string): void {
  const attrs = doc.element(id).attrs;
  const patch: Record<string, string | null> = { [prop]: value };
  if (attrs.style) {
    const kept = attrs.style
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d && d.split(':')[0]!.trim().toLowerCase() !== prop);
    const style = kept.join('; ');
    if (style !== attrs.style) patch.style = style || null;
  }
  history.execute(SetAttrsCommand.one(doc, id, patch, label));
}

/** Solid color or none: drop the element's own gradient if nothing else uses it. */
export function setSolid(ids: readonly NodeId[], prop: PaintProp, value: string, label: string): void {
  history.transact(label, () => {
    for (const id of ids) {
      const current = defOf(id, prop);
      setPaintAttr(id, prop, value, label);
      pruneDef(current, label);
    }
  });
}

/** CSS preview of a gradient (for the editor bar and swatches). */
export function gradientCss(g: Gradient, forceLinear = false): string {
  const stops = [...g.stops]
    .sort((a, b) => a.offset - b.offset)
    .map((s) => {
      const hex = s.color;
      const alpha = Math.round(Math.min(1, Math.max(0, s.opacity)) * 255).toString(16).padStart(2, '0');
      return `${hex}${alpha} ${Math.round(s.offset * 1000) / 10}%`;
    })
    .join(', ');
  if (g.type === 'radial' && !forceLinear) return `radial-gradient(circle, ${stops})`;
  // CSS angles start at "to top"; ours at "to the right".
  return `linear-gradient(${forceLinear ? 90 : g.angle + 90}deg, ${stops})`;
}
