/**
 * Reading files written by SVG Animator v1.
 *
 * v1 stored animations as CSS: every animation wrapped its element in a
 * `<g class="anim-wrapper" style="animation: …">`, with the keyframes in a
 * `<style data-anikit>`. The animation list itself (type, duration, params)
 * lives in a JSON `<metadata>` (exported SVG) or in the `.svganim` project.
 *
 * Migration undoes the CSS scaffolding on the parsed DOM, so the element
 * tree comes back to what the user drew, and returns the animation list
 * keyed by SVG id, ready to attach to the model.
 */
import type { AnimationSpec, ParamValue } from '@/core/model';

interface V1AnimationEntry {
  type?: string;
  speed?: string | number;
  animationName?: string;
  params?: Record<string, ParamValue>;
  originalPosition?: Record<string, string | number | undefined>;
}

interface V1Destination {
  id?: string;
  elementId?: string;
  name?: string;
  specificAnimationId?: string;
  createdAt?: string;
}

export interface V1Store {
  animations: Record<string, Record<string, V1AnimationEntry>>;
  destinations: Record<string, V1Destination>;
}

export interface MigratedDestination {
  svgId: string;
  name: string;
  animationId?: string;
  createdAt: string;
}

export interface V1Migration {
  animations: Map<string, AnimationSpec[]>;
  destinations: MigratedDestination[];
  warnings: string[];
}

/** v1's auto-generated ids, e.g. `id-k3j9x0a1b`. */
export const V1_AUTO_ID = /^id-[a-z0-9]{9}$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Normalize the three v1 metadata shapes:
 * - exported SVG: `{version, animations: {animations, namedDestinations}}`
 * - .svganim metadata: `{version, animations, namedDestinations, …}`
 * - raw localStorage: `{animations, namedDestinations}`
 */
export function readV1Store(json: unknown): V1Store | null {
  if (!isObject(json)) return null;
  const holder = isObject(json.animations) && isObject(json.animations.animations) ? json.animations : json;
  if (!isObject(holder.animations)) return null;
  const named = holder.namedDestinations ?? json.namedDestinations;
  const destinations = isObject(named) && isObject(named.destinations) ? named.destinations : {};
  return {
    animations: holder.animations as V1Store['animations'],
    destinations: destinations as V1Store['destinations'],
  };
}

export function looksLikeV1(root: Element): boolean {
  return !!root.querySelector('style[data-anikit], g.anim-wrapper, [data-offset-path-animation]');
}

let seq = 0;
const newAnimationId = () => `a${Date.now().toString(36)}${(++seq).toString(36)}`;

export function migrateV1(root: Element, store: V1Store | null): V1Migration {
  const warnings: string[] = [];
  const styles = Array.from(root.querySelectorAll('style[data-anikit]'));
  const styleText = new Map(styles.map((s) => [s.id, s.textContent ?? '']));

  // 1. Animation list from metadata.
  const animations = new Map<string, AnimationSpec[]>();
  const idMap = new Map<string, string>(); // v1 animation id → v2 id
  for (const [svgId, entries] of Object.entries(store?.animations ?? {})) {
    if (!isObject(entries)) continue;
    const specs: AnimationSpec[] = [];
    for (const [v1Id, entry] of Object.entries(entries)) {
      const spec = toSpec(entry, styleText);
      if (!spec) continue;
      idMap.set(v1Id, spec.id);
      specs.push(spec);
    }
    if (specs.length) animations.set(svgId, specs);
  }

  const destinations: MigratedDestination[] = [];
  for (const [key, raw] of Object.entries(store?.destinations ?? {})) {
    if (!isObject(raw)) continue;
    const d = raw as V1Destination;
    const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
    const svgId = str(d.elementId) ?? key;
    const animationId = str(d.specificAnimationId);
    destinations.push({
      svgId,
      name: str(d.name) ?? svgId,
      animationId: animationId ? idMap.get(animationId) : undefined,
      createdAt: str(d.createdAt) ?? new Date().toISOString(),
    });
  }

  if (!store && (styles.length || root.querySelector('g.anim-wrapper'))) {
    warnings.push('This file was animated with v1 but has no animation data; the animations could not be recovered.');
  }

  // 2. Undo the CSS scaffolding.
  const anikitNames = new Set(styleText.keys());
  for (const style of styles) style.remove();

  // Innermost wrappers first so nested wrappers collapse cleanly.
  const wrappers = Array.from(root.querySelectorAll('g.anim-wrapper')).reverse();
  for (const wrapper of wrappers) unwrap(wrapper);

  for (const filter of Array.from(root.querySelectorAll('filter[id^="boilEffect-"]'))) filter.remove();

  for (const el of Array.from(root.querySelectorAll('[data-offset-path-animation]'))) restoreOffsetPathElement(el);

  for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
    cleanClasses(el, anikitNames);
    cleanInlineAnimation(el, anikitNames);
    for (const attr of Array.from(el.attributes)) {
      if (/^data-(boiled-filter-id|offset-path-animation|original-|temp-|rail-name|animation-name)/.test(attr.name)) {
        el.removeAttribute(attr.name);
      }
    }
  }

  // Remove the <defs> v1 created for boiled filters if it ended up empty.
  for (const defs of Array.from(root.querySelectorAll('defs'))) {
    if (!defs.children.length && V1_AUTO_ID.test(defs.id)) defs.remove();
  }

  return { animations, destinations, warnings };
}

function toSpec(raw: unknown, styleText: Map<string, string>): AnimationSpec | null {
  if (!isObject(raw)) return null;
  const entry = raw as V1AnimationEntry;
  if (typeof entry.type !== 'string' || entry.type === 'none') return null;
  const params: Record<string, ParamValue> = {};
  if (isObject(entry.params)) {
    for (const [k, v] of Object.entries(entry.params)) {
      if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') params[k] = v;
    }
  }

  let duration = parseFloat(String(entry.speed ?? ''));
  if (entry.type === 'offset-path') {
    // v1: duration = 8 / speed; the rail's path only survives in the keyframes.
    const speed = Number(params.speed) || 1;
    duration = 8 / speed;
    const css = typeof entry.animationName === 'string' ? styleText.get(entry.animationName) : undefined;
    const path = css?.match(/path\(\s*'([^']+)'\s*\)/)?.[1];
    if (path) params.path = path;
  }
  if (!(duration > 0)) duration = 1;

  return { id: newAnimationId(), type: entry.type, duration, params, origin: 'v1' };
}

function unwrap(wrapper: Element): void {
  const parent = wrapper.parentNode;
  if (!parent) return;
  // A wrapper that carries a real transform keeps existing as a plain group.
  if (wrapper.hasAttribute('transform')) {
    wrapper.classList.remove('anim-wrapper', 'temp-anim');
    wrapper.removeAttribute('style');
    wrapper.removeAttribute('filter');
    return;
  }
  while (wrapper.firstChild) parent.insertBefore(wrapper.firstChild, wrapper);
  wrapper.remove();
}

/** v1 zeroed the position of path-following elements; put it back. */
function restoreOffsetPathElement(el: Element): void {
  const tag = el.localName;
  const restore = (attr: string) => {
    const value = el.getAttribute(`data-original-${attr}`);
    if (value !== null) el.setAttribute(attr, value);
  };
  if (tag === 'circle' || tag === 'ellipse') ['cx', 'cy'].forEach(restore);
  else if (['rect', 'image', 'use', 'text', 'svg', 'foreignObject'].includes(tag)) ['x', 'y'].forEach(restore);
  const transform = el.getAttribute('data-original-transform');
  if (transform !== null) {
    if (transform) el.setAttribute('transform', transform);
    else el.removeAttribute('transform');
  }
}

function cleanClasses(el: Element, anikitNames: Set<string>): void {
  if (!el.hasAttribute('class')) return;
  const kept = (el.getAttribute('class') ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .filter(
      (c) =>
        !anikitNames.has(c) &&
        !/^(application-animation-class|.+-animation-class|temp-anim|selected-element|anim-wrapper|wrapping-group|offset-path-.+)$/.test(c),
    );
  if (kept.length) el.setAttribute('class', kept.join(' '));
  else el.removeAttribute('class');
}

/** v1 put `animation` and `transform-origin` inline on clipPath shapes. */
function cleanInlineAnimation(el: Element, anikitNames: Set<string>): void {
  const style = el.getAttribute('style');
  if (!style || !/animation/.test(style)) return;
  const usesAnikit = [...anikitNames].some((n) => style.includes(n));
  if (!usesAnikit) return;
  const kept = style
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d && !/^(animation(-[a-z-]+)?|transform-origin|transform-box)\s*:/i.test(d));
  if (kept.length) el.setAttribute('style', kept.join('; '));
  else el.removeAttribute('style');
}
