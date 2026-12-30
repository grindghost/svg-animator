/**
 * Model → SVG text. A pure function of the document: no DOM, no cleanup of
 * editor UI, because editor UI never lives in the document.
 */
import type { AnimationSpec, ElementNode, NodeId, SvgDocument } from '@/core/model';
import { APP_ID, FORMAT_VERSION, METADATA_ID, type V2Metadata } from './format';
import { idsIn } from './ids';

export interface SerializeOptions {
  /** Embed the editor metadata so the file can be reopened and edited. Default true. */
  metadata?: boolean;
  /** Mark the metadata as clipboard content. */
  clipboard?: boolean;
  /** Indent for readability. Default false (compact). */
  pretty?: boolean;
  /**
   * Extra markup to place inside an animated element (SMIL, phase 4).
   * Receives the element's animations and its export id.
   */
  renderAnimations?: (node: ElementNode, animations: readonly AnimationSpec[]) => string;
}

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function serializeDocument(doc: SvgDocument, options: SerializeOptions = {}): string {
  const root = doc.root;
  if (!root) throw new Error('Nothing to export');
  const { metadata = true, pretty = false, renderAnimations, clipboard = false } = options;

  // Elements that need an id in the file: animated ones and destinations.
  const needsId = new Set<NodeId>([...doc.animatedNodes(), ...doc.destinations.map((d) => d.nodeId)]);
  const exportIds = assignExportIds(doc, needsId);
  const idOf = (node: ElementNode) => exportIds.get(node.id) ?? node.attrs.id;

  const usesXlink = [...doc.walk()].some((n) => n.kind === 'element' && Object.keys(n.attrs).some((k) => k.startsWith('xlink:')));

  const nl = pretty ? '\n' : '';
  const indent = (depth: number) => (pretty ? '  '.repeat(depth) : '');

  const write = (id: NodeId, depth: number): string => {
    const node = doc.get(id);
    if (node.kind === 'text') return escapeText(node.text);

    const attrs: Record<string, string> = { ...node.attrs };
    const exportId = idOf(node);
    if (exportId) attrs.id = exportId;
    if (id === root.id) {
      delete attrs.xmlns;
      attrs.xmlns = 'http://www.w3.org/2000/svg';
      if (usesXlink) attrs['xmlns:xlink'] = 'http://www.w3.org/1999/xlink';
    }
    // xmlns first on the root reads better.
    const ordered = id === root.id ? sortRootAttrs(attrs) : Object.entries(attrs);
    const attrText = ordered.map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join('');

    const parts: string[] = [];
    if (id === root.id && metadata) parts.push(indent(depth + 1) + metadataElement(doc, idOf, clipboard));
    const anims = doc.animationsOf(id);
    if (anims.length && renderAnimations) parts.push(indent(depth + 1) + renderAnimations(node, anims));

    const hasText = node.children.some((c) => doc.get(c).kind === 'text');
    for (const child of node.children) {
      const text = write(child, depth + 1);
      parts.push(hasText ? text : indent(depth + 1) + text);
    }

    if (!parts.length) return `<${node.tag}${attrText}/>`;
    const inner = hasText ? parts.join('') : nl + parts.join(nl) + nl + indent(depth);
    return `<${node.tag}${attrText}>${inner}</${node.tag}>`;
  };

  return write(root.id, 0) + (pretty ? '\n' : '');
}

function sortRootAttrs(attrs: Record<string, string>): [string, string][] {
  const head = ['xmlns', 'xmlns:xlink'];
  return [
    ...head.filter((k) => k in attrs).map((k): [string, string] => [k, attrs[k]!]),
    ...Object.entries(attrs).filter(([k]) => !head.includes(k)),
  ];
}

/** Give `sa-N` ids to nodes that need one and have none, avoiding clashes. */
function assignExportIds(doc: SvgDocument, needsId: Set<NodeId>): Map<NodeId, string> {
  const taken = idsIn(doc.walk());
  const assigned = new Map<NodeId, string>();
  let n = 0;
  for (const node of doc.walk()) {
    if (node.kind !== 'element' || !needsId.has(node.id) || node.attrs.id) continue;
    let id: string;
    do id = `sa-${++n}`;
    while (taken.has(id));
    taken.add(id);
    assigned.set(node.id, id);
  }
  return assigned;
}

function metadataElement(doc: SvgDocument, idOf: (node: ElementNode) => string | undefined, clipboard: boolean): string {
  const animations: V2Metadata['animations'] = {};
  for (const nodeId of doc.animatedNodes()) {
    const id = idOf(doc.element(nodeId));
    if (id) animations[id] = doc.animationsOf(nodeId).map((a) => ({ ...a, params: { ...a.params } }));
  }
  const data: V2Metadata = {
    app: APP_ID,
    version: FORMAT_VERSION,
    animations,
    destinations: doc.destinations.flatMap((d) => {
      const target = idOf(doc.element(d.nodeId));
      if (!target) return [];
      return [{ id: d.id, target, name: d.name, animationId: d.animationId, createdAt: d.createdAt }];
    }),
    ...(clipboard ? { clipboard: true } : {}),
  };
  return `<metadata id="${METADATA_ID}">${escapeText(JSON.stringify(data))}</metadata>`;
}
