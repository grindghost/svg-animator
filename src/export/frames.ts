/**
 * Any instant of an animated SVG, as a still SVG.
 *
 * An SVG drawn on a canvas plays on its own clock, which can't be set from
 * outside. So the file is mounted out of sight, paused, moved to the wanted
 * time, and the values the browser computed are written into a copy that has
 * no animation left. Every frame is exact, however long it takes to draw.
 */
import { apply, formatTransform, invert, matrix, multiply, parseTransform, rectCorners, rectFromPoints, unionRects, type Matrix, type Rect } from '@/core/geometry';
import { GENERATED_ATTR, parseSvgDocument } from '@/io/parse';

const SMIL = 'animate, animateTransform, animateMotion, set';
const SHAPES = 'path, rect, circle, ellipse, line, polyline, polygon, text, image, use';

interface Target {
  live: SVGElement;
  still: SVGElement;
  /** Animated attributes, transforms and motion aside. */
  attrs: Set<string>;
  /** Animated transform attributes (`transform`, `gradientTransform`…). */
  transforms: Set<string>;
  motion: boolean;
}

interface CssTarget {
  live: Element;
  still: SVGElement;
  props: string[];
}

const ctm = (el: Element): Matrix | null => {
  const m = el instanceof SVGGraphicsElement ? el.getScreenCTM() : null;
  return m && matrix(m.a, m.b, m.c, m.d, m.e, m.f);
};
const regular = (m: Matrix) => Math.abs(m.a * m.d - m.b * m.c) > 1e-9;
const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

export class SvgPlayer {
  private host = document.createElement('div');
  private live: SVGSVGElement;
  private still: SVGSVGElement;
  private targets: Target[] = [];
  private css: CssTarget[] = [];
  private cssAnimations: Animation[] = [];

  constructor(svg: string) {
    this.live = document.importNode(parseSvgDocument(svg).documentElement, true) as unknown as SVGSVGElement;
    // Laid out but never seen. Opacity on the host is not inherited, unlike visibility.
    this.host.setAttribute('aria-hidden', 'true');
    Object.assign(this.host.style, { position: 'fixed', left: '0', top: '0', width: '1000px', height: '1000px', overflow: 'hidden', opacity: '0', pointerEvents: 'none', zIndex: '-1' });
    const shadow = this.host.attachShadow({ mode: 'open' });
    shadow.appendChild(this.live);
    this.still = this.live.cloneNode(true) as SVGSVGElement;
    document.body.appendChild(this.host);
    this.live.pauseAnimations();

    const lives = [this.live, ...this.live.querySelectorAll<SVGElement>('*')];
    const stills = [this.still, ...this.still.querySelectorAll<SVGElement>('*')];
    const twin = new Map<Element, SVGElement>(lives.map((el, i) => [el, stills[i]!]));

    const byElement = new Map<Element, Target>();
    for (const anim of this.live.querySelectorAll<SVGAnimationElement>(SMIL)) {
      const live = anim.targetElement as SVGElement | null;
      const still = live && twin.get(live);
      if (!live || !still) continue;
      let t = byElement.get(live);
      if (!t) byElement.set(live, (t = { live, still, attrs: new Set(), transforms: new Set(), motion: false }));
      const name = anim.getAttribute('attributeName') ?? '';
      if (anim.localName === 'animateMotion') t.motion = true;
      else if (anim.localName === 'animateTransform') t.transforms.add(name || 'transform');
      else if (name) t.attrs.add(name);
    }
    this.targets = [...byElement.values()];

    // CSS animations the file brought with it.
    for (const a of shadow.getAnimations()) {
      const effect = a.effect;
      if (!(effect instanceof KeyframeEffect) || !effect.target || effect.pseudoElement) continue;
      const still = twin.get(effect.target);
      if (!still) continue;
      a.pause();
      this.cssAnimations.push(a);
      const props = new Set(effect.getKeyframes().flatMap((k) => Object.keys(k)));
      for (const k of ['offset', 'computedOffset', 'easing', 'composite']) props.delete(k);
      this.css.push({ live: effect.target, still, props: [...props].map(kebab) });
    }

    for (const el of this.still.querySelectorAll(SMIL)) el.remove();
    for (const el of this.still.querySelectorAll('metadata')) el.remove();
  }

  dispose(): void {
    this.host.remove();
  }

  /** The artboard's size, in the drawing's units. */
  get size(): { width: number; height: number } {
    const box = this.live.viewBox.baseVal;
    return box && box.width > 0 && box.height > 0 ? { width: box.width, height: box.height } : { width: 800, height: 600 };
  }

  /** Go to `time`, in seconds. */
  seek(time: number): void {
    this.live.setCurrentTime(time);
    for (const a of this.cssAnimations) a.currentTime = time * 1000;
  }

  /** The drawing as it is now, without animations, to be shown at `width` × `height` pixels. */
  snapshot(width: number, height: number): string {
    for (const t of this.targets) {
      const style = getComputedStyle(t.live);
      for (const name of t.attrs) {
        // A gradient stop's `offset` shares its name with the CSS shorthand for motion paths.
        const css = name === 'offset' ? '' : style.getPropertyValue(name);
        if (css) t.still.style.setProperty(name, css);
        else {
          const value = animatedValue(t.live, name);
          if (value !== null) t.still.setAttribute(name, value);
        }
      }
      for (const name of t.transforms) {
        if (name === 'transform' && t.motion) continue;
        const list = (t.live as unknown as Record<string, SVGAnimatedTransformList | undefined>)[name]?.animVal;
        if (!list) continue;
        let m = matrix(1, 0, 0, 1, 0, 0);
        for (let i = 0; i < list.numberOfItems; i++) {
          const n = list.getItem(i).matrix;
          m = multiply(m, matrix(n.a, n.b, n.c, n.d, n.e, n.f));
        }
        t.still.setAttribute(name, cssMatrix(m));
      }
      if (t.motion) {
        // Motion has no attribute to read: measure where the element ended up in its parent.
        const parent = t.live.parentElement && ctm(t.live.parentElement);
        const own = ctm(t.live);
        if (parent && own && regular(parent)) t.still.setAttribute('transform', cssMatrix(multiply(invert(parent), own)));
      }
    }
    for (const c of this.css) {
      const style = getComputedStyle(c.live);
      for (const p of c.props) c.still.style.setProperty(p, style.getPropertyValue(p), 'important');
      c.still.style.setProperty('animation', 'none', 'important');
    }
    this.still.setAttribute('width', String(width));
    this.still.setAttribute('height', String(height));
    return new XMLSerializer().serializeToString(this.still);
  }

  /**
   * Everything the drawing covers over `seconds`, in its own units: shapes
   * with their strokes and filters, wherever the animations take them.
   */
  bounds(seconds: number): Rect | null {
    const shapes = [...this.live.querySelectorAll<SVGGraphicsElement>(SHAPES)].filter(
      (el) => !el.hasAttribute(GENERATED_ATTR) && !el.closest('defs, clipPath, mask, pattern, marker, symbol'),
    );
    if (!shapes.length) return null;
    const samples = seconds > 0 ? Math.round(Math.min(240, Math.max(24, 20000 / shapes.length))) : 1;
    let all: Rect | null = null;
    for (let i = 0; i < samples; i++) {
      this.seek((seconds * i) / samples);
      const root = ctm(this.live);
      if (!root) return null;
      const toRoot = invert(root);
      for (const el of shapes) {
        const box = this.paintedBox(el, toRoot);
        if (box) all = all ? unionRects([all, box]) : box;
      }
    }
    return all;
  }

  private paintedBox(el: SVGGraphicsElement, toRoot: Matrix): Rect | null {
    const m = ctm(el);
    if (!m) return null;
    let b: DOMRect;
    try {
      b = el.getBBox();
    } catch {
      return null;
    }
    const style = getComputedStyle(el);
    if (style.display === 'none' || (!b.width && !b.height)) return null;
    const full = multiply(toRoot, m);
    const markers = [style.markerStart, style.markerMid, style.markerEnd].some((v) => v && v !== 'none');
    const stroke = style.stroke && style.stroke !== 'none' ? parseFloat(style.strokeWidth) || 0 : 0;
    const pad = stroke * (markers ? 4 : style.strokeLinejoin === 'miter' && el.localName !== 'rect' ? 1 : 0.5);
    let box: Rect | null = mapRect({ x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad }, full);

    for (let cur: Element | null = el; cur && cur !== this.live && box; cur = cur.parentElement) {
      const space = cur === el ? m : ctm(cur);
      if (!space) continue;
      const s = getComputedStyle(cur);
      const toUser = multiply(toRoot, space);
      const clip = this.referenced(s.clipPath);
      const hole = clip && clipBox(clip);
      if (hole) box = intersect(box, mapRect(hole, toUser));
      const filter = this.referenced(s.filter);
      if (filter && box) box = grow(box, filterReach(filter) * scaleOf(toUser));
    }
    return box;
  }

  private referenced(value: string): Element | null {
    const id = value?.match(/url\(["']?[^#"')]*#([^"')]+)["']?\)/)?.[1];
    return id ? this.live.querySelector(`[id="${CSS.escape(id)}"]`) : null;
  }
}

const cssMatrix = (m: Matrix) => {
  const f = (v: number) => String(Math.round(v * 1e6) / 1e6);
  return formatTransform(m) ? `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map(f).join(' ')})` : '';
};

const mapRect = (r: Rect, m: Matrix): Rect => rectFromPoints(rectCorners(r).map((p) => apply(m, p)));
const grow = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, width: r.width + 2 * by, height: r.height + 2 * by });

function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** Bounds of a clip path's shapes, in the clipped element's space; null when they can't be told. */
function clipBox(clip: Element): Rect | null {
  if (clip.getAttribute('clipPathUnits') === 'objectBoundingBox' || clip.hasAttribute('transform')) return null;
  const boxes: Rect[] = [];
  for (const el of clip.children) {
    if (!(el instanceof SVGGraphicsElement)) continue;
    const b = el.getBBox();
    boxes.push(mapRect(b, parseTransform(el.getAttribute('transform'))));
  }
  return boxes.length ? unionRects(boxes) : null;
}

/** How far a filter paints beyond its source, at this instant. */
function filterReach(filter: Element): number {
  let reach = 0;
  const num = (el: Element, name: string) => Math.max(0, ...(animatedValue(el as SVGElement, name) ?? '0').split(/[\s,]+/).map((v) => Math.abs(Number(v)) || 0));
  for (const fe of filter.children) {
    switch (fe.localName) {
      case 'feGaussianBlur':
        reach += 3 * num(fe, 'stdDeviation');
        break;
      case 'feDropShadow':
        reach += 3 * num(fe, 'stdDeviation') + Math.max(num(fe, 'dx'), num(fe, 'dy'));
        break;
      case 'feOffset':
        reach += Math.max(num(fe, 'dx'), num(fe, 'dy'));
        break;
      case 'feDisplacementMap':
        reach += num(fe, 'scale') / 2;
        break;
      case 'feMorphology':
        reach += num(fe, 'radius');
        break;
    }
  }
  return reach;
}

/** Current value of an attribute that CSS doesn't know, as text; null if the browser doesn't expose it. */
function animatedValue(el: SVGElement, name: string): string | null {
  const own = el as unknown as Record<string, { animVal?: unknown } | undefined>;
  // Pairs of numbers: `stdDeviation` is exposed as stdDeviationX and stdDeviationY.
  const x = own[`${name}X`]?.animVal;
  const y = own[`${name}Y`]?.animVal;
  if (typeof x === 'number' && typeof y === 'number') return `${x} ${y}`;
  if (name === 'points') {
    const points = (el as SVGPolygonElement).animatedPoints;
    return points ? Array.from({ length: points.numberOfItems }, (_, i) => points.getItem(i)).map((p) => `${p.x},${p.y}`).join(' ') : null;
  }
  const v = own[name]?.animVal;
  if (typeof v === 'number' || typeof v === 'string') return String(v);
  if (v instanceof SVGLength) return v.valueAsString;
  if (v instanceof SVGRect) return `${v.x} ${v.y} ${v.width} ${v.height}`;
  return null;
}
