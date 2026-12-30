/**
 * Custom canvas cursors, drawn as SVG and turned to match the selection
 * frame: side resize (double arrow across a bar: you move an edge), corner
 * resize (diagonal double arrow) and rotation (curved
 * double arrow around the corner). Black with a white halo, so they read on
 * any background. Cached by whole degree.
 */
import { effect, signal } from '@preact/signals';
import { gesture } from '@/canvas/interaction';

export type CursorKind = 'side' | 'corner' | 'rotate';

const SIZE = 32;
const C = SIZE / 2;
const r1 = (v: number) => Math.round(v * 100) / 100;

/** Double-headed arrow along x, centered, as a filled outline. */
const ARROW = 'M6 16L11 11V14.2H21V11L26 16L21 21V17.8H11V21Z';
/** Edge bar across the arrow. */
const BAR = 'M15 8.5H17V23.5H15Z';

function rotateShapes(): { fills: string[]; lines: string[] } {
  // An arc around the corner (outward is -y here), arrowheads at both ends.
  const cx = C;
  const cy = C + 6;
  const r = 10;
  const a0 = (205 * Math.PI) / 180;
  const a1 = (335 * Math.PI) / 180;
  const pt = (a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  const [x0, y0] = pt(a0);
  const [x1, y1] = pt(a1);
  const arc = `M${r1(x0)} ${r1(y0)}A${r} ${r} 0 0 1 ${r1(x1)} ${r1(y1)}`;
  const head = (a: number, dir: 1 | -1) => {
    const [x, y] = pt(a);
    // Tangent (along the arc's travel) and normal.
    const tx = -Math.sin(a) * dir;
    const ty = Math.cos(a) * dir;
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    const tip = [x + tx * 4.5, y + ty * 4.5];
    const b1 = [x + nx * 3.6 - tx * 0.6, y + ny * 3.6 - ty * 0.6];
    const b2 = [x - nx * 3.6 - tx * 0.6, y - ny * 3.6 - ty * 0.6];
    return `M${r1(tip[0]!)} ${r1(tip[1]!)}L${r1(b1[0]!)} ${r1(b1[1]!)}L${r1(b2[0]!)} ${r1(b2[1]!)}Z`;
  };
  return { fills: [head(a1, 1), head(a0, -1)], lines: [arc] };
}

const ROTATE = rotateShapes();

function svg(kind: CursorKind, angle: number): string {
  const fills = kind === 'rotate' ? ROTATE.fills : kind === 'side' ? [ARROW, BAR] : [ARROW];
  const lines = kind === 'rotate' ? ROTATE.lines : [];
  const halo = [
    ...lines.map((d) => `<path d='${d}' fill='none' stroke='white' stroke-width='5' stroke-linecap='round'/>`),
    ...fills.map((d) => `<path d='${d}' fill='white' stroke='white' stroke-width='3' stroke-linejoin='round'/>`),
  ];
  const ink = [
    ...lines.map((d) => `<path d='${d}' fill='none' stroke='#111' stroke-width='2' stroke-linecap='round'/>`),
    ...fills.map((d) => `<path d='${d}' fill='#111'/>`),
  ];
  // A soft shadow under the halo helps on white artboards.
  const shadow = `<g opacity='.35' filter='url(#s)'>${halo.join('').replace(/white/g, 'black')}</g>`;
  const defs = `<defs><filter id='s' x='-20%' y='-20%' width='140%' height='140%'><feGaussianBlur stdDeviation='1'/></filter></defs>`;
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${SIZE}' height='${SIZE}' viewBox='0 0 ${SIZE} ${SIZE}'>${defs}<g transform='rotate(${angle} ${C} ${C})'>${shadow}${halo.join('')}${ink.join('')}</g></svg>`;
}

const FALLBACK: Record<CursorKind, (a: number) => string> = {
  side: (a) => (['ew', 'ns'] as const)[Math.round(((((a % 180) + 180) % 180) / 90)) % 2]! + '-resize',
  corner: (a) => (((((a % 180) + 180) % 180) < 90) ? 'nwse' : 'nesw') + '-resize',
  rotate: () => 'alias',
};

const cache = new Map<string, string>();

/** CSS cursor value. `angle`: direction the cursor points, in degrees (0 = east, clockwise). */
export function cursor(kind: CursorKind, angle: number): string {
  const a = ((Math.round(angle) % 360) + 360) % 360;
  const key = `${kind}${a}`;
  let value = cache.get(key);
  if (!value) {
    // Arrows read the same both ways: half the cache for resize cursors.
    const turn = kind === 'rotate' ? a + 90 : a % 180;
    value = `url("data:image/svg+xml,${svg(kind, turn).replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23')}") ${C} ${C}, ${FALLBACK[kind](a)}`;
    cache.set(key, value);
  }
  return value;
}

/** Cursor kept on the whole canvas during a resize or rotation (the pointer leaves the handle). */
export const gestureCursor = signal<{ kind: CursorKind; angle: number } | null>(null);

// Forget it when the gesture ends (set on pointer down, before the gesture starts).
let previous = gesture.peek();
effect(() => {
  const g = gesture.value;
  if (g === 'idle' && previous !== 'idle') gestureCursor.value = null;
  previous = g;
});
