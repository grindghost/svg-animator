/**
 * Pathfinder on the selection: the selected shapes (or groups of shapes)
 * become one path. The geometry engine loads on first use.
 */
import { signal } from '@preact/signals';
import { inDocumentOrder, topLevel } from '@/core/arrange';
import type { BooleanOp, Operand, Piece } from '@/core/boolean';
import { InsertCommand, RemoveCommand } from '@/core/commands';
import { invert, multiply } from '@/core/geometry';
import type { ElementNode, NodeId } from '@/core/model';
import { FILLABLE, GEOMETRY_ATTRS, shapePathData } from '@/core/shape-path';
import { elementToCanvas, parentToCanvas } from '@/canvas/stage';
import { doc, history, notify } from '@/state/editor';
import { keyObject, select, selection } from '@/state/selection';

export const BOOLEAN_LABELS: Record<BooleanOp, string> = {
  unite: 'Unite',
  subtract: 'Subtract',
  intersect: 'Intersect',
  exclude: 'Exclude',
};

/** True while the engine loads or runs, to disable the buttons. */
export const pathfinderBusy = signal(false);

/** Fillable shapes of an operand, back to front (a group gives its descendants). */
function shapesOf(id: NodeId): NodeId[] | null {
  const el = doc.element(id);
  if (FILLABLE.has(el.tag)) return shapePathData(el) ? [id] : null;
  if (el.tag !== 'g') return null;
  const out: NodeId[] = [];
  for (const child of el.children) {
    const node = doc.get(child);
    if (node.kind !== 'element') continue;
    const inner = shapesOf(child);
    if (inner) out.push(...inner);
  }
  return out.length ? out : null;
}

/** Top-level selected items in back-to-front order, when every one can take part. */
function operands(): { ids: NodeId[]; shapes: NodeId[][] } | null {
  const ids = inDocumentOrder(doc, topLevel(doc, selection.value.filter((id) => doc.has(id))));
  if (ids.length < 2) return null;
  const shapes = ids.map(shapesOf);
  if (shapes.some((s) => !s)) return null;
  return { ids, shapes: shapes as NodeId[][] };
}

/** Why the pathfinder can't run on the selection, or null when it can. */
export function pathfinderBlocker(): string | null {
  const ids = selection.value.filter((id) => doc.has(id));
  if (ids.length < 2) return 'Select two shapes or more.';
  if (!operands()) return 'The pathfinder works on shapes (rectangles, ellipses, polygons and paths) and groups of shapes.';
  return null;
}

const evenOdd = (el: ElementNode) => el.attrs['fill-rule'] === 'evenodd' || /fill-rule\s*:\s*evenodd/.test(el.attrs.style ?? '');

/** Style of the result: the shape's own attributes over the ones its groups pass down. */
function styleOf(operand: NodeId, shape: NodeId): Record<string, string> {
  const chain: ElementNode[] = [];
  for (let id: NodeId | null = shape; id; id = id === operand ? null : doc.get(id).parent) chain.unshift(doc.element(id));
  const out: Record<string, string> = {};
  for (const el of chain) {
    for (const [k, v] of Object.entries(el.attrs)) {
      if (GEOMETRY_ATTRS.has(k) || k.startsWith('data-sa-')) continue;
      out[k] = v;
    }
  }
  return out;
}

export async function pathfinder(op: BooleanOp): Promise<void> {
  const found = operands();
  if (!found) {
    notify(pathfinderBlocker() ?? 'Nothing to combine.', 'error');
    return;
  }
  const { ids, shapes } = found;
  const front = ids[ids.length - 1]!;
  // The master: subtract cuts the others out of it; the result takes its look.
  const keyId = keyObject.value;
  const keyIndex = keyId ? ids.indexOf(keyId) : -1;
  const space = parentToCanvas(front);
  if (!space) return;
  const toSpace = invert(space);

  const all: Operand[] = shapes.map((list) =>
    list.flatMap((id): Piece[] => {
      const m = elementToCanvas(id);
      if (!m) return [];
      const el = doc.element(id);
      return [{ d: shapePathData(el), matrix: multiply(toSpace, m), evenOdd: evenOdd(el) }];
    }),
  );

  // Subtract takes the first operand as the base: the master, or the back one.
  const ops = keyIndex > 0 ? [all[keyIndex]!, ...all.filter((_, i) => i !== keyIndex)] : all;

  pathfinderBusy.value = true;
  let d = '';
  try {
    const { combine } = await import('@/core/boolean');
    d = combine(op, ops);
  } catch (err) {
    console.error(err);
    notify('The shapes could not be combined.', 'error');
    return;
  } finally {
    pathfinderBusy.value = false;
  }
  if (!d) {
    notify(op === 'intersect' ? 'The shapes don’t overlap.' : 'Nothing is left of the shapes.', 'error');
    return;
  }

  // Illustrator's rule without a master: subtract keeps the back shape's look, the others the front one's.
  const source = keyIndex >= 0 ? keyIndex : op === 'subtract' ? 0 : ids.length - 1;
  const sourceShapes = shapes[source]!;
  const attrs = { ...styleOf(ids[source]!, sourceShapes[sourceShapes.length - 1]!), d };
  const animated = ids.some((id) => [id, ...(shapes[ids.indexOf(id)] ?? [])].some((s) => doc.animationsOf(s).length));

  const parent = doc.get(front).parent!;
  const path: ElementNode = { kind: 'element', id: doc.newId(), tag: 'path', attrs, children: [], parent: null };
  const label = BOOLEAN_LABELS[op];
  history.transact(label, () => {
    history.execute(new InsertCommand(doc, { rootId: path.id, nodes: [path], animations: {}, destinations: [] }, parent, doc.indexOf(front) + 1, label));
    history.execute(new RemoveCommand(doc, ids, label));
  });
  select([path.id]);
  if (animated) notify('The combined shapes had animations: they were removed with them.');
}
