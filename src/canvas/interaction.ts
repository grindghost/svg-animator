/**
 * Pointer and wheel handling on the canvas: select, marquee, move, resize,
 * pan and zoom. Every drag that changes the document is one transaction,
 * so it undoes in one step and Escape cancels it.
 */
import { effect, signal } from '@preact/signals';
import { formatTransform, parseTransform, rectContains, rectsIntersect, rotate, translate, unionRects, apply, applyVector, invert, multiplyAll, IDENTITY, type Matrix, type Point, type Rect } from '@/core/geometry';
import { SetAttrsCommand } from '@/core/commands';
import type { NodeId } from '@/core/model';
import { activeTool, doc, history } from '@/state/editor';
import { clearSelection, toggleKeyObject, isSelectable, scope, scopeChildren, scopeLevel, select, selection, selectionSet, toggleSelected } from '@/state/selection';
import { artboardBox, panBy, view, zoomAt } from '@/state/view';
import { canvasBox, elementToCanvas, localBox, nodeAtEvent, parentToCanvas } from './stage';
import { artboardEditing, resizedArtboard, setArtboard } from './artboard';
import { editText, finishPen, penActive, penBackspace, penDown, penHover, placeText, shapeDraw } from './draw';

import { clampRadii, maxRadius, radiusFromPoint, uniformRadii, type Corner, type Radii } from '@/core/corner-radius';
import { roundedShape, setRadii, settleCorners } from './corners';
import { clipOwner } from '@/core/clip';
import { anchorAt, anchorDrag, setAnchor } from './anchor';
import { applyScreenTransform, resizeTransform, rotationAngle, snapBox, snapLines, type Handle } from './transform-ops';

// ---------- State the overlay draws ----------

export const hoverId = signal<NodeId | null>(null);
export const marquee = signal<Rect | null>(null);
export const guides = signal<{ x: number | null; y: number | null }>({ x: null, y: null });
export type GestureKind = 'idle' | 'pan' | 'move' | 'resize' | 'rotate' | 'radius' | 'anchor' | 'marquee' | 'draw';

/** The rotation being dragged, for the overlay's angle label (canvas px). */
export const rotation = signal<{ pivot: Point; angle: number } | null>(null);
export const gesture = signal<GestureKind>('idle');
/** The corner radius being dragged, for the overlay's label (in the rect's units, at a canvas point). */
export const radiusDrag = signal<{ at: Point; r: number } | null>(null);
export const spaceHeld = signal(false);

const DRAG_THRESHOLD = 3;
const SNAP_PX = 6;

const GROUP_TAGS = new Set(['g', 'svg', 'a', 'switch']);

/** Snapshot of the selected elements at gesture start: everything is computed from it, never incrementally. */
interface TransformTarget {
  id: NodeId;
  own: Matrix;
  parentToCanvas: Matrix;
}

function captureTargets(ids: readonly NodeId[]): TransformTarget[] {
  // A child selected with its group moves with the group, not twice.
  const top = ids.filter((id) => !ids.some((other) => other !== id && doc.has(other) && doc.has(id) && doc.contains(other, id)));
  return top.flatMap((id) => {
    const p = parentToCanvas(id);
    return p ? [{ id, own: parseTransform(doc.element(id).attrs.transform), parentToCanvas: p }] : [];
  });
}

/** Apply a canvas-space transform to every target (one merged command per gesture). */
function transformTargets(targets: TransformTarget[], screen: Matrix | ((t: TransformTarget) => Matrix), label: string): void {
  const patches = new Map<NodeId, Record<string, string | null>>();
  for (const t of targets) {
    const m = typeof screen === 'function' ? screen(t) : screen;
    const next = formatTransform(applyScreenTransform(t.own, t.parentToCanvas, m));
    patches.set(t.id, { transform: next || null });
  }
  history.execute(new SetAttrsCommand(doc, patches, label));
}

/**
 * The box handles sit on: a box in some space and the matrix from that space
 * to the canvas. One element gets its own axes (a rotated element gets a
 * rotated frame); several get their screen-aligned union.
 */
export interface SelectionFrame {
  box: Rect;
  toCanvas: Matrix;
}

export function selectionFrame(ids: readonly NodeId[] = selection.value): SelectionFrame | null {
  if (ids.length === 1) {
    const box = localBox(ids[0]!);
    const toCanvas = elementToCanvas(ids[0]!);
    if (box && toCanvas && Math.abs(toCanvas.a * toCanvas.d - toCanvas.b * toCanvas.c) > 1e-12) return { box, toCanvas };
  }
  const box = selectionBox(ids);
  return box ? { box, toCanvas: IDENTITY } : null;
}

/** A point of the frame, in fractions of its box, on the canvas. */
export function framePoint(f: SelectionFrame, fx: number, fy: number): Point {
  return apply(f.toCanvas, { x: f.box.x + f.box.width * fx, y: f.box.y + f.box.height * fy });
}

export function selectionBox(ids: readonly NodeId[] = selection.value): Rect | null {
  return unionRects(ids.flatMap((id) => canvasBox(id) ?? []));
}

/** Screen-space translation of the current selection (nudge, align later). */
export function moveSelection(dx: number, dy: number, label = 'Move'): void {
  const targets = captureTargets(selection.value);
  if (!targets.length) return;
  history.transact(label, () => transformTargets(targets, translate(dx, dy), label));
}

/** Apply one canvas-space transform to the selection (Inspector edits of several elements). */
export function transformSelection(screen: Matrix, label: string): void {
  const targets = captureTargets(selection.value);
  if (targets.length) history.transact(label, () => transformTargets(targets, screen, label));
}

/** Move each element by its own canvas-pixel offset (align, distribute). */
export function translateEach(offsets: ReadonlyMap<NodeId, Point>, label: string): void {
  const targets = captureTargets([...offsets.keys()]).filter((t) => {
    const o = offsets.get(t.id)!;
    return Math.abs(o.x) > 1e-6 || Math.abs(o.y) > 1e-6;
  });
  if (!targets.length) return;
  history.transact(label, () =>
    transformTargets(targets, (t) => translate(offsets.get(t.id)!.x, offsets.get(t.id)!.y), label),
  );
}

/** The root artboard in canvas pixels. */
export function artboardCanvasRect(): Rect {
  const v = view.value;
  const ab = artboardBox();
  return { x: ab.x * v.zoom + v.panX, y: ab.y * v.zoom + v.panY, width: ab.width * v.zoom, height: ab.height * v.zoom };
}

/** Request to open the context menu at a canvas-relative or page position. */
export const contextMenuRequest = signal<{ x: number; y: number; source: 'canvas' | 'layers' } | null>(null);

// ---------- Pointer handling ----------

/** A quick press of Space, released without panning, counts as a tap. */
const SPACE_TAP_MS = 300;

export function installCanvasInteraction(canvas: HTMLElement, options: { onSpaceTap?: () => void } = {}): () => void {
  let cancel: (() => void) | null = null;
  // Space alone: a tap (onSpaceTap), or held to pan. Null when the press can't be a tap.
  let spaceDownAt: number | null = null;

  const local = (e: PointerEvent | WheelEvent | MouseEvent): Point => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  /** Track a drag; `onMove` gets the delta from the start once past the threshold. */
  const drag = (
    start: PointerEvent,
    kind: GestureKind,
    handlers: { begin?: () => void; move: (d: Point, e: PointerEvent) => void; end?: (moved: boolean) => void; abort?: () => void },
    threshold = DRAG_THRESHOLD,
  ) => {
    const origin = { x: start.clientX, y: start.clientY };
    let started = false;
    canvas.setPointerCapture(start.pointerId);

    const onMove = (e: PointerEvent) => {
      const d = { x: e.clientX - origin.x, y: e.clientY - origin.y };
      if (!started) {
        if (Math.hypot(d.x, d.y) < threshold) return;
        started = true;
        gesture.value = kind;
        handlers.begin?.();
      }
      handlers.move(d, e);
    };
    const finish = (aborted: boolean) => {
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      if (canvas.hasPointerCapture(start.pointerId)) canvas.releasePointerCapture(start.pointerId);
      cancel = null;
      gesture.value = 'idle';
      guides.value = { x: null, y: null };
      if (aborted) handlers.abort?.();
      else handlers.end?.(started);
    };
    const onUp = () => finish(false);
    const onCancel = () => finish(true);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    cancel = () => finish(true);
  };

  const startPan = (e: PointerEvent) => {
    let last = { x: 0, y: 0 };
    drag(e, 'pan', {
      move: (d) => {
        panBy(d.x - last.x, d.y - last.y);
        last = d;
      },
    }, 0);
  };

  /** `onClick` runs instead when the pointer comes up without moving. */
  const startMove = (e: PointerEvent, onClick?: () => void) => {
    let targets: TransformTarget[] = [];
    let startBox: Rect | null = null;
    let snap = snapLines([]);
    drag(e, 'move', {
      begin: () => {
        targets = captureTargets(selection.value);
        startBox = selectionBox();
        const others = scopeChildren().filter((id) => !selectionSet.value.has(id));
        snap = snapLines([artboardCanvasRect(), ...others.flatMap((id) => canvasBox(id) ?? [])]);
        history.begin('Move');
      },
      move: (d, ev) => {
        if (!startBox) return;
        let { x: dx, y: dy } = d;
        if (ev.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        if (!(ev.metaKey || ev.ctrlKey)) {
          const s = snapBox({ ...startBox, x: startBox.x + dx, y: startBox.y + dy }, snap, SNAP_PX);
          if (!ev.shiftKey || dy === 0) dx += s.dx;
          if (!ev.shiftKey || dx === 0) dy += s.dy;
          guides.value = { x: s.guideX, y: s.guideY };
        } else guides.value = { x: null, y: null };
        transformTargets(targets, translate(dx, dy), 'Move');
      },
      end: (moved) => {
        if (moved && history.inTransaction) history.commit();
        if (!moved) onClick?.();
      },
      abort: () => {
        if (history.inTransaction) history.rollback();
      },
    });
  };

  /** Cmd/Ctrl on a selected clip shape: what it clips is resized with it (the clip lives in its space). */
  const startResize = (e: PointerEvent, handle: Handle) => {
    let shapes: TransformTarget[] = [];
    let clipped: TransformTarget[] = [];
    let frame: SelectionFrame | null = null;
    let toFrame: Matrix = IDENTITY;
    drag(e, 'resize', {
      begin: () => {
        shapes = captureTargets(selection.value);
        const owners = selection.value.map((id) => clipOwner(doc, id));
        clipped = owners.every(Boolean) ? captureTargets([...new Set(owners as NodeId[])]) : [];
        frame = selectionFrame();
        if (frame) toFrame = invert(frame.toCanvas);
        history.begin('Resize');
      },
      move: (d, ev) => {
        if (!frame) return;
        // Scale along the frame's own axes: the drag measured in frame units.
        const local = applyVector(toFrame, d);
        const s = resizeTransform(frame.box, handle, local, { keepAspect: ev.shiftKey, fromCenter: ev.altKey });
        const m = multiplyAll(frame.toCanvas, s, toFrame);
        const withContent = clipped.length > 0 && (ev.metaKey || ev.ctrlKey);
        // The targets left out go back to where they started.
        transformTargets(withContent ? clipped : shapes, m, 'Resize');
        if (clipped.length) transformTargets(withContent ? shapes : clipped, IDENTITY, 'Resize');
      },
      end: (moved) => {
        if (moved && history.inTransaction) history.commit();
      },
      abort: () => {
        if (history.inTransaction) history.rollback();
      },
    }, 0);
  };

  const startRotate = (e: PointerEvent) => {
    let targets: TransformTarget[] = [];
    let pivot: Point = { x: 0, y: 0 };
    const start = local(e);
    drag(e, 'rotate', {
      begin: () => {
        const frame = selectionFrame();
        if (!frame) return;
        targets = captureTargets(selection.value);
        pivot = framePoint(frame, 0.5, 0.5);
        history.begin('Rotate');
      },
      move: (d, ev) => {
        if (!history.inTransaction) return;
        const angle = rotationAngle(pivot, start, { x: start.x + d.x, y: start.y + d.y }, ev.shiftKey);
        rotation.value = { pivot, angle };
        transformTargets(targets, rotate(angle, pivot.x, pivot.y), 'Rotate');
      },
      end: (moved) => {
        rotation.value = null;
        if (moved && history.inTransaction) history.commit();
      },
      abort: () => {
        rotation.value = null;
        if (history.inTransaction) history.rollback();
      },
    }, 0);
  };

  /**
   * Drag a corner's radius handle: every selected rounded shape takes the
   * same radius. Alt: only this corner of this shape.
   */
  const startRadius = (e: PointerEvent, corner: Corner, id: NodeId) => {
    const grabbed = roundedShape(id);
    const toCanvas = elementToCanvas(id);
    if (!grabbed || !toCanvas) return;
    const toLocal = invert(toCanvas);
    const start = local(e);
    // Round to what one screen pixel is worth in the shape's units.
    const unit = 1 / (Math.hypot(toCanvas.a, toCanvas.b) || 1);
    const step = unit >= 1 ? 1 : unit >= 0.1 ? 0.1 : 0.01;
    let ids: NodeId[] = [];
    let single = e.altKey;
    const label = 'Corner radius';
    const apply1 = (rid: NodeId, radii: Radii) => setRadii(rid, radii, label, false);
    drag(e, 'radius', {
      begin: () => history.begin(label),
      move: (d, ev) => {
        if (!ids.length) {
          single ||= ev.altKey;
          ids = single ? [id] : selection.value.filter((s) => roundedShape(s));
          if (!ids.includes(id)) ids.push(id);
        }
        const p = { x: start.x + d.x, y: start.y + d.y };
        let r = Math.round(radiusFromPoint(grabbed.box, corner, apply(toLocal, p)) / step) * step;
        // Shift: steps of 5 units.
        if (ev.shiftKey) r = Math.round(r / 5) * 5;
        const patches = new Map<NodeId, Record<string, string | null>>();
        for (const rid of ids) {
          const shape = roundedShape(rid);
          if (!shape) continue;
          const radii = single ? { ...grabbed.radii, [corner]: r } : uniformRadii(r);
          const patch = apply1(rid, clampRadii(shape.box, radii));
          if (patch) patches.set(rid, patch);
        }
        if (patches.size) history.execute(new SetAttrsCommand(doc, patches, label));
        radiusDrag.value = { at: p, r: Math.min(r, maxRadius(grabbed.box)) };
      },
      end: (moved) => {
        radiusDrag.value = null;
        if (!moved || !history.inTransaction) return;
        for (const rid of ids) settleCorners(rid, label);
        history.commit();
      },
      abort: () => {
        radiusDrag.value = null;
        if (history.inTransaction) history.rollback();
      },
    }, 0);
  };

  /** Drag an animation's origin; it snaps to the box's corners, side middles and center (Alt: no snapping). */
  const startAnchor = (e: PointerEvent, nodeId: NodeId, animationId: string) => {
    const start = local(e);
    drag(e, 'anchor', {
      begin: () => history.begin('Move origin'),
      move: (d, ev) => {
        const p = { x: start.x + d.x, y: start.y + d.y };
        const a = anchorAt(nodeId, p, ev.altKey ? 0 : 8);
        if (!a) return;
        setAnchor(nodeId, animationId, a);
        anchorDrag.value = { at: p, anchor: a };
      },
      end: (moved) => {
        anchorDrag.value = null;
        if (moved && history.inTransaction) history.commit();
      },
      abort: () => {
        anchorDrag.value = null;
        if (history.inTransaction) history.rollback();
      },
    }, 0);
  };

  const startArtboardResize = (e: PointerEvent, handle: Handle) => {
    const start = artboardBox();
    drag(e, 'resize', {
      begin: () => history.begin('Resize artboard'),
      move: (d, ev) => {
        const z = view.value.zoom;
        setArtboard(resizedArtboard(start, handle, { x: d.x / z, y: d.y / z }, ev.shiftKey, ev.altKey));
      },
      end: (moved) => {
        if (moved && history.inTransaction) history.commit();
      },
      abort: () => {
        if (history.inTransaction) history.rollback();
      },
    }, 0);
  };

  const startMarquee = (e: PointerEvent, additive: boolean) => {
    const base = additive ? [...selection.value] : [];
    const origin = local(e);
    const boxes = new Map(scopeChildren().map((id) => [id, canvasBox(id)]));
    drag(e, 'marquee', {
      move: (d) => {
        const rect = {
          x: Math.min(origin.x, origin.x + d.x),
          y: Math.min(origin.y, origin.y + d.y),
          width: Math.abs(d.x),
          height: Math.abs(d.y),
        };
        marquee.value = rect;
        const hit = [...boxes].filter(([, b]) => b && rectsIntersect(rect, b)).map(([id]) => id);
        select([...base, ...hit.filter((id) => !base.includes(id))]);
      },
      end: (moved) => {
        marquee.value = null;
        if (!moved && !additive) clearSelection();
      },
      abort: () => {
        marquee.value = null;
      },
    });
  };

  const startShape = (e: PointerEvent, tool: 'rect' | 'ellipse' | 'line') => {
    const draw = shapeDraw(tool);
    if (!draw) return;
    const start = local(e);
    const at = (d: Point) => ({ x: start.x + d.x, y: start.y + d.y });
    drag(e, 'draw', {
      begin: () => draw.begin(start),
      move: (d, ev) => draw.move(at(d), ev.shiftKey, ev.altKey),
      end: (moved) => (moved ? draw.end() : draw.click(start)),
      abort: () => draw.abort(),
    });
  };

  const startPen = (e: PointerEvent) => {
    const start = local(e);
    const onDrag = penDown(start);
    if (!onDrag) return;
    drag(e, 'draw', { move: (d) => onDrag({ x: start.x + d.x, y: start.y + d.y }) }, 2);
  };

  /** The <text> element under the pointer, if any. */
  const textAt = (e: MouseEvent): NodeId | null => {
    for (let cur = nodeAtEvent(e); cur; cur = doc.get(cur).parent) {
      const node = doc.get(cur);
      if (node.kind === 'element' && node.tag === 'text') return isSelectable(cur) ? cur : null;
    }
    return null;
  };

  /** Selectable node a click should act on. Cmd/Ctrl reaches the deepest element. */
  const targetOf = (e: MouseEvent): NodeId | null => {
    let hit = nodeAtEvent(e);
    if (hit && doc.get(hit).kind === 'text') hit = doc.get(hit).parent;
    if (!hit) return null;
    if (e.metaKey || e.ctrlKey) {
      for (let cur: NodeId | null = hit; cur; cur = doc.get(cur).parent) if (isSelectable(cur)) return cur;
      return null;
    }
    const level = scopeLevel(hit);
    if (level) return level;
    // Clicked outside the entered group: leave it.
    if (scope.value) {
      scope.value = null;
      return scopeLevel(hit);
    }
    return null;
  };

  const onPointerDown = (e: PointerEvent) => {
    if (cancel) return;
    if (e.button === 1 || spaceHeld.value || activeTool.value === 'hand') {
      e.preventDefault();
      spaceDownAt = null;
      return startPan(e);
    }
    if (e.button !== 0 || doc.isEmpty) return;
    const tool = activeTool.value;
    if (tool === 'rect' || tool === 'ellipse' || tool === 'line') return startShape(e, tool);
    if (tool === 'pen') return startPen(e);
    if (tool === 'text') {
      e.preventDefault(); // keep the focus for the text box
      const text = textAt(e);
      if (text && editText(text)) select([text]);
      else placeText(local(e));
      return;
    }
    if (tool !== 'select') return;

    // Artboard resize mode: its handles resize it, any other click ends the mode.
    if (artboardEditing.value) {
      const abHandle = (e.target as Element | null)?.closest?.('[data-artboard-handle]')?.getAttribute('data-artboard-handle') as Handle | null;
      if (abHandle) return startArtboardResize(e, abHandle);
      artboardEditing.value = false;
    }

    const anchorHit = (e.target as Element | null)?.closest?.('[data-anchor-id]');
    if (anchorHit) return startAnchor(e, anchorHit.getAttribute('data-anchor-id')!, anchorHit.getAttribute('data-anchor-anim')!);
    const handle = (e.target as Element | null)?.closest?.('[data-handle]')?.getAttribute('data-handle') as Handle | null;
    if (handle) return startResize(e, handle);
    // The clip outline drawn by the overlay: picks the clip shape.
    const clipHit = (e.target as Element | null)?.closest?.('[data-clip-id]')?.getAttribute('data-clip-id');
    if (clipHit && doc.has(clipHit)) {
      if (e.shiftKey) toggleSelected(clipHit);
      else if (!selectionSet.value.has(clipHit)) select([clipHit]);
      if (selectionSet.value.has(clipHit)) startMove(e);
      return;
    }
    const radiusDot = (e.target as Element | null)?.closest?.('[data-radius]');
    if (radiusDot) return startRadius(e, radiusDot.getAttribute('data-radius') as Corner, radiusDot.getAttribute('data-radius-id')!);
    if ((e.target as Element | null)?.closest?.('[data-rotate]')) return startRotate(e);

    const target = targetOf(e);
    const p = local(e);
    // A selected clip shape isn't drawn, so nothing hits it: its frame is what moves it.
    const clipBox = !e.shiftKey && selection.value.length && selection.value.every((id) => clipOwner(doc, id)) ? selectionBox() : null;
    if (clipBox && rectContains(clipBox, p)) return startMove(e);
    if (target) {
      // A click on an element of a multi-selection makes it the master (again: no master).
      const wasSelected = selectionSet.value.has(target) && selection.value.length > 1;
      if (e.shiftKey) toggleSelected(target);
      else if (!selectionSet.value.has(target)) select([target]);
      if (selectionSet.value.has(target)) startMove(e, wasSelected && !e.shiftKey ? () => toggleKeyObject(target) : undefined);
      return;
    }
    const box = selectionBox();
    if (box && !e.shiftKey && rectContains(box, p)) return startMove(e);
    startMarquee(e, e.shiftKey);
  };

  const onDoubleClick = (e: MouseEvent) => {
    if (activeTool.value === 'pen') return finishPen();
    if (activeTool.value !== 'select') return;
    // Double-click a text to type in it.
    const text = textAt(e);
    if (text && (selectionSet.value.has(text) || scopeLevel(text) === text)) {
      select([text]);
      editText(text);
      return;
    }
    const level = targetOf(e);
    if (!level || !GROUP_TAGS.has(doc.element(level).tag)) return;
    // Enter the group and select what was under the pointer inside it.
    scope.value = level;
    const inner = scopeLevel(nodeAtEvent(e));
    select(inner ? [inner] : []);
  };

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    if (cancel || doc.isEmpty) return;
    // Right-click on an unselected element selects it first, like a click.
    const target = targetOf(e);
    if (target && !selectionSet.value.has(target)) select([target]);
    else if (!target) {
      const box = selectionBox();
      if (!box || !rectContains(box, local(e))) clearSelection();
    }
    contextMenuRequest.value = { x: e.clientX, y: e.clientY, source: 'canvas' };
  };

  const onHover = (e: PointerEvent) => {
    if (activeTool.value === 'pen') penHover(local(e));
    if (gesture.value !== 'idle' || activeTool.value !== 'select') {
      hoverId.value = null;
      return;
    }
    let hit = nodeAtEvent(e);
    if (hit && doc.get(hit).kind === 'text') hit = doc.get(hit).parent;
    hoverId.value = hit ? (e.metaKey || e.ctrlKey ? hit : scopeLevel(hit)) : null;
  };

  const onWheel = (e: WheelEvent) => {
    spaceDownAt = null;
    e.preventDefault();
    if (doc.isEmpty) return;
    const p = local(e);
    if (e.ctrlKey || e.metaKey) {
      // Pinch on trackpads arrives as ctrl+wheel.
      // Mouse wheels send big steps, trackpads small ones: cap each event.
      const delta = Math.max(-50, Math.min(50, e.deltaY * (e.deltaMode === 1 ? 16 : 1)));
      zoomAt(Math.exp(-delta * 0.008), p.x, p.y);
    } else {
      const k = e.deltaMode === 1 ? 16 : 1;
      panBy(-(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k, -(e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k);
    }
  };

  const isTyping = (t: EventTarget | null) =>
    t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Space' && !isTyping(e.target)) {
      if (!e.repeat) {
        spaceHeld.value = true;
        const modified = e.shiftKey || e.altKey || e.metaKey || e.ctrlKey;
        spaceDownAt = modified || gesture.value !== 'idle' ? null : performance.now();
      }
      e.preventDefault();
    } else if (spaceHeld.value) spaceDownAt = null;
    if (e.key === 'Escape' && cancel) {
      e.stopImmediatePropagation();
      cancel();
      return;
    }
    if (artboardEditing.value && (e.key === 'Escape' || e.key === 'Enter') && !isTyping(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      artboardEditing.value = false;
      return;
    }
    // The pen owns Enter, Escape and Backspace while a path is being drawn.
    if (penActive() && !isTyping(e.target)) {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        finishPen();
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        e.stopImmediatePropagation();
        penBackspace();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopImmediatePropagation();
        penBackspace();
      }
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code !== 'Space') return;
    spaceHeld.value = false;
    const tapped = spaceDownAt !== null && performance.now() - spaceDownAt < SPACE_TAP_MS && !isTyping(e.target);
    spaceDownAt = null;
    if (tapped && options.onSpaceTap) {
      // A focused button would also take Space as a click.
      e.preventDefault();
      options.onSpaceTap();
    }
  };
  const onBlur = () => {
    spaceHeld.value = false;
    spaceDownAt = null;
  };
  const onLeave = () => {
    hoverId.value = null;
    penHover(null);
  };
  // Leaving the pen tool keeps the path drawn so far.
  const stopPenEffect = effect(() => {
    if (activeTool.value !== 'pen') finishPen(false, false);
  });

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onHover);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('dblclick', onDoubleClick);
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  // Capture so Escape cancels a drag before the global shortcut clears the selection.
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return () => {
    stopPenEffect();
    cancel?.();
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onHover);
    canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('dblclick', onDoubleClick);
    canvas.removeEventListener('contextmenu', onContextMenu);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  };
}
