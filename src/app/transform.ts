/**
 * Inspector Transform section: read and set position, size, scale and
 * rotation. One element is edited in its parent's units through its own
 * transform; several are edited as one box in artboard units.
 */
import { SetAttrsCommand } from '@/core/commands';
import { formatTransform, parseTransform, scaleAround, translate } from '@/core/geometry';
import type { NodeId } from '@/core/model';
import { readProps, writeProp, type TransformKey, type TransformProps } from '@/core/transform-props';
import { selectionBox, transformSelection } from '@/canvas/interaction';
import { localBox } from '@/canvas/stage';
import { doc, history } from '@/state/editor';
import { view } from '@/state/view';

export type SelectionProps = { single: true; props: TransformProps } | { single: false; props: Pick<TransformProps, 'x' | 'y' | 'width' | 'height'> };

const LABELS: Record<TransformKey, string> = {
  x: 'Move',
  y: 'Move',
  width: 'Resize',
  height: 'Resize',
  scaleX: 'Scale',
  scaleY: 'Scale',
  rotation: 'Rotate',
};

export function selectionProps(ids: readonly NodeId[]): SelectionProps | null {
  if (ids.length === 1) {
    const box = localBox(ids[0]!);
    if (!box) return null;
    return { single: true, props: readProps(parseTransform(doc.element(ids[0]!).attrs.transform), box) };
  }
  const box = selectionBox(ids);
  if (!box) return null;
  const v = view.value;
  return { single: false, props: { x: (box.x - v.panX) / v.zoom, y: (box.y - v.panY) / v.zoom, width: box.width / v.zoom, height: box.height / v.zoom } };
}

export function setSelectionProp(ids: readonly NodeId[], key: TransformKey, value: number): void {
  const label = LABELS[key];
  if (ids.length === 1) {
    const id = ids[0]!;
    const box = localBox(id);
    if (!box) return;
    const next = writeProp(parseTransform(doc.element(id).attrs.transform), box, key, value);
    if (next) history.execute(SetAttrsCommand.one(doc, id, { transform: formatTransform(next) || null }, label));
    return;
  }
  const current = selectionProps(ids);
  const box = selectionBox(ids);
  if (!current || !box) return;
  const zoom = view.value.zoom;
  const props = current.props;
  switch (key) {
    case 'x':
      return transformSelection(translate((value - props.x) * zoom, 0), label);
    case 'y':
      return transformSelection(translate(0, (value - props.y) * zoom), label);
    case 'width':
      if (props.width > 1e-9 && value > 0) transformSelection(scaleAround(value / props.width, 1, { x: box.x, y: box.y }), label);
      return;
    case 'height':
      if (props.height > 1e-9 && value > 0) transformSelection(scaleAround(1, value / props.height, { x: box.x, y: box.y }), label);
      return;
  }
}
