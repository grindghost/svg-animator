/**
 * Keeps a live DOM copy of the document inside a container (a shadow root
 * in the app, so the user's CSS and ids can't leak into the editor UI).
 * Applies change events incrementally instead of re-rendering everything.
 */
import type { DocChange, NodeId, SvgDocument } from '@/core/model';
import { SVG_NS, XLINK_NS, XML_NS } from '@/io/parse';

export class SvgRenderer {
  private domById = new Map<NodeId, Node>();
  private idByDom = new WeakMap<Node, NodeId>();
  private unsubscribe: () => void;
  rootElement: SVGSVGElement | null = null;

  constructor(
    private readonly doc: SvgDocument,
    private readonly container: Element | ShadowRoot,
    private readonly onRootChange?: (root: SVGSVGElement | null) => void,
  ) {
    this.unsubscribe = doc.subscribe((change) => this.apply(change));
    this.mountRoot();
  }

  dispose(): void {
    this.unsubscribe();
    this.rootElement?.remove();
    this.domById.clear();
  }

  /** Node id of a rendered DOM node (for hit-testing). */
  nodeIdOf(node: Node | null): NodeId | null {
    for (let cur = node; cur; cur = cur.parentNode) {
      const id = this.idByDom.get(cur);
      if (id) return id;
    }
    return null;
  }

  domOf(id: NodeId): Node | undefined {
    return this.domById.get(id);
  }

  private apply(change: DocChange): void {
    switch (change.type) {
      case 'reset':
        this.mountRoot();
        break;
      case 'attrs': {
        const el = this.domById.get(change.id) as Element | undefined;
        if (!el) return;
        const attrs = this.doc.element(change.id).attrs;
        for (const key of change.keys) setAttr(el, key, attrs[key] ?? null);
        break;
      }
      case 'text': {
        const dom = this.domById.get(change.id);
        const node = this.doc.get(change.id);
        if (dom && node.kind === 'text') dom.nodeValue = node.text;
        break;
      }
      case 'children':
        this.syncChildren(change.id);
        break;
      default:
        break; // animations and destinations have no direct DOM effect (yet)
    }
  }

  private mountRoot(): void {
    this.rootElement?.remove();
    this.domById.clear();
    const root = this.doc.rootId;
    this.rootElement = root ? (this.build(root) as SVGSVGElement) : null;
    if (this.rootElement) this.container.appendChild(this.rootElement);
    this.onRootChange?.(this.rootElement);
  }

  private build(id: NodeId): Node {
    const node = this.doc.get(id);
    let dom: Node;
    if (node.kind === 'text') {
      dom = document.createTextNode(node.text);
    } else {
      const el = document.createElementNS(SVG_NS, node.tag);
      for (const [key, value] of Object.entries(node.attrs)) setAttr(el, key, value);
      for (const child of node.children) el.appendChild(this.build(child));
      dom = el;
    }
    this.domById.set(id, dom);
    this.idByDom.set(dom, id);
    return dom;
  }

  /** Make the DOM children of `id` match the model, reusing existing nodes. */
  private syncChildren(id: NodeId): void {
    const parent = this.domById.get(id) as Element | undefined;
    if (!parent || !this.doc.has(id)) return;
    const wanted = this.doc.element(id).children.map((childId) => this.domById.get(childId) ?? this.build(childId));

    wanted.forEach((dom, i) => {
      if (parent.childNodes[i] !== dom) parent.insertBefore(dom, parent.childNodes[i] ?? null);
    });
    while (parent.childNodes.length > wanted.length) {
      const extra = parent.lastChild!;
      parent.removeChild(extra);
      this.forget(extra);
    }
  }

  /** Drop map entries of a DOM subtree no longer in the document. */
  private forget(dom: Node): void {
    const id = this.idByDom.get(dom);
    if (id && !this.doc.has(id)) this.domById.delete(id);
    dom.childNodes.forEach((child) => this.forget(child));
  }
}

function setAttr(el: Element, key: string, value: string | null): void {
  const ns = key.startsWith('xlink:') ? XLINK_NS : key.startsWith('xml:') ? XML_NS : null;
  if (value === null) {
    if (ns) el.removeAttributeNS(ns, key.slice(key.indexOf(':') + 1));
    else el.removeAttribute(key);
  } else if (ns) el.setAttributeNS(ns, key, value);
  else el.setAttribute(key, value);
}
