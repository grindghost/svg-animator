/**
 * SVG text → document subtree, with sanitizing.
 *
 * Imported files are untrusted: anything that can run code or reach the
 * network on its own is dropped here, before it ever touches the page.
 * The rules are an allowlist where it matters (URLs) and a blocklist for
 * elements, because SVG has too many legitimate elements to enumerate.
 */
import { SubtreeBuilder, type ElementNode, type Subtree } from '@/core/model';

export const SVG_NS = 'http://www.w3.org/2000/svg';
export const XLINK_NS = 'http://www.w3.org/1999/xlink';
export const XML_NS = 'http://www.w3.org/XML/1998/namespace';

/** Elements that can run script, embed foreign documents, or are editor junk. */
const DROPPED_ELEMENTS = new Set(['script', 'foreignobject', 'iframe', 'embed', 'object', 'handler', 'listener']);

const SMIL_ELEMENTS = new Set(['animate', 'set', 'animatetransform', 'animatemotion', 'animatecolor']);

/** Elements whose text content is meaningful. */
const TEXT_ELEMENTS = new Set(['text', 'tspan', 'textpath', 'style', 'title', 'desc']);

const URL_ATTRS = new Set(['href', 'xlink:href']);

/** Marks SMIL that v2 generated at export; regenerated from the model, so dropped on import. */
export const GENERATED_ATTR = 'data-sa-generated';

export interface ParseResult {
  subtree: Subtree;
  /** Raw text of every <metadata> element (they are not kept in the tree). */
  metadata: string[];
  /** Human-readable notes about what was removed. */
  warnings: string[];
}

export class SvgParseError extends Error {}

export function parseSvgDocument(text: string): Document {
  const dom = new DOMParser().parseFromString(text, 'image/svg+xml');
  const error = dom.querySelector('parsererror');
  if (error) throw new SvgParseError(`This file is not valid SVG: ${error.textContent?.trim().split('\n')[0] ?? ''}`);
  const root = dom.documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== SVG_NS) {
    throw new SvgParseError('This file does not contain an <svg> root element.');
  }
  return dom;
}

export function parseSvg(text: string): ParseResult {
  return domToSubtree(parseSvgDocument(text).documentElement);
}

/** Convert a parsed (and possibly migrated) <svg> element to a subtree. */
export function domToSubtree(rootEl: Element): ParseResult {
  const builder = new SubtreeBuilder();
  const metadata: string[] = [];
  const removed = new Map<string, number>();
  const note = (what: string): void => {
    removed.set(what, (removed.get(what) ?? 0) + 1);
  };

  const visit = (el: Element, parent: ElementNode | null): void => {
    const name = el.localName.toLowerCase();

    if (name === 'metadata' && el.namespaceURI === SVG_NS) {
      metadata.push(el.textContent ?? '');
      return;
    }
    if (el.namespaceURI !== SVG_NS) return; // Inkscape/Sodipodi/HTML: editor data, not drawing
    if (DROPPED_ELEMENTS.has(name)) return note(`<${el.localName}>`);
    if (el.hasAttribute(GENERATED_ATTR)) {
      // Animation wrappers: keep what they wrap, drop the wrapper.
      if (el.getAttribute(GENERATED_ATTR) === 'wrap') {
        for (const child of Array.from(el.children)) visit(child, parent);
      }
      return;
    }
    if (SMIL_ELEMENTS.has(name) && isDangerousSmil(el)) return note('unsafe animation');

    const attrs: Record<string, string> = {};
    for (const attr of Array.from(el.attributes)) {
      const key = qualifiedName(attr);
      if (key === null) continue;
      if (/^on/i.test(attr.localName)) {
        note('event handler');
        continue;
      }
      if (URL_ATTRS.has(key) && !isSafeUrl(attr.value)) {
        note('unsafe link');
        continue;
      }
      attrs[key] = key === 'style' ? sanitizeCss(attr.value) : attr.value;
    }

    const node = builder.element(el.tagName, attrs, parent);
    const keepText = TEXT_ELEMENTS.has(name);

    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1) visit(child as Element, node);
      else if (keepText && (child.nodeType === 3 || child.nodeType === 4)) {
        const value = child.nodeValue ?? '';
        builder.text(name === 'style' ? sanitizeCss(value) : value, node);
      }
    }
  };

  visit(rootEl, null);
  const root = builder.nodes[0] as ElementNode;
  ensureViewBox(root);

  const warnings = [...removed].map(([what, count]) => `Removed ${count} ${what}${count > 1 ? 's' : ''}`);
  return {
    subtree: { rootId: root.id, nodes: builder.nodes, animations: {}, destinations: [] },
    metadata,
    warnings,
  };
}

/**
 * Qualified attribute name, or null for attributes we don't keep:
 * namespace declarations (regenerated at export) and foreign namespaces.
 */
function qualifiedName(attr: Attr): string | null {
  if (attr.name === 'xmlns' || attr.prefix === 'xmlns') return null;
  if (!attr.namespaceURI) return attr.localName;
  if (attr.namespaceURI === XLINK_NS) return `xlink:${attr.localName}`;
  if (attr.namespaceURI === XML_NS) return `xml:${attr.localName}`;
  return null;
}

const SAFE_DATA_URL = /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i;

export function isSafeUrl(value: string): boolean {
  const url = value.trim();
  if (url.startsWith('#')) return true;
  if (SAFE_DATA_URL.test(url)) return true;
  return /^https?:\/\//i.test(url);
}

/** SMIL can rewrite links or handlers into script; block those targets. */
function isDangerousSmil(el: Element): boolean {
  const target = (el.getAttribute('attributeName') ?? '').trim().toLowerCase();
  if (/^on/.test(target) || target === 'href' || target === 'xlink:href') return true;
  return ['to', 'from', 'values', 'by'].some((a) => /javascript:/i.test(el.getAttribute(a) ?? ''));
}

/** Drop @import (network) and script URLs from CSS. */
export function sanitizeCss(css: string): string {
  return css
    .replace(/@import[^;]*;?/gi, '')
    .replace(/url\(\s*(['"]?)\s*(?:javascript|vbscript):[^)]*\)/gi, 'none');
}

/** A root without viewBox can't be scaled to fit; derive it from width/height. */
function ensureViewBox(root: ElementNode): void {
  if (root.attrs.viewBox) return;
  const w = parseFloat(root.attrs.width ?? '');
  const h = parseFloat(root.attrs.height ?? '');
  const isAbsolute = (v: string | undefined) => !v || !v.trim().endsWith('%');
  if (w > 0 && h > 0 && isAbsolute(root.attrs.width) && isAbsolute(root.attrs.height)) {
    root.attrs.viewBox = `0 0 ${w} ${h}`;
  }
}
