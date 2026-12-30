import { docVersion } from '@/state/editor';
import { selection } from '@/state/selection';
import { view } from '@/state/view';
import { framePoint, gesture, guides, hoverId, marquee, rotation, selectionFrame } from '@/canvas/interaction';
import { canvasQuad } from '@/canvas/stage';
import { penOverlay, textEditing } from '@/canvas/draw';
import { artboardEditing } from '@/canvas/artboard';
import { artboardCanvasRect } from '@/canvas/interaction';
import { artboardBox } from '@/state/view';
import { HANDLE_POS, HANDLES, type Handle } from '@/canvas/transform-ops';
import type { Point } from '@/core/geometry';
import { cursor, gestureCursor, type CursorKind } from '../cursors';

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
  const zoom = view.value.zoom;
  const showHandles = !!frame && kind !== 'move' && kind !== 'marquee' && kind !== 'rotate';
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
      {showHandles &&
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
