/**
 * Rounded corners of the elements on the canvas: a <rect> (one radius for
 * all four corners) or a path made from one with its own radius per corner
 * (see core/corner-radius). An element switches between the two when its
 * corners stop or start being alike, keeping its id, place, style and
 * animations.
 */
import type { Command } from '@/core/history';
import { CORNERS_ATTR, cornerPathAttrs, readCornerPath, readRadius, sameRadii, uniformRadii, type Radii } from '@/core/corner-radius';
import type { Rect } from '@/core/geometry';
import type { ElementNode, NodeId, Subtree } from '@/core/model';
import { doc, history } from '@/state/editor';
import { selection } from '@/state/selection';
import { localBox } from './stage';

export interface RoundedShape {
  kind: 'rect' | 'path';
  /** In the element's own units. */
  box: Rect;
  radii: Radii;
}

/** The rounded-corner geometry of `id`, or null when it has none to edit. */
export function roundedShape(id: NodeId): RoundedShape | null {
  if (!doc.has(id)) return null;
  const node = doc.get(id);
  if (node.kind !== 'element') return null;
  if (node.tag === 'rect') {
    const box = localBox(id);
    return box ? { kind: 'rect', box, radii: uniformRadii(readRadius(node.attrs, box).rx) } : null;
  }
  const path = readCornerPath(node);
  return path ? { kind: 'path', ...path } : null;
}

const fmt = (v: number) => String(Math.round(v * 100) / 100);
const GEOMETRY = ['x', 'y', 'width', 'height', 'rx', 'ry', 'd', CORNERS_ATTR];

/** Swap an element for another version of itself (same id and place); the selection survives undo and redo. */
class ReshapeCommand implements Command {
  constructor(
    private readonly id: NodeId,
    private next: Subtree,
    readonly label: string,
  ) {}

  private swap(): void {
    const kept = selection.value;
    const node = doc.get(this.id);
    const parent = node.parent!;
    const index = doc.indexOf(this.id);
    const { subtree } = doc.remove(this.id);
    doc.insert(this.next, parent, index);
    this.next = subtree;
    selection.value = kept.filter((s) => doc.has(s));
  }

  do(): void {
    this.swap();
  }

  undo(): void {
    this.swap();
  }
}

function reshape(id: NodeId, tag: string, geometry: Record<string, string>, label: string): void {
  const subtree = doc.extract(id);
  const root = subtree.nodes.find((n) => n.id === id) as ElementNode;
  const attrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(root.attrs)) if (!GEOMETRY.includes(k)) attrs[k] = v;
  root.tag = tag;
  root.attrs = { ...geometry, ...attrs };
  history.execute(new ReshapeCommand(id, subtree, label));
}

/**
 * Attribute changes that give `shape` these radii, or null when the element
 * has to change kind (see `setRadii`).
 */
function radiiPatch(shape: RoundedShape, radii: Radii): Record<string, string | null> | null {
  if (shape.kind === 'rect') {
    if (!sameRadii(radii)) return null;
    return radii.nw > 0 ? { rx: fmt(radii.nw), ry: null } : { rx: null, ry: null };
  }
  return cornerPathAttrs(shape.box, radii);
}

/**
 * Give `id` these radii: a rect turns into a path when its corners differ,
 * and a path back into a rect when they are alike again (with `settle`,
 * at the end of a gesture, so a drag keeps editing the same kind).
 */
export function setRadii(id: NodeId, radii: Radii, label: string, settle = true): Record<string, string | null> | null {
  const shape = roundedShape(id);
  if (!shape) return null;
  if (settle && shape.kind === 'path' && sameRadii(radii)) {
    const { x, y, width, height } = shape.box;
    const r = Math.min(radii.nw, width / 2, height / 2);
    reshape(id, 'rect', { x: fmt(x), y: fmt(y), width: fmt(width), height: fmt(height), ...(r > 0 ? { rx: fmt(r) } : {}) }, label);
    return null;
  }
  const patch = radiiPatch(shape, radii);
  if (patch) return patch;
  reshape(id, 'path', cornerPathAttrs(shape.box, radii), label);
  return null;
}

/** Turn a path with four equal corners back into a rect (end of a corner drag). */
export function settleCorners(id: NodeId, label: string): void {
  const shape = roundedShape(id);
  if (shape?.kind === 'path' && sameRadii(shape.radii)) setRadii(id, shape.radii, label);
}
