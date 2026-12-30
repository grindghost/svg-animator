/**
 * Camera over the artboard. A point (x, y) in the root SVG's user space is
 * drawn at screen (x·zoom + panX, y·zoom + panY), relative to the canvas.
 */
import { signal } from '@preact/signals';
import type { Rect } from '@/core/geometry';
import { doc } from './editor';

export interface View {
  zoom: number;
  panX: number;
  panY: number;
}

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 64;

export const view = signal<View>({ zoom: 1, panX: 0, panY: 0 });

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** The root viewBox in user units. */
export function artboardBox(): Rect {
  const vb = doc.root?.attrs.viewBox?.split(/[\s,]+/).map(Number);
  if (vb && vb.length === 4 && vb[2]! > 0 && vb[3]! > 0) return { x: vb[0]!, y: vb[1]!, width: vb[2]!, height: vb[3]! };
  return { x: 0, y: 0, width: 800, height: 600 };
}

/** Zoom keeping the screen point (sx, sy) still. */
export function zoomAt(factor: number, sx: number, sy: number): void {
  const v = view.value;
  const zoom = clampZoom(v.zoom * factor);
  const k = zoom / v.zoom;
  view.value = { zoom, panX: sx - (sx - v.panX) * k, panY: sy - (sy - v.panY) * k };
}

export function panBy(dx: number, dy: number): void {
  const v = view.value;
  view.value = { ...v, panX: v.panX + dx, panY: v.panY + dy };
}

/** Free area of the canvas not covered by panels, in canvas pixels. */
export interface Viewport {
  width: number;
  height: number;
  insets: { top: number; right: number; bottom: number; left: number };
}

/** Show `rect` (user units; default the artboard) as large as fits in the free area. */
export function fitTo(viewport: Viewport, rect: Rect = artboardBox(), maxZoom = Infinity): void {
  const { insets } = viewport;
  const availW = Math.max(40, viewport.width - insets.left - insets.right);
  const availH = Math.max(40, viewport.height - insets.top - insets.bottom);
  const zoom = clampZoom(Math.min(availW / (rect.width || 1), availH / (rect.height || 1), maxZoom));
  view.value = {
    zoom,
    panX: insets.left + (availW - rect.width * zoom) / 2 - rect.x * zoom,
    panY: insets.top + (availH - rect.height * zoom) / 2 - rect.y * zoom,
  };
}

/** Set an absolute zoom around the center of the free area. */
export function zoomTo(zoom: number, viewport: Viewport): void {
  const { insets } = viewport;
  const cx = insets.left + (viewport.width - insets.left - insets.right) / 2;
  const cy = insets.top + (viewport.height - insets.top - insets.bottom) / 2;
  zoomAt(clampZoom(zoom) / view.value.zoom, cx, cy);
}
