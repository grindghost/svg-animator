/**
 * The origin of an animation (the point it turns, scales or skews around),
 * as the canvas shows it and the user drags it.
 */
import { signal } from '@preact/signals';
import { defaultAnchor, usesAnchor } from '@/anim/catalog';
import { SetAnimationsCommand } from '@/core/commands';
import { apply, invert, type Point } from '@/core/geometry';
import type { AnimationSpec, NodeId } from '@/core/model';
import { doc, history } from '@/state/editor';
import { parentSpaceBox, parentToCanvas } from './stage';

export type Anchor = { x: number; y: number };

/** The animation open in the inspector: its origin is drawn on the canvas. */
export const editingAnimation = signal<{ nodeId: NodeId; animationId: string } | null>(null);

/** The origin being dragged, for the overlay's label. */
export const anchorDrag = signal<{ at: Point; anchor: Anchor } | null>(null);

export function specOf(nodeId: NodeId, animationId: string): AnimationSpec | null {
  if (!doc.has(nodeId)) return null;
  return doc.animationsOf(nodeId).find((a) => a.id === animationId) ?? null;
}

export const anchorOf = (spec: AnimationSpec): Anchor => spec.anchor ?? defaultAnchor(spec);

/** The 9 points a dragged origin snaps to: corners, side middles, center. */
export const ANCHOR_POINTS: readonly Anchor[] = [0, 0.5, 1].flatMap((y) => [0, 0.5, 1].map((x) => ({ x, y })));

/** Where the open animation's origin sits on the canvas, with its box's corners (null when nothing to show). */
export function anchorOnCanvas(): { nodeId: NodeId; animationId: string; at: Point } | null {
  const editing = editingAnimation.value;
  if (!editing) return null;
  const spec = specOf(editing.nodeId, editing.animationId);
  if (!spec || !usesAnchor(spec)) return null;
  const box = parentSpaceBox(editing.nodeId);
  const m = parentToCanvas(editing.nodeId);
  if (!box || !m) return null;
  const a = anchorOf(spec);
  return { ...editing, at: apply(m, { x: box.x + a.x * box.width, y: box.y + a.y * box.height }) };
}

export function setAnchor(nodeId: NodeId, animationId: string, anchor: Anchor | undefined, label = 'Move origin'): void {
  const list = doc.animationsOf(nodeId).map((a) => {
    if (a.id !== animationId) return a;
    const { anchor: _old, ...rest } = a;
    return anchor ? { ...rest, anchor } : rest;
  });
  history.execute(new SetAnimationsCommand(doc, nodeId, list, label));
}

/**
 * The origin for a canvas point: snapped to the nearest of the 9 box points
 * within `snapPx` screen pixels, otherwise rounded to whole percents.
 */
export function anchorAt(nodeId: NodeId, p: Point, snapPx = 8): Anchor | null {
  const box = parentSpaceBox(nodeId);
  const m = parentToCanvas(nodeId);
  if (!box || !m) return null;
  const local = apply(invert(m), p);
  const fx = box.width ? (local.x - box.x) / box.width : 0.5;
  const fy = box.height ? (local.y - box.y) / box.height : 0.5;
  if (snapPx > 0) {
    for (const s of ANCHOR_POINTS) {
      const at = apply(m, { x: box.x + s.x * box.width, y: box.y + s.y * box.height });
      if (Math.hypot(at.x - p.x, at.y - p.y) <= snapPx) return s;
    }
  }
  const r = (v: number) => Math.min(10, Math.max(-10, Math.round(v * 100) / 100));
  return { x: r(fx), y: r(fy) };
}
