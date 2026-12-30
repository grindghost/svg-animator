import { docVersion } from '@/state/editor';
import { selection } from '@/state/selection';
import { view } from '@/state/view';
import { gesture, guides, hoverId, marquee, selectionBox } from '@/canvas/interaction';
import { canvasQuad } from '@/canvas/stage';
import { penOverlay } from '@/canvas/draw';
import { HANDLE_POS, HANDLES } from '@/canvas/transform-ops';
import type { Point } from '@/core/geometry';

const poly = (pts: Point[]) => pts.map((p) => `${p.x},${p.y}`).join(' ');

/**
 * Editor UI drawn above the artboard, in canvas pixels: hover outline,
 * selection outlines, transform handles, marquee and snap guides.
 * It never lives inside the document.
 */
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

  const box = ids.length ? selectionBox(ids) : null;
  const quads = ids.map((id) => canvasQuad(id)).filter((q): q is Point[] => !!q);
  const hoverQuad = hover && !ids.includes(hover) ? canvasQuad(hover) : null;
  const zoom = view.value.zoom;
  const showHandles = box && kind !== 'move' && kind !== 'marquee';

  return (
    <svg class="overlay" width={width} height={height} aria-hidden="true">
      {hoverQuad && <polygon class="ov-hover" points={poly(hoverQuad)} />}
      {quads.length > 1 && quads.map((q, i) => <polygon key={i} class="ov-item" points={poly(q)} />)}
      {quads.length === 1 && quads[0]!.length && <polygon class="ov-item" points={poly(quads[0]!)} />}
      {box && <rect class="ov-box" x={box.x} y={box.y} width={box.width} height={box.height} />}
      {showHandles &&
        HANDLES.map((h) => {
          const [fx, fy] = HANDLE_POS[h];
          // A horizontal line only resizes along x, a vertical one along y.
          if (box.height < 1 && h !== 'e' && h !== 'w') return null;
          if (box.width < 1 && h !== 'n' && h !== 's') return null;
          // Skip edge handles on boxes too small to grab them apart.
          if (box.height >= 1 && box.width >= 1 && ((fx === 0.5 && box.width < 24) || (fy === 0.5 && box.height < 24))) return null;
          return (
            <rect
              key={h}
              class={`ov-handle h-${h}`}
              data-handle={h}
              x={box.x + box.width * fx - 4}
              y={box.y + box.height * fy - 4}
              width={8}
              height={8}
            />
          );
        })}
      {box && kind !== 'marquee' && (
        <g class="ov-size" transform={`translate(${box.x + box.width / 2} ${box.y + box.height + 18})`}>
          <rect x={-36} y={-11} width={72} height={18} rx={4} />
          <text text-anchor="middle" y={2}>
            {`${round(box.width / zoom)} × ${round(box.height / zoom)}`}
          </text>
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
