/** Drop shadows as an SVG filter (feDropShadow) owned by each element. */
import { SetAttrsCommand } from '@/core/commands';
import type { NodeId } from '@/core/model';
import { elementToCanvas, localBox } from '@/canvas/stage';
import { doc, history } from '@/state/editor';
import { defOf, insertDef, MANAGED, pruneDef, setDefChildren, uniqueId } from '../defs';

export interface Shadow {
  dx: number;
  dy: number;
  blur: number;
  color: string;
  /** 0…1 */
  opacity: number;
}

export interface ShadowState {
  shadow: Shadow | null;
  /** The element has a filter from the file (replaced if a shadow is added). */
  foreign: boolean;
}

const r = (v: number) => String(Math.round(v * 100) / 100);

export function readShadow(id: NodeId): ShadowState {
  const attr = doc.element(id).attrs.filter;
  const def = defOf(id, 'filter');
  if (!def || def.attrs[MANAGED] !== 'shadow') return { shadow: null, foreign: !!attr && attr !== 'none' };
  const fe = def.children.map((c) => doc.get(c)).find((n) => n.kind === 'element' && n.tag === 'feDropShadow');
  if (!fe || fe.kind !== 'element') return { shadow: null, foreign: true };
  const a = fe.attrs;
  return {
    shadow: {
      dx: parseFloat(a.dx ?? '0') || 0,
      dy: parseFloat(a.dy ?? '0') || 0,
      blur: parseFloat(a.stdDeviation ?? '0') || 0,
      color: a['flood-color'] ?? '#000000',
      opacity: a['flood-opacity'] !== undefined ? Number(a['flood-opacity']) : 1,
    },
    foreign: false,
  };
}

/** A shadow that looks the same at the current zoom: offsets in screen pixels. */
export function defaultShadow(id: NodeId): Shadow {
  const m = elementToCanvas(id);
  const unit = m ? 1 / (Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1) : 1;
  const k = (v: number) => Math.round(v * unit * 10) / 10;
  return { dx: 0, dy: k(4), blur: k(6), color: '#000000', opacity: 0.3 };
}

/** Filter region: relative for normal shapes; in user units when the box is flat (a horizontal line). */
function region(id: NodeId, s: Shadow): Record<string, string> {
  const box = localBox(id);
  if (box && box.width > 1e-6 && box.height > 1e-6) return { x: '-50%', y: '-50%', width: '200%', height: '200%' };
  const pad = s.blur * 3 + Math.abs(s.dx) + Math.abs(s.dy) + 10;
  const b = box ?? { x: 0, y: 0, width: 0, height: 0 };
  return { filterUnits: 'userSpaceOnUse', x: r(b.x - pad), y: r(b.y - pad), width: r(b.width + pad * 2), height: r(b.height + pad * 2) };
}

export function setShadow(ids: readonly NodeId[], next: Shadow | ((current: Shadow) => Shadow) | null, label: string): void {
  history.transact(label, () => {
    for (const id of ids) {
      const current = defOf(id, 'filter');
      const own = current && current.attrs[MANAGED] === 'shadow' ? current : null;
      if (next === null) {
        if (own) {
          history.execute(SetAttrsCommand.one(doc, id, { filter: null }, label));
          pruneDef(own, label);
        }
        continue;
      }
      const base = readShadow(id).shadow ?? defaultShadow(id);
      const s = typeof next === 'function' ? next(base) : next;
      const fe = {
        tag: 'feDropShadow',
        attrs: { dx: r(s.dx), dy: r(s.dy), stdDeviation: r(Math.max(0, s.blur)), 'flood-color': s.color, 'flood-opacity': r(Math.min(1, Math.max(0, s.opacity))) },
      };
      const attrs = { [MANAGED]: 'shadow', 'color-interpolation-filters': 'sRGB', ...region(id, s) };
      if (own) {
        const patch: Record<string, string | null> = { ...attrs };
        for (const key of ['filterUnits', 'x', 'y', 'width', 'height']) if (!(key in attrs)) patch[key] = null;
        history.execute(SetAttrsCommand.one(doc, own.id, patch, label));
        setDefChildren(own, [fe], label);
      } else {
        const filterId = uniqueId('shadow');
        insertDef({ tag: 'filter', attrs: { id: filterId, ...attrs }, children: [fe] }, label);
        history.execute(SetAttrsCommand.one(doc, id, { filter: `url(#${filterId})` }, label));
      }
    }
  });
}
