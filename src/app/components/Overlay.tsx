import { doc, docVersion } from '@/state/editor';
import { keyObject, scope, selection } from '@/state/selection';
import { view } from '@/state/view';
import { framePoint, gesture, guides, hoverId, marquee, radiusDrag, rotation, selectionFrame } from '@/canvas/interaction';
import { canvasQuad, elementToCanvas, localBox } from '@/canvas/stage';
import { CORNERS, radiusHandle, readRadius } from '@/core/corner-radius';
import { clipOwner, clipShapesOf } from '@/core/clip';
import { shapePathData } from '@/core/shape-path';
import { apply } from '@/core/geometry';
import { penOverlay, textEditing } from '@/canvas/draw';
import { artboardEditing } from '@/canvas/artboard';
import { artboardCanvasRect } from '@/canvas/interaction';
import { artboardBox } from '@/state/view';
import { HANDLE_POS, HANDLES, type Handle } from '@/canvas/transform-ops';
import type { Point } from '@/core/geometry';
import type { NodeId } from '@/core/model';
import { cursor, gestureCursor, type CursorKind } from '../cursors';
import { anchorDrag, anchorOnCanvas } from '@/canvas/anchor';
import { playing } from '../animation';

const poly = (pts: Point[]) => pts.map((p) => `${p.x},${p.y}`).join(' ');
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Direction each handle points, from the frame's own x axis (clockwise). */
const HANDLE_DIR: Record<Handle, number> = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
const CORNER_HANDLES: Handle[] = ['nw', 'ne', 'se', 'sw'];
const isCorner = (h: Handle) => h.length === 2;

/** Cursor for a handle on a frame turned by `angle`; also kept on the canvas while dragging it. */
function handleCursor(h: Handle, angle: number, kind: CursorKind = isCorner(h) ? 'corner' : 'side') {
  const dir = angle + HANDLE_DIR[h];
  return {
    style: { cursor: cursor(kind, dir) },
    onPointerDown: () => {
      gestureCursor.value = { kind, angle: dir };
    },
  };
}

/**
 * Editor UI drawn above the artboard, in canvas pixels: hover outline,
 * selection outlines, transform handles, marquee and snap guides.
 * It never lives inside the document.
 */
/** Round-corner handles of a single selected rect, in canvas px (none when it is too small on screen). */
function radiusHandles(id: NodeId): { id: NodeId; corner: (typeof CORNERS)[number]; at: Point }[] {
  if (!doc.has(id) || doc.element(id).tag !== 'rect') return [];
  const m = elementToCanvas(id);
  const box = localBox(id);
  if (!m || !box) return [];
  const sx = Math.hypot(m.a, m.b);
  const sy = Math.hypot(m.c, m.d);
  if (box.width * sx < 40 || box.height * sy < 40) return [];
  const { rx } = readRadius(doc.element(id).attrs, box);
  const min = 12 / Math.min(sx, sy);
  return CORNERS.map((corner) => ({ id, corner, at: apply(m, radiusHandle(box, corner, rx, min)) }));
}

/**
 * Outlines of the clip shapes tied to the selection: those of a selected
 * clipped element (dashed), or a selected clip shape itself.
 */
function clipOutlines(ids: readonly NodeId[]): { id: NodeId; d: string | null; m: string; quad: Point[] | null; own: boolean }[] {
  const shapes = new Map<NodeId, boolean>();
  for (const id of ids) {
    if (!doc.has(id)) continue;
    if (clipOwner(doc, id)) shapes.set(id, true);
    for (const s of clipShapesOf(doc, id)) if (!shapes.has(s)) shapes.set(s, false);
  }
  return [...shapes].flatMap(([id, own]) => {
    const m = elementToCanvas(id);
    if (!m) return [];
    const d = shapePathData(doc.element(id));
    return [{ id, own, d: d || null, m: `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`, quad: d ? null : canvasQuad(id) }];
  });
}

/** A pill centered on the group's origin, its text centered inside. */
function SizeLabel({ text }: { text: string }) {
  const width = Math.max(36, text.length * 6.6 + 14);
  return (
    <>
      <rect x={-width / 2} y={-9} width={width} height={18} rx={4} />
      <text text-anchor="middle">
        {text}
      </text>
    </>
  );
}

export function Overlay({ width, height }: { width: number; height: number }) {
  // Subscribe to everything that moves what we draw.
  docVersion.value;
  view.value;
  const ids = selection.value;
  const kind = gesture.value;
  const hover = hoverId.value;
  const rect = marquee.value;
  const guide = guides.value;
  const pen = penOverlay.value;
  const turning = rotation.value;
  const editingArtboard = artboardEditing.value;

  if (editingArtboard) {
    const ab = artboardCanvasRect();
    const size = artboardBox();
    return (
      <svg class="overlay" width={width} height={height} aria-hidden="true">
        <rect class="ov-artboard" x={ab.x} y={ab.y} width={ab.width} height={ab.height} />
        {HANDLES.map((h) => {
          const [fx, fy] = HANDLE_POS[h];
          return (
            <rect
              key={h}
              class="ov-handle"
              data-artboard-handle={h}
              {...handleCursor(h, 0)}
              x={ab.x + ab.width * fx - 5}
              y={ab.y + ab.height * fy - 5}
              width={10}
              height={10}
            />
          );
        })}
        <g class="ov-size" transform={`translate(${ab.x + ab.width / 2} ${ab.y + ab.height + 20})`}>
          <SizeLabel text={`${round(size.width)} × ${round(size.height)}`} />
        </g>
      </svg>
    );
  }

  const frame = ids.length && !textEditing.value ? selectionFrame(ids) : null;
  const quads = ids.map((id) => canvasQuad(id)).filter((q): q is Point[] => !!q);
  const hoverQuad = hover && !ids.includes(hover) ? canvasQuad(hover) : null;
  const key = keyObject.value;
  const keyQuad = key ? canvasQuad(key) : null;
  const zoom = view.value.zoom;
  const showHandles = !!frame && kind !== 'move' && kind !== 'marquee' && kind !== 'rotate' && kind !== 'anchor';
  // The origin of the animation open in the inspector (not while it plays: the shape is elsewhere).
  const origin = !playing.value && (kind === 'idle' || kind === 'anchor') && !textEditing.value ? anchorOnCanvas() : null;
  const originDrag = anchorDrag.value;
  // Frame corners (nw, ne, se, sw), center, on-screen side lengths and angle.
  const corners = frame ? [framePoint(frame, 0, 0), framePoint(frame, 1, 0), framePoint(frame, 1, 1), framePoint(frame, 0, 1)] : null;
  const center = frame ? framePoint(frame, 0.5, 0.5) : null;
  const frameW = corners ? dist(corners[0]!, corners[1]!) : 0;
  const frameH = corners ? dist(corners[0]!, corners[3]!) : 0;
  const angle = corners ? (Math.atan2(corners[1]!.y - corners[0]!.y, corners[1]!.x - corners[0]!.x) * 180) / Math.PI : 0;

  return (
    <svg class="overlay" width={width} height={height} aria-hidden="true">
      {hoverQuad && <polygon class="ov-hover" points={poly(hoverQuad)} />}
      {quads.length > 1 && quads.map((q, i) => <polygon key={i} class="ov-item" points={poly(q)} />)}
      {kind !== 'move' &&
        clipOutlines([...ids, ...(hover ? [hover] : []), ...(scope.value ? [scope.value] : [])]).map(({ id, d, m, quad, own }) => {
          const cls = `ov-clip${own ? ' is-own' : ''}`;
          // A wide invisible stroke along the outline: the way to pick the clip on the canvas.
          return d ? (
            <g key={`clip${id}`}>
              <path class={cls} d={d} transform={m} />
              <path class="ov-clip-hit" data-clip-id={id} d={d} transform={m} />
            </g>
          ) : quad ? (
            <g key={`clip${id}`}>
              <polygon class={cls} points={poly(quad)} />
              <polygon class="ov-clip-hit" data-clip-id={id} points={poly(quad)} />
            </g>
          ) : null;
        })}
      {frame && <polygon class="ov-box" points={poly(corners!)} />}
      {showHandles &&
        // Rotate zones just outside each corner, under the resize handles.
        corners!.map((c, i) => {
          const len = dist(c, center!) || 1;
          return (
            <circle
              key={`r${i}`}
              class="ov-rotate"
              data-rotate=""
              {...handleCursor(CORNER_HANDLES[i]!, angle, 'rotate')}
              cx={c.x + ((c.x - center!.x) / len) * 10}
              cy={c.y + ((c.y - center!.y) / len) * 10}
              r={11}
            />
          );
        })}
      {key && keyQuad && <polygon class="ov-key" points={poly(keyQuad)} />}
      {(showHandles || kind === 'radius') &&
        ids.flatMap(radiusHandles).map(({ id, corner, at }) => (
          <circle key={`c${id}${corner}`} class="ov-radius" data-radius={corner} data-radius-id={id} cx={at.x} cy={at.y} r={4} />
        ))}
      {radiusDrag.value && (
        <g class="ov-size" transform={`translate(${radiusDrag.value.at.x + 34} ${radiusDrag.value.at.y + 22})`}>
          <SizeLabel text={`Radius ${round(radiusDrag.value.r)}`} />
        </g>
      )}
      {showHandles &&
        kind !== 'radius' &&
        HANDLES.map((h: Handle) => {
          const [fx, fy] = HANDLE_POS[h];
          // A flat shape only resizes along its length.
          if (frameH < 1 && fy !== 0.5) return null;
          if (frameW < 1 && fx !== 0.5) return null;
          if (frameH < 1 && frameW < 1) return null;
          // Skip edge handles on boxes too small to grab them apart.
          if (frameH >= 1 && frameW >= 1 && ((fx === 0.5 && frameW < 24) || (fy === 0.5 && frameH < 24))) return null;
          const at = framePoint(frame!, fx, fy);
          return (
            <rect
              key={h}
              class="ov-handle"
              data-handle={h}
              x={-4}
              y={-4}
              width={8}
              height={8}
              transform={`translate(${at.x} ${at.y}) rotate(${angle})`}
              {...handleCursor(h, angle)}
            />
          );
        })}
      {turning && (
        <g class="ov-size" transform={`translate(${turning.pivot.x} ${turning.pivot.y})`}>
          <SizeLabel text={`${Math.round(turning.angle)}°`} />
        </g>
      )}
      {frame && kind !== 'marquee' && kind !== 'rotate' && (
        <g class="ov-size" transform={`translate(${center!.x} ${Math.max(...corners!.map((c) => c.y)) + 18})`}>
          <SizeLabel text={`${round(frameW / zoom)} × ${round(frameH / zoom)}`} />
        </g>
      )}
      {origin && (
        <g class="ov-anchor" data-anchor-id={origin.nodeId} data-anchor-anim={origin.animationId} transform={`translate(${origin.at.x} ${origin.at.y})`}>
          <circle class="ov-anchor-hit" r={12} />
          <circle class="ov-anchor-ring" r={7} />
          <path class="ov-anchor-cross" d="M-12 0H-3M3 0H12M0 -12V-3M0 3V12" />
          <circle class="ov-anchor-dot" r={1.6} />
        </g>
      )}
      {originDrag && (
        <g class="ov-size" transform={`translate(${originDrag.at.x} ${originDrag.at.y + 30})`}>
          <SizeLabel text={`Origin ${Math.round(originDrag.anchor.x * 100)}% · ${Math.round(originDrag.anchor.y * 100)}%`} />
        </g>
      )}
      {rect && <rect class="ov-marquee" x={rect.x} y={rect.y} width={rect.width} height={rect.height} />}
      {guide.x !== null && <line class="ov-guide" x1={guide.x} x2={guide.x} y1={0} y2={height} />}
      {guide.y !== null && <line class="ov-guide" x1={0} x2={width} y1={guide.y} y2={guide.y} />}
      {pen && (
        <g class="ov-pen">
          {pen.rubber && <path class="ov-pen-rubber" d={pen.rubber} />}
          {pen.handles.map(([a, b], i) => (
            <g key={i}>
              <line class="ov-pen-handle" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
              <circle class="ov-pen-knob" cx={b.x} cy={b.y} r={3} />
            </g>
          ))}
          {pen.anchors.map((a, i) => (
            <rect
              key={i}
              class={`ov-pen-anchor${i === 0 && pen.closeHint ? ' is-close' : ''}`}
              x={a.x - 4}
              y={a.y - 4}
              width={8}
              height={8}
            />
          ))}
        </g>
      )}
    </svg>
  );
}

function round(n: number): string {
  return n >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
}
