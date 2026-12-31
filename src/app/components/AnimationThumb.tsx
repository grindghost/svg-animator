/**
 * A small colored dot playing an animation: the real SMIL from the catalog,
 * on a 24×24 scene. Distances are scaled down so every motion stays inside;
 * the user's choices (direction, axis…) are kept.
 */
import { useMemo } from 'preact/hooks';
import { animationDef, withDefaults, type Params } from '@/anim/catalog';
import { animationMarkup } from '@/anim/smil';
import type { AnimationSpec } from '@/core/model';

const SIZE = 24;
const C = SIZE / 2;
const R = 5.5;
const BOX = { x: C - R, y: C - R, width: R * 2, height: R * 2 };

/** Number params that are distances in px: thumbnail values that fit the scene. */
const FIT: Record<string, Params> = {
  tremble: { intensity: 1.2 },
  bounce: { height: 6 },
  'bounce-alt': { height: 4 },
  yoyo: { distance: 6 },
  bungee: { distance: 6 },
  'scroll-vertical': { distance: 8 },
  orbit: { diameter: 11 },
  'offset-path': { path: `M 3 ${C} C 8 3 16 21 21 ${C}` },
  blur: { blurAmount: 1.6 },
  boiled: { intensity: 1.5, frequency: 0.2 },
  'stroke-dash': { dashLength: 3, gapLength: 2 },
};

/** The group's color, so the three families read apart. */
const GROUP_CLASS = { Emphasis: 'is-emphasis', Motion: 'is-motion', Effects: 'is-effects' } as const;

let seq = 0;

export function thumbMarkup(type: string, params: Params, duration: number): string {
  const def = animationDef(type);
  const dot = (attrs: string, inside = '') => `<circle cx="${C}" cy="${C}" r="${R}" ${attrs}>${inside}</circle>`;
  // A brighter spot off-center, so turns and flips show on a round shape.
  const shine = `<circle cx="${C + 2.2}" cy="${C - 2.2}" r="1.6" fill="#fff" fill-opacity="0.75"/>`;
  if (!def) return svg(`<g>${dot('fill="currentColor"')}</g>`);
  const spec: AnimationSpec = { id: 'thumb', type, duration, params: withDefaults(def, { ...params, ...FIT[type] }) };
  const id = `sa-thumb-${++seq}`;
  let n = 0;
  const m = animationMarkup([spec], { box: BOX, uid: () => `${id}-${++n}` });
  const ring = type === 'stroke-dash';
  const shape = ring
    ? dot('fill="none" stroke="currentColor" stroke-width="1.6"', m.inside)
    : `<g>${dot('fill="currentColor"', m.inside)}${shine}</g>`;
  return svg(`${m.defs.length ? `<defs>${m.defs.join('')}</defs>` : ''}${m.before}${shape}${m.after}`);
}

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="100%" height="100%" overflow="visible" aria-hidden="true">${body}</svg>`;

/**
 * `spec`: a card's animation, with its own choices and duration (still when
 * muted). `type` alone: the catalog defaults, for the picker.
 */
export function AnimationThumb({ type, spec }: { type?: string; spec?: AnimationSpec }) {
  const t = spec?.type ?? type ?? '';
  const def = animationDef(t);
  const muted = !!spec?.muted;
  const key = spec ? JSON.stringify([t, spec.params, spec.duration, muted]) : t;
  const html = useMemo(
    () => (muted ? svg(`<g><circle cx="${C}" cy="${C}" r="${R}" fill="currentColor"/></g>`) : thumbMarkup(t, spec?.params ?? {}, spec?.duration ?? def?.duration ?? 1)),
    [key],
  );
  return <span class={`anim-thumb ${def ? GROUP_CLASS[def.group] : ''}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
