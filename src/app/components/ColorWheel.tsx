/**
 * The palette on a color wheel: each swatch is a dot at its OKLCH hue
 * (angle) and chroma (distance from the gray center).
 *
 * Linked (default): dragging any dot, or the wheel itself, turns every
 * color by the same angle; pulling it outward or inward scales every
 * chroma by the same ratio. Unlinked: a dot moves alone. A click picks.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { lchToRgb, rgbToLch } from '@/core/color';
import type { PaletteEntry } from '@/core/palette';
import { beginLiveEdit, endLiveEdit } from '../animation';
import { adjust, beginSwatchEdit, editSwatch, endSwatchEdit, pickSwatch, setAdjust, wheelLinked } from '../palette';

const SIZE = 232;
const R = 104;
const C = SIZE / 2;
/** Chroma at the rim; sRGB's most vivid colors sit around 0.26–0.32. */
const MAX_CHROMA = 0.3;
const WHEEL_L = 0.74;

let wheelImage: string | null = null;

/** The wheel's background, drawn once in the same OKLCH space the dots use. */
function wheelBackground(): string {
  if (wheelImage) return wheelImage;
  const n = 160;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(n, n);
  const half = n / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = x + 0.5 - half;
      const dy = half - (y + 0.5);
      const r = Math.hypot(dx, dy) / half;
      const i = (y * n + x) * 4;
      if (r > 1.02) continue;
      const h = (Math.atan2(dy, dx) * 180) / Math.PI;
      const c = lchToRgb({ l: WHEEL_L, c: Math.min(1, r) * MAX_CHROMA, h });
      img.data[i] = c.r;
      img.data[i + 1] = c.g;
      img.data[i + 2] = c.b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  wheelImage = canvas.toDataURL();
  return wheelImage;
}

const angleOf = (x: number, y: number) => (Math.atan2(C - y, x - C) * 180) / Math.PI;
const radiusOf = (x: number, y: number) => Math.hypot(x - C, y - C);
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function dotPosition(e: PaletteEntry): { x: number; y: number } {
  const { c, h } = rgbToLch(e.color);
  const r = Math.min(1, c / MAX_CHROMA) * R;
  const rad = (h * Math.PI) / 180;
  return { x: C + Math.cos(rad) * r, y: C - Math.sin(rad) * r };
}

export function ColorWheel({ entries, picked }: { entries: readonly PaletteEntry[]; picked: ReadonlySet<string> }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [bg, setBg] = useState(wheelImage ?? '');
  const [dragging, setDragging] = useState<string | null>(null);
  useEffect(() => {
    if (!bg) setBg(wheelBackground());
  }, []);

  /** Pointer position in wheel units. */
  const local = (e: PointerEvent) => {
    const box = svgRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * SIZE, y: ((e.clientY - box.top) / box.height) * SIZE };
  };

  const startDrag = (e: PointerEvent, entry: PaletteEntry | null) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = svgRef.current!;
    el.setPointerCapture(e.pointerId);
    const p0 = local(e);
    const a0 = angleOf(p0.x, p0.y);
    const r0 = radiusOf(p0.x, p0.y);
    const start = adjust.value;
    const linked = !entry || wheelLinked.value;
    const lch0 = entry ? rgbToLch(entry.color) : null;
    let moved = false;

    const move = (ev: PointerEvent) => {
      const p = local(ev);
      if (!moved) {
        if (Math.hypot(p.x - p0.x, p.y - p0.y) < 3) return;
        moved = true;
        setDragging(entry?.hex ?? '*');
        beginLiveEdit(linked ? 'Turn colors' : 'Change color');
        if (!linked) beginSwatchEdit(entry!.hex);
      }
      const angle = angleOf(p.x, p.y);
      if (linked) {
        const hue = Math.round(wrap(start.hue + angle - a0));
        // Grabbed near the center: turning only, a ratio there would be noise.
        let saturation = start.saturation;
        if (r0 > 12) saturation = Math.round(clamp(((1 + start.saturation / 100) * (radiusOf(p.x, p.y) / r0) - 1) * 100, -100, 100));
        if (ev.shiftKey) saturation = start.saturation;
        setAdjust({ ...start, hue, saturation });
      } else {
        const c = (clamp(radiusOf(p.x, p.y), 0, R) / R) * MAX_CHROMA;
        editSwatch(lchToRgb({ l: lch0!.l, c, h: angle }));
      }
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setDragging(null);
      if (moved) {
        endLiveEdit();
        if (!linked) endSwatchEdit();
      } else if (entry) pickSwatch(entry.hex, ev.shiftKey || ev.metaKey || ev.ctrlKey);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const dots = entries.map((e) => ({ e, ...dotPosition(e), r: 5 + Math.min(4, Math.log2(e.count) * 1.2) }));
  // Picked and dragged dots on top.
  dots.sort((a, b) => Number(picked.has(a.e.hex)) - Number(picked.has(b.e.hex)));

  return (
    <div class={`cw${dragging ? ' is-dragging' : ''}`}>
      <svg
        ref={svgRef}
        class="cw-svg"
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="group"
        aria-label="Color wheel: drag to turn every color, or a dot to move it"
        onPointerDown={(e) => {
          if (radiusOf(local(e).x, local(e).y) <= R + 6) startDrag(e, null);
        }}
      >
        <defs>
          <clipPath id="cw-clip">
            <circle cx={C} cy={C} r={R} />
          </clipPath>
        </defs>
        {bg && <image href={bg} x={C - R} y={C - R} width={R * 2} height={R * 2} clip-path="url(#cw-clip)" preserveAspectRatio="none" class="cw-bg" />}
        <circle cx={C} cy={C} r={R} class="cw-rim" />
        <circle cx={C} cy={C} r={R / 2} class="cw-ring" />
        {dots.map((d) => (
          <line key={`l${d.e.hex}`} x1={C} y1={C} x2={d.x} y2={d.y} class={`cw-spoke${picked.has(d.e.hex) ? ' is-picked' : ''}`} />
        ))}
        <circle cx={C} cy={C} r={3} class="cw-center" />
        {dots.map((d) => (
          <circle
            key={d.e.hex}
            cx={d.x}
            cy={d.y}
            r={d.r}
            fill={d.e.hex}
            class={`cw-dot${picked.has(d.e.hex) ? ' is-picked' : ''}${dragging === d.e.hex ? ' is-dragged' : ''}`}
            onPointerDown={(ev) => startDrag(ev, d.e)}
          >
            <title>{`${d.e.hex.toUpperCase()} · ${d.e.count} ${d.e.count === 1 ? 'use' : 'uses'}`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}
