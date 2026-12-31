/**
 * Bridge between the model and the rendered DOM: measuring elements on
 * screen and hit-testing. Coordinates are canvas pixels (relative to the
 * canvas element's top-left), the space the overlay draws in.
 */
import { invert, matrix, multiply, parseTransform, rectCorners, rectFromPoints, translate, type Matrix, type Point, type Rect } from '@/core/geometry';
import type { NodeId } from '@/core/model';
import { clipOwner } from '@/core/clip';
import type { SvgRenderer } from '@/render/renderer';
import { doc, inspectorOpen, layersOpen, panelsVisible } from '@/state/editor';
import type { Viewport } from '@/state/view';

let renderer: SvgRenderer | null = null;
let canvasEl: HTMLElement | null = null;

export function attachStage(r: SvgRenderer | null, canvas: HTMLElement | null): void {
  renderer = r;
  canvasEl = canvas;
}

export const getRenderer = () => renderer;
export const getCanvas = () => canvasEl;

function canvasOrigin(): Point {
  const r = canvasEl?.getBoundingClientRect();
  return { x: r?.left ?? 0, y: r?.top ?? 0 };
}

const fromDom = (m: DOMMatrix | SVGMatrix) => matrix(m.a, m.b, m.c, m.d, m.e, m.f);

function graphics(id: NodeId): SVGGraphicsElement | null {
  const dom = renderer?.domOf(id);
  return dom instanceof SVGGraphicsElement ? dom : null;
}

/**
 * Clip shape user space → canvas: the clipped element's user space, then the
 * clipPath's own transform (and its bounding box in objectBoundingBox units),
 * then the shape's transform. The browser measures it as if it sat in <defs>.
 */
function clipShapeToCanvas(id: NodeId, owner: NodeId): Matrix | null {
  const ownerSpace = elementToCanvas(owner);
  if (!ownerSpace) return null;
  const clip = doc.element(doc.get(id).parent!);
  let m = multiply(ownerSpace, parseTransform(clip.attrs.transform));
  if (clip.attrs.clipPathUnits === 'objectBoundingBox') {
    const b = localBox(owner);
    if (!b) return null;
    m = multiply(m, matrix(b.width, 0, 0, b.height, b.x, b.y));
  }
  return multiply(m, parseTransform(doc.element(id).attrs.transform));
}

/** Element user space → canvas pixels (includes the element's own transform). */
export function elementToCanvas(id: NodeId): Matrix | null {
  const owner = doc.has(id) ? clipOwner(doc, id) : null;
  if (owner) return clipShapeToCanvas(id, owner);
  const ctm = graphics(id)?.getScreenCTM();
  if (!ctm) return null;
  const o = canvasOrigin();
  return multiply(translate(-o.x, -o.y), fromDom(ctm));
}

/** Parent user space of `id` → canvas pixels: where the element's `transform` applies. */
export function parentToCanvas(id: NodeId): Matrix | null {
  const m = elementToCanvas(id);
  if (!m) return null;
  return multiply(m, invert(parseTransform(doc.element(id).attrs.transform)));
}

/** Element user space → root user space (to move an element across groups). */
export function elementToRoot(id: NodeId): Matrix | null {
  const m = elementToCanvas(id);
  const root = doc.rootId ? elementToCanvas(doc.rootId) : null;
  return m && root ? multiply(invert(root), m) : null;
}

/** The element's geometry box in its own user space (before its transform). */
export function localBox(id: NodeId): Rect | null {
  const el = graphics(id);
  if (!el) return null;
  try {
    const b = el.getBBox();
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  } catch {
    return null;
  }
}

/** The element's bounding box corners on the canvas (a rotated element gives a rotated quad). */
export function canvasQuad(id: NodeId): Point[] | null {
  const el = graphics(id);
  const m = elementToCanvas(id);
  if (!el || !m) return null;
  let box: DOMRect;
  try {
    box = el.getBBox();
  } catch {
    return null; // not rendered (display: none)
  }
  return rectCorners(box).map((p) => ({ x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f }));
}

/**
 * The element's bounds in its parent's user space: its geometry box through
 * its own `transform`. Animation pivots are computed from it.
 */
/**
 * How far an element paints outside its geometry, in its parent's units:
 * half its stroke (whole stroke and more with corners and line ends), and
 * whatever its own filter adds (`filterExtent`, in its own units).
 */
export function paintBleed(id: NodeId, filterExtent: number): number {
  const el = graphics(id);
  if (!el) return filterExtent;
  const style = getComputedStyle(el);
  const width = style.stroke && style.stroke !== 'none' ? parseFloat(style.strokeWidth) || 0 : 0;
  const ends = ['markerStart', 'markerMid', 'markerEnd'].some((k) => {
    const v = style[k as 'markerStart'];
    return v && v !== 'none';
  });
  const own = parseTransform(doc.element(id).attrs.transform);
  const scale = Math.sqrt(Math.abs(own.a * own.d - own.b * own.c)) || 1;
  return (width * (ends ? 4 : 2) + filterExtent) * scale;
}

export function parentSpaceBox(id: NodeId): Rect | null {
  const el = graphics(id);
  if (!el) return null;
  let box: DOMRect;
  try {
    box = el.getBBox();
  } catch {
    return null;
  }
  if (!box.width && !box.height && !box.x && !box.y) return null;
  const own = parseTransform(doc.element(id).attrs.transform);
  return rectFromPoints(rectCorners(box).map((p) => ({ x: own.a * p.x + own.c * p.y + own.e, y: own.b * p.x + own.d * p.y + own.f })));
}

export function canvasBox(id: NodeId): Rect | null {
  const quad = canvasQuad(id);
  return quad ? rectFromPoints(quad) : null;
}

const HIT_TOLERANCE = 4;
const PROBES: [number, number][] = [
  [HIT_TOLERANCE, 0], [-HIT_TOLERANCE, 0], [0, HIT_TOLERANCE], [0, -HIT_TOLERANCE],
  [HIT_TOLERANCE, HIT_TOLERANCE], [-HIT_TOLERANCE, -HIT_TOLERANCE], [HIT_TOLERANCE, -HIT_TOLERANCE], [-HIT_TOLERANCE, HIT_TOLERANCE],
];

/**
 * Model node under a pointer event (the deepest rendered node). When the
 * pointer lands on empty space, nearby points are tried so thin lines and
 * small shapes are easy to grab.
 */
export function nodeAtEvent(e: Event): NodeId | null {
  if (!renderer) return null;
  const target = e.composedPath()[0];
  const direct = target instanceof Node ? renderer.nodeIdOf(target) : null;
  if (direct && direct !== doc.rootId) return direct;
  if (!(e instanceof MouseEvent)) return direct;
  const shadow = renderer.rootElement?.getRootNode();
  if (!(shadow instanceof ShadowRoot)) return direct;
  for (const [dx, dy] of PROBES) {
    const near = renderer.nodeIdOf(shadow.elementFromPoint(e.clientX + dx, e.clientY + dy));
    if (near && near !== doc.rootId) return near;
  }
  return direct;
}

/** Free area of the canvas around the floating panels. */
export function viewport(): Viewport {
  const r = canvasEl?.getBoundingClientRect();
  const visible = panelsVisible.value;
  const css = getComputedStyle(document.documentElement);
  const panelW = parseFloat(css.getPropertyValue('--panel-w')) || 260;
  const inspectorW = parseFloat(css.getPropertyValue('--inspector-w')) || panelW;
  const gap = 24;
  return {
    width: r?.width ?? window.innerWidth,
    height: r?.height ?? window.innerHeight,
    insets: {
      top: visible ? 84 : gap,
      bottom: visible ? 88 : gap,
      left: visible && layersOpen.value ? panelW + 36 : gap,
      right: visible && inspectorOpen.value ? inspectorW + 36 : gap,
    },
  };
}
