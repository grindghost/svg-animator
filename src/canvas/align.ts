/** Align and distribute: offsets to apply to boxes, all in the same space. */
import type { Point, Rect } from '@/core/geometry';

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

export const ALIGN_LABELS: Record<AlignMode, string> = {
  left: 'Align left',
  hcenter: 'Align horizontal centers',
  right: 'Align right',
  top: 'Align top',
  vcenter: 'Align vertical centers',
  bottom: 'Align bottom',
};

/** Offset moving each box onto `ref`'s edge or center. */
export function alignOffsets(boxes: readonly Rect[], ref: Rect, mode: AlignMode): Point[] {
  return boxes.map((b) => {
    switch (mode) {
      case 'left':
        return { x: ref.x - b.x, y: 0 };
      case 'hcenter':
        return { x: ref.x + ref.width / 2 - (b.x + b.width / 2), y: 0 };
      case 'right':
        return { x: ref.x + ref.width - (b.x + b.width), y: 0 };
      case 'top':
        return { x: 0, y: ref.y - b.y };
      case 'vcenter':
        return { x: 0, y: ref.y + ref.height / 2 - (b.y + b.height / 2) };
      case 'bottom':
        return { x: 0, y: ref.y + ref.height - (b.y + b.height) };
    }
  });
}

/**
 * Equal gaps between boxes along one axis. The first and last boxes (by
 * position) stay put, or the master (`keyIndex`) when there is one. If the boxes overlap too much for gaps, centers are
 * spread evenly instead.
 */
export function distributeOffsets(boxes: readonly Rect[], axis: 'x' | 'y', keyIndex = -1): Point[] {
  const out = spread(boxes, axis);
  // A master stays where it is: everything shifts by what it would have moved.
  const k = out[keyIndex];
  return k ? out.map((o) => ({ x: o.x - k.x, y: o.y - k.y })) : out;
}

function spread(boxes: readonly Rect[], axis: 'x' | 'y'): Point[] {
  const out = boxes.map(() => ({ x: 0, y: 0 }));
  if (boxes.length < 3) return out;
  const pos = (b: Rect) => (axis === 'x' ? b.x : b.y);
  const size = (b: Rect) => (axis === 'x' ? b.width : b.height);
  const order = boxes.map((_, i) => i).sort((i, j) => pos(boxes[i]!) + size(boxes[i]!) / 2 - (pos(boxes[j]!) + size(boxes[j]!) / 2));
  const first = boxes[order[0]!]!;
  const last = boxes[order[order.length - 1]!]!;
  const span = pos(last) + size(last) - pos(first);
  const total = order.reduce((s, i) => s + size(boxes[i]!), 0);
  const gap = (span - total) / (order.length - 1);
  const set = (i: number, target: number) => {
    const d = target - pos(boxes[i]!);
    out[i] = axis === 'x' ? { x: d, y: 0 } : { x: 0, y: d };
  };
  if (gap >= 0) {
    let cursor = pos(first);
    for (const i of order) {
      set(i, cursor);
      cursor += size(boxes[i]!) + gap;
    }
  } else {
    const c0 = pos(first) + size(first) / 2;
    const step = (pos(last) + size(last) / 2 - c0) / (order.length - 1);
    order.forEach((i, k) => set(i, c0 + step * k - size(boxes[i]!) / 2));
  }
  return out;
}
