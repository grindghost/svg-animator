/**
 * Effects → SMIL markup. No JavaScript in the output: the exported file
 * animates by itself in any browser.
 *
 * Each animation gets its own `<g data-sa-generated="wrap">` around the
 * element, like v1 did, so distances are measured in the parent's units and
 * the element's own `transform` is never touched. Stacked animations nest.
 * Everything generated carries `data-sa-generated`: import drops it (and
 * unwraps the wrappers), then regenerates it from the metadata.
 */
import type { Rect } from '@/core/geometry';
import type { AnimationSpec } from '@/core/model';
import { animationDef, type Effect, withDefaults } from './catalog';
import { smilKeys, type Ease, type Key, type TransformValue } from './keyframes';

export const GEN = 'data-sa-generated';

export interface AnimationContext {
  /** Element bounds in its parent's user space (null when it can't be measured). */
  box: Rect | null;
  /** Unique id for generated defs (filters). */
  uid: () => string;
  /** Animate the element itself instead of wrapping it (inside <clipPath>, where groups aren't allowed). */
  direct?: boolean;
  /**
   * How far the element paints outside `box`, in the same units: stroke,
   * drop shadow, its own filters. Filter regions must hold it, or the paint
   * is cut off (and a displacement smears the cut edges).
   */
  bleed?: number;
}

/** What a filter wrapper must hold beyond the box: bleed plus what the inner animations add. */
interface RenderContext extends AnimationContext {
  reach?: number;
}

export interface AnimationMarkup {
  /** Opening wrapper tags, outermost first. */
  before: string;
  /** Matching closing tags. */
  after: string;
  /** SMIL to put inside the element itself. */
  inside: string;
  /** Generated <filter> elements, to place in a <defs>. */
  defs: string[];
}

const fmt = (v: number) => {
  const r = Math.round(v * 10000) / 10000;
  return Object.is(r, -0) ? '0' : String(r);
};
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

interface Timing {
  begin: string;
  dur: string;
  repeatCount: string;
  fill: string;
}

export function timingOf(spec: AnimationSpec): Timing {
  const finite = spec.repeat !== undefined && spec.repeat > 0;
  return {
    begin: `${fmt(Math.max(0, spec.delay ?? 0))}s`,
    dur: `${fmt(Math.max(0.01, spec.duration))}s`,
    repeatCount: finite ? fmt(spec.repeat!) : 'indefinite',
    fill: finite ? 'freeze' : 'remove',
  };
}

const timingAttrs = (t: Timing) => `begin="${t.begin}" dur="${t.dur}" repeatCount="${t.repeatCount}" fill="${t.fill}"`;

/** "Hold" easings become a jump: a second key at the next key's time with the old value. */
function expandHolds<V>(keys: readonly Key<V>[]): Key<V>[] {
  const out: Key<V>[] = [];
  keys.forEach((k, i) => {
    const next = keys[i + 1];
    if (k.ease === 'hold' && next) {
      out.push({ ...k, ease: 'linear' }, { t: next.t, value: k.value, ease: 'linear' });
    } else out.push(k);
  });
  return out;
}

function timeline<V extends object>(keys: readonly Key<V>[], neutral: V): Key<V>[] {
  return expandHolds(smilKeys(keys, neutral));
}

/** values/keyTimes/keySplines attributes for one channel. */
function channel<V>(keys: readonly Key<V>[], value: (v: V) => string): string {
  const values = keys.map((k) => value(k.value)).join(';');
  const times = keys.map((k) => fmt(Math.min(1, Math.max(0, k.t)))).join(';');
  const eases = keys.slice(0, -1).map((k) => k.ease);
  const allLinear = eases.every((e) => !e || e === 'linear' || e === 'hold');
  if (allLinear) return `values="${values}" keyTimes="${times}" calcMode="linear"`;
  const splines = eases.map((e: Ease | undefined) => (Array.isArray(e) ? e.map(fmt).join(' ') : '0 0 1 1')).join(';');
  return `values="${values}" keyTimes="${times}" calcMode="spline" keySplines="${splines}"`;
}

const constant = (v: string) => `values="${v};${v}" keyTimes="0;1" calcMode="linear"`;

const NEUTRAL_T: TransformValue = { tx: 0, ty: 0, rotate: 0, sx: 1, sy: 1, skewX: 0, skewY: 0 };

/** One animation's SMIL, split into what goes on its wrapper, inside the element, and in defs. */
function render(spec: AnimationSpec, ctx: RenderContext): { wrapperAttrs: string; wrapperSmil: string[]; inside: string[]; defs: string[]; spacer: string } | null {
  const def = animationDef(spec.type);
  if (!def) return null;
  const effects: Effect[] = def.build(withDefaults(def, spec.params));
  const t = timingAttrs(timingOf(spec));
  const box = ctx.box;
  const cx = box ? box.x + box.width / 2 : 0;
  const cy = box ? box.y + box.height / 2 : 0;
  // A chosen origin replaces every default pivot (center or bottom).
  const anchor = spec.anchor && box ? { x: box.x + spec.anchor.x * box.width, y: box.y + spec.anchor.y * box.height } : null;
  const ax = anchor ? anchor.x : cx;
  const ay = anchor ? anchor.y : cy;
  const wrapperSmil: string[] = [];
  const inside: string[] = [];
  const defs: string[] = [];
  let wrapperAttrs = '';
  const tag = (name: string, attrs: string) => `<${name} ${GEN}="" ${attrs} ${t}/>`;
  const transformTag = (type: string, ch: string) => tag('animateTransform', `attributeName="transform" type="${type}" ${ch} additive="sum"`);

  /**
   * Filter region in the wrapper's units, padded by `margin`. Relative
   * regions collapse on flat shapes (a horizontal line has no height).
   */
  let spacer = '';
  const region = (margin: number, fallback: string) => {
    if (!box) return fallback;
    const m = Math.max(margin, 0.1 * Math.max(box.width, box.height)) + (ctx.reach ?? 0);
    const r = `x="${fmt(box.x - m)}" y="${fmt(box.y - m)}" width="${fmt(box.width + 2 * m)}" height="${fmt(box.height + 2 * m)}"`;
    // An invisible rect as big as the region. Chrome sizes a filtered group from
    // its content at rest: without it, what moves (or a wide shadow) outside
    // those bounds is cut off and leaves trails.
    spacer = `<rect ${GEN}="" ${r} fill="#000" fill-opacity="0" pointer-events="none"/>`;
    return `filterUnits="userSpaceOnUse" ${r}`;
  };

  for (const effect of effects) {
    switch (effect.kind) {
      case 'transform': {
        const keys = timeline(effect.keys, NEUTRAL_T);
        const val = (k: Key<TransformValue>, f: keyof TransformValue) => k.value[f] ?? NEUTRAL_T[f]!;
        const varies = (f: keyof TransformValue) => keys.some((k) => Math.abs(val(k, f) - NEUTRAL_T[f]!) > 1e-9);
        const hasT = varies('tx') || varies('ty');
        const hasR = varies('rotate');
        const hasKX = varies('skewX');
        const hasKY = varies('skewY');
        const hasS = varies('sx') || varies('sy');
        const pivot = hasR || hasKX || hasKY || hasS;
        const px = pivot ? ax : 0;
        const py = pivot ? (anchor ? ay : effect.pivot === 'bottom' && box ? box.y + box.height : cy) : 0;
        if (hasT || pivot) {
          wrapperSmil.push(transformTag('translate', channel(keys, (v) => `${fmt(px + (v.tx ?? 0))} ${fmt(py + (v.ty ?? 0))}`)));
        }
        if (hasR) wrapperSmil.push(transformTag('rotate', channel(keys, (v) => fmt(v.rotate ?? 0))));
        if (hasKX) wrapperSmil.push(transformTag('skewX', channel(keys, (v) => fmt(v.skewX ?? 0))));
        if (hasKY) wrapperSmil.push(transformTag('skewY', channel(keys, (v) => fmt(v.skewY ?? 0))));
        if (hasS) wrapperSmil.push(transformTag('scale', channel(keys, (v) => `${fmt(v.sx ?? 1)} ${fmt(v.sy ?? 1)}`)));
        if (pivot) wrapperSmil.push(transformTag('translate', constant(`${fmt(-px)} ${fmt(-py)}`)));
        break;
      }
      case 'opacity': {
        const keys = timeline(effect.keys, { o: 1 });
        wrapperSmil.push(tag('animate', `attributeName="opacity" ${channel(keys, (v) => fmt(v.o))}`));
        break;
      }
      case 'blur': {
        const id = ctx.uid();
        const keys = timeline(effect.keys, { v: 0 });
        defs.push(
          `<filter ${GEN}="" id="${id}" ${region(3 * Math.max(...keys.map((k) => k.value.v)), 'x="-50%" y="-50%" width="200%" height="200%"')}><feGaussianBlur stdDeviation="0">` +
            tag('animate', `attributeName="stdDeviation" ${channel(keys, (v) => fmt(v.v))}`) +
            `</feGaussianBlur></filter>`,
        );
        wrapperAttrs += ` filter="url(#${id})"`;
        break;
      }
      case 'boil': {
        const id = ctx.uid();
        defs.push(
          `<filter ${GEN}="" id="${id}" ${region(effect.intensity * 2, 'x="-20%" y="-20%" width="140%" height="140%"')}>` +
            `<feTurbulence type="turbulence" baseFrequency="${fmt(effect.frequency)}" numOctaves="1" seed="1" result="noise">` +
            tag('animate', `attributeName="seed" values="1;${effect.frames}" keyTimes="0;1" calcMode="linear"`) +
            `</feTurbulence><feDisplacementMap in="SourceGraphic" in2="noise" scale="${fmt(effect.intensity)}" xChannelSelector="R" yChannelSelector="G"/></filter>`,
        );
        wrapperAttrs += ` filter="url(#${id})"`;
        break;
      }
      case 'dash': {
        const period = effect.dash + effect.gap;
        const end = (effect.reverse ? 1 : -1) * period * 2;
        inside.push(tag('animate', `attributeName="stroke-dasharray" ${constant(`${fmt(effect.dash)} ${fmt(effect.gap)}`)}`));
        inside.push(tag('animate', `attributeName="stroke-dashoffset" values="0;${fmt(end)}" keyTimes="0;1" calcMode="linear"`));
        break;
      }
      case 'orbit': {
        // A circle around the element's own spot, starting on its right.
        const r = effect.radius;
        const sweep = effect.clockwise ? 1 : 0;
        const path = `M${fmt(r)} 0A${fmt(r)} ${fmt(r)} 0 1 ${sweep} ${fmt(-r)} 0A${fmt(r)} ${fmt(r)} 0 1 ${sweep} ${fmt(r)} 0`;
        wrapperSmil.push(tag('animateMotion', `path="${path}" calcMode="paced"`));
        if (effect.orient) {
          const end = effect.clockwise ? 360 : -360;
          wrapperSmil.push(transformTag('rotate', `values="0 ${fmt(ax)} ${fmt(ay)};${end} ${fmt(ax)} ${fmt(ay)}" keyTimes="0;1" calcMode="linear"`));
        }
        break;
      }
      case 'path': {
        // The wrapper's origin rides the path; the element is shifted so its origin (center by default) sits on it.
        const points = effect.reverse ? ' keyPoints="1;0" keyTimes="0;1"' : '';
        wrapperSmil.push(tag('animateMotion', `path="${esc(effect.d)}" rotate="${effect.orient ? 'auto' : '0'}" calcMode="linear"${points}`));
        wrapperSmil.push(transformTag('translate', constant(`${fmt(-ax)} ${fmt(-ay)}`)));
        break;
      }
    }
  }
  return { wrapperAttrs, wrapperSmil, inside, defs, spacer };
}

/** The pivot of an animation: its chosen origin, else the center (or the bottom for bounces). */
function pivotOf(spec: AnimationSpec, box: Rect, bottom: boolean): { x: number; y: number } {
  if (spec.anchor) return { x: box.x + spec.anchor.x * box.width, y: box.y + spec.anchor.y * box.height };
  return { x: box.x + box.width / 2, y: bottom ? box.y + box.height : box.y + box.height / 2 };
}

/**
 * How far, at most, an animation moves or spreads what it wraps beyond
 * `box`, on any side. An estimate on the safe side: corners for transforms,
 * control points for paths, 3σ for blurs.
 */
export function spread(spec: AnimationSpec, box: Rect): number {
  const def = animationDef(spec.type);
  if (!def) return 0;
  const diag = Math.hypot(box.width, box.height);
  const corners = [
    { x: box.x, y: box.y }, { x: box.x + box.width, y: box.y },
    { x: box.x, y: box.y + box.height }, { x: box.x + box.width, y: box.y + box.height },
  ];
  let out = 0;
  for (const effect of def.build(withDefaults(def, spec.params))) {
    switch (effect.kind) {
      case 'transform': {
        const p = pivotOf(spec, box, effect.pivot === 'bottom');
        for (const k of effect.keys) {
          const v = { ...NEUTRAL_T, ...k.value };
          const rad = (v.rotate! * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const kx = Math.tan((v.skewX! * Math.PI) / 180);
          const ky = Math.tan((v.skewY! * Math.PI) / 180);
          for (const c of corners) {
            // Same order as the SMIL: translate · rotate · skewX · skewY · scale, around the pivot.
            let x = (c.x - p.x) * v.sx!;
            let y = (c.y - p.y) * v.sy!;
            [x, y] = [x, y + ky * x];
            [x, y] = [x + kx * y, y];
            [x, y] = [x * cos - y * sin, x * sin + y * cos];
            out = Math.max(out, Math.abs(p.x + v.tx! + x - c.x), Math.abs(p.y + v.ty! + y - c.y));
          }
        }
        // Easings may overshoot between keys.
        out *= 1.25;
        break;
      }
      case 'orbit':
        out = Math.max(out, effect.radius * 2 + (effect.orient ? diag : 0));
        break;
      case 'path': {
        const p = pivotOf(spec, box, false);
        const nums = (effect.d.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
        for (let i = 0; i + 1 < nums.length; i += 2) out = Math.max(out, Math.abs(nums[i]! - p.x), Math.abs(nums[i + 1]! - p.y));
        if (effect.orient) out += diag;
        break;
      }
      case 'blur':
        out = Math.max(out, 3 * Math.max(...effect.keys.map((k) => k.value.v)));
        break;
      case 'boil':
        out = Math.max(out, effect.intensity);
        break;
    }
  }
  return out;
}

/** SMIL for all animations of one element. The first animation is the outermost. */
export function animationMarkup(animations: readonly AnimationSpec[], ctx: AnimationContext): AnimationMarkup {
  let before = '';
  let after = '';
  const inside: string[] = [];
  const defs: string[] = [];
  const live = animations.filter((a) => !a.muted); // Muted: kept in the project, absent from the file.
  // A wrapper holds every animation after it: its filter region must reach as far as they move the paint.
  const reach: number[] = [];
  let r = ctx.bleed ?? 0;
  for (let i = live.length - 1; i >= 0; i--) {
    reach[i] = r;
    r += ctx.box ? spread(live[i]!, ctx.box) : 0;
  }
  for (const [i, spec] of live.entries()) {
    const out = render(spec, { ...ctx, reach: reach[i] });
    if (!out) continue;
    defs.push(...out.defs);
    inside.push(...out.inside);
    if (!out.wrapperSmil.length && !out.wrapperAttrs) continue;
    if (ctx.direct) {
      // No wrapper allowed: everything goes on the element (filters can't, they're skipped).
      inside.push(...out.wrapperSmil);
      continue;
    }
    before += `<g ${GEN}="wrap"${out.wrapperAttrs}>${out.wrapperSmil.join('')}${out.spacer}`;
    after = `</g>${after}`;
  }
  return { before, after, inside: inside.join(''), defs };
}
