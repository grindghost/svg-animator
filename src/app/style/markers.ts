/**
 * Line ends (arrowheads and other caps) as SVG markers. Each element gets
 * its own marker per end, colored like its stroke, sized in stroke widths.
 */
import { SetAttrsCommand } from '@/core/commands';
import type { ElementNode, NodeId } from '@/core/model';
import { doc, history } from '@/state/editor';
import { getRenderer } from '@/canvas/stage';
import { toHex } from './color';
import { defOf, insertDef, MANAGED, pruneDef, setDefChildren, uniqueId, type ElSpec } from '../defs';

export type EndShape = 'none' | 'arrow' | 'stealth' | 'open-arrow' | 'circle' | 'circle-open' | 'square' | 'diamond' | 'bar';
export type End = 'start' | 'end';

export const END_SHAPES: { value: EndShape; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'stealth', label: 'Sharp arrow' },
  { value: 'open-arrow', label: 'Open arrow' },
  { value: 'circle', label: 'Dot' },
  { value: 'circle-open', label: 'Ring' },
  { value: 'square', label: 'Square' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'bar', label: 'Bar' },
];

/** Shapes drawn in a 10×10 box pointing right (+x = along the line). */
export function shapeSpec(shape: Exclude<EndShape, 'none'>, color: string): { refX: number; children: ElSpec[] } {
  const filled = (d: string): ElSpec => ({ tag: 'path', attrs: { d, fill: color } });
  const outlined = (tag: string, attrs: Record<string, string>): ElSpec => ({
    tag,
    attrs: { ...attrs, fill: 'none', stroke: color, 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
  });
  switch (shape) {
    case 'arrow':
      return { refX: 8, children: [filled('M0 0L10 5L0 10z')] };
    case 'stealth':
      return { refX: 8, children: [filled('M0 0L10 5L0 10L3 5z')] };
    case 'open-arrow':
      return { refX: 8.5, children: [outlined('path', { d: 'M1.5 1.5L9 5L1.5 8.5' })] };
    case 'circle':
      return { refX: 5, children: [{ tag: 'circle', attrs: { cx: '5', cy: '5', r: '4.5', fill: color } }] };
    case 'circle-open':
      return { refX: 5, children: [outlined('circle', { cx: '5', cy: '5', r: '3.75' })] };
    case 'square':
      return { refX: 5, children: [filled('M1 1h8v8H1z')] };
    case 'diamond':
      return { refX: 5, children: [filled('M5 0L10 5L5 10L0 5z')] };
    case 'bar':
      return { refX: 5, children: [filled('M4 0h2v10H4z')] };
  }
}

const ATTR: Record<End, string> = { start: 'marker-start', end: 'marker-end' };
const MARKABLE = new Set(['path', 'line', 'polyline', 'polygon']);

export const canHaveEnds = (id: NodeId) => MARKABLE.has(doc.element(id).tag);

export interface EndState {
  shape: EndShape;
  /** Marker size in stroke widths (×3 = default). */
  size: number;
  /** A marker from the file the editor didn't make. */
  foreign: boolean;
}

export function readEnd(id: NodeId, end: End): EndState {
  const def = defOf(id, ATTR[end]);
  if (!def) return { shape: 'none', size: 1, foreign: !!doc.element(id).attrs[ATTR[end]] && doc.element(id).attrs[ATTR[end]] !== 'none' };
  const kind = def.attrs[MANAGED] ?? '';
  if (!kind.startsWith('marker:')) return { shape: 'none', size: 1, foreign: true };
  return { shape: kind.slice(7) as EndShape, size: (parseFloat(def.attrs.markerWidth ?? '3') || 3) / 3, foreign: false };
}

function strokeColor(id: NodeId): string {
  const el = getRenderer()?.domOf(id);
  const v = el instanceof Element ? getComputedStyle(el).stroke : doc.element(id).attrs.stroke;
  return v && v !== 'none' && !v.startsWith('url(') ? toHex(v) ?? v : 'context-stroke';
}

function markerAttrs(shape: Exclude<EndShape, 'none'>, size: number, refX: number, id: string): Record<string, string> {
  const s = String(Math.round(size * 3 * 100) / 100);
  return {
    id,
    [MANAGED]: `marker:${shape}`,
    viewBox: '0 0 10 10',
    refX: String(refX),
    refY: '5',
    markerWidth: s,
    markerHeight: s,
    markerUnits: 'strokeWidth',
    orient: 'auto-start-reverse',
    overflow: 'visible',
  };
}

/** Set one end of each element. */
export function setEnd(ids: readonly NodeId[], end: End, shape: EndShape, size: number, label = 'Change line end'): void {
  history.transact(label, () => {
    for (const id of ids) {
      if (!canHaveEnds(id)) continue;
      const current = defOf(id, ATTR[end]);
      const own = current && current.attrs[MANAGED]?.startsWith('marker:') ? current : null;
      if (shape === 'none') {
        history.execute(SetAttrsCommand.one(doc, id, { [ATTR[end]]: null }, label));
        pruneDef(own, label);
        continue;
      }
      const spec = shapeSpec(shape, strokeColor(id));
      if (own && isOnlyUser(own, id)) {
        history.execute(SetAttrsCommand.one(doc, own.id, markerAttrs(shape, size, spec.refX, own.attrs.id!), label));
        setDefChildren(own, spec.children, label);
      } else {
        const markerId = uniqueId('end');
        insertDef({ tag: 'marker', attrs: markerAttrs(shape, size, spec.refX, markerId), children: spec.children }, label);
        history.execute(SetAttrsCommand.one(doc, id, { [ATTR[end]]: `url(#${markerId})` }, label));
      }
    }
  });
}

function isOnlyUser(def: ElementNode, id: NodeId): boolean {
  const ref = `url(#${def.attrs.id})`;
  for (const node of doc.walk()) if (node.kind === 'element' && node.id !== id && Object.values(node.attrs).includes(ref)) return false;
  return true;
}

/** After a stroke color change: recolor the element's own markers. */
export function syncEndColors(ids: readonly NodeId[], label: string): void {
  for (const id of ids) {
    if (!canHaveEnds(id)) continue;
    for (const end of ['start', 'end'] as End[]) {
      const state = readEnd(id, end);
      if (state.shape === 'none' || state.foreign) continue;
      const def = defOf(id, ATTR[end])!;
      setDefChildren(def, shapeSpec(state.shape as Exclude<EndShape, 'none'>, strokeColor(id)).children, label);
    }
  }
}
