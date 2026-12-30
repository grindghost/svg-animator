/** Dashes, caps and joins: reading them back as editable settings. */
import type { NodeId } from '@/core/model';
import { getRenderer } from '@/canvas/stage';
import { doc } from '@/state/editor';

export type DashStyle = 'solid' | 'dashed' | 'dotted';

export interface StrokeStyle {
  width: number;
  dash: DashStyle;
  /** Dash length and gap, in user units. */
  dashLength: number;
  gap: number;
  offset: number;
  cap: 'butt' | 'round' | 'square';
  join: 'miter' | 'round' | 'bevel';
}

function computed(id: NodeId): CSSStyleDeclaration | null {
  const el = getRenderer()?.domOf(id);
  return el instanceof Element ? getComputedStyle(el) : null;
}

export function readStroke(id: NodeId): StrokeStyle {
  const style = computed(id);
  const attrs = doc.element(id).attrs;
  const width = parseFloat(style?.strokeWidth ?? attrs['stroke-width'] ?? '1') || 0;
  const raw = (style?.strokeDasharray ?? attrs['stroke-dasharray'] ?? 'none').trim();
  const parts = raw === 'none' ? [] : raw.split(/[\s,]+/).map((v) => parseFloat(v)).filter((v) => Number.isFinite(v));
  const cap = (style?.strokeLinecap ?? attrs['stroke-linecap'] ?? 'butt') as StrokeStyle['cap'];
  const join = (style?.strokeLinejoin ?? attrs['stroke-linejoin'] ?? 'miter') as StrokeStyle['join'];
  const offset = parseFloat(style?.strokeDashoffset ?? attrs['stroke-dashoffset'] ?? '0') || 0;
  const w = width || 1;
  if (!parts.length || parts.every((p) => p === 0)) return { width, dash: 'solid', dashLength: w * 3, gap: w * 2, offset, cap, join };
  const [a = 0, b = a] = parts;
  if (a === 0) return { width, dash: 'dotted', dashLength: w * 3, gap: b, offset, cap, join };
  return { width, dash: 'dashed', dashLength: a, gap: b, offset, cap, join };
}

const n = (v: number) => String(Math.round(v * 100) / 100);

/** Attributes for a dash style. Dots need round caps to show. */
export function dashAttrs(s: Pick<StrokeStyle, 'dash' | 'dashLength' | 'gap' | 'width'>): Record<string, string | null> {
  switch (s.dash) {
    case 'solid':
      return { 'stroke-dasharray': null, 'stroke-dashoffset': null };
    case 'dashed':
      return { 'stroke-dasharray': `${n(Math.max(0.01, s.dashLength))} ${n(Math.max(0, s.gap))}` };
    case 'dotted':
      return { 'stroke-dasharray': `0 ${n(Math.max(0.01, s.gap))}`, 'stroke-linecap': 'round' };
  }
}
