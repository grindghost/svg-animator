/** Arrange commands on the current selection, as the menu and shortcuts call them. */
import { group, isHidden, modelSpaceOf, moveNodes, reorder, toggleHidden, ungroup, ungroupBlocker, type ArrangeContext, type OrderOp } from '@/core/arrange';
import { multiply, unionRects, type Point } from '@/core/geometry';
import type { NodeId } from '@/core/model';
import { clipOwner } from '@/core/clip';
import { ALIGN_LABELS, alignOffsets, distributeOffsets, type AlignMode } from '@/canvas/align';
import { artboardCanvasRect, translateEach } from '@/canvas/interaction';
import { canvasBox, elementToCanvas, viewport } from '@/canvas/stage';
import { doc, history, notify } from '@/state/editor';
import { isSelectable, keyObject, scope, select, selection } from '@/state/selection';
import { fitTo, view } from '@/state/view';

/** Container space → canvas pixels, falling back to the model for hidden containers. */
function spaceOf(id: NodeId) {
  const live = elementToCanvas(id);
  if (live) return live;
  const root = doc.rootId ? elementToCanvas(doc.rootId) : null;
  return root ? multiply(root, modelSpaceOf(doc, id)) : null;
}

export const arrangeContext: ArrangeContext = { doc, history, isVisual: isSelectable, spaceOf };

const selected = () => selection.value.filter((id) => doc.has(id));

/** Make the canvas look at the group that holds `id`, so the selection agrees with clicks. */
function scopeTo(id: NodeId): void {
  const parent = doc.get(id).parent;
  scope.value = parent && parent !== doc.rootId ? parent : null;
}

export function orderSelection(op: OrderOp): void {
  reorder(arrangeContext, selected(), op);
}

export function groupSelection(): void {
  const ids = selected();
  if (!ids.length) return;
  if (ids.some((id) => clipOwner(doc, id))) {
    notify('Clip shapes can’t be grouped (SVG clips hold shapes only).', 'error');
    return;
  }
  const gid = group(arrangeContext, ids);
  if (!gid) return;
  scopeTo(gid);
  select([gid]);
}

export const canUngroup = () => selected().some((id) => doc.element(id).tag === 'g');

export function ungroupSelection(): void {
  const ids = selected();
  const groups = ids.filter((id) => doc.element(id).tag === 'g');
  if (!groups.length) {
    notify('Select a group to ungroup it.');
    return;
  }
  const { freed, skipped } = ungroup(arrangeContext, groups);
  if (skipped.length) notify(skipped[0]!, 'error');
  const keep = ids.filter((id) => doc.has(id) && !freed.includes(id));
  if (freed[0]) scopeTo(freed[0]);
  select([...keep, ...freed]);
}

export function alignSelection(mode: AlignMode): void {
  const ids = selected().filter((id) => canvasBox(id));
  if (!ids.length) return;
  const boxes = ids.map((id) => canvasBox(id)!);
  // To the master when there is one, otherwise to the artboard.
  const key = keyObject.value;
  const ref = key && ids.includes(key) ? canvasBox(key)! : artboardCanvasRect();
  const offsets = alignOffsets(boxes, ref, mode);
  translateEach(new Map(ids.map((id, i) => [id, offsets[i]!])), ALIGN_LABELS[mode]);
}

export function distributeSelection(axis: 'x' | 'y'): void {
  const ids = selected().filter((id) => canvasBox(id));
  if (ids.length < 3) return;
  const key = keyObject.value;
  const offsets = distributeOffsets(ids.map((id) => canvasBox(id)!), axis, key ? ids.indexOf(key) : -1);
  translateEach(new Map<NodeId, Point>(ids.map((id, i) => [id, offsets[i]!])), axis === 'x' ? 'Distribute horizontally' : 'Distribute vertically');
}

export const allHidden = () => selected().length > 0 && selected().every((id) => isHidden(doc, id));

export function toggleHiddenSelection(): void {
  toggleHidden(arrangeContext, selected());
}

export function zoomToSelection(): void {
  const box = unionRects(selected().flatMap((id) => canvasBox(id) ?? []));
  if (!box) return;
  const v = view.value;
  const user = { x: (box.x - v.panX) / v.zoom, y: (box.y - v.panY) / v.zoom, width: box.width / v.zoom, height: box.height / v.zoom };
  fitTo(viewport(), user, 16);
}

/** Drop from the layers panel: into a group, or before an element. */
export function moveLayers(ids: readonly NodeId[], parentId: NodeId, anchor: NodeId | null): void {
  const moved = moveNodes(arrangeContext, ids, parentId, anchor, ids.length > 1 ? `Move ${ids.length} layers` : 'Move layer');
  if (!moved.length) return;
  scopeTo(moved[0]!);
  select(moved);
}

export { ungroupBlocker };
