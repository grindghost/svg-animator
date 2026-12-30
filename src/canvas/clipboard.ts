/**
 * Copy and paste as SVG text, through the system clipboard.
 *
 * Copied content is a standalone SVG: the selected elements with their
 * position baked in root user space, the gradients/clips/etc. they use, and
 * the editor metadata so animations survive. That means it pastes into
 * another tab, another document, or another app that reads SVG.
 */
import { formatTransform, invert, multiply, parseTransform, type Matrix } from '@/core/geometry';
import { reidentify, sliceSubtree, SvgDocument, type ElementNode, type NodeId, type SvgNode, type Subtree } from '@/core/model';
import { dedupeIds, idsIn, referencedIds } from '@/io/ids';
import { importText } from '@/io/import';
import { serializeDocument } from '@/io/serialize';

/** Maps an element's user space to the root's; null when it can't be measured. */
export type ToRoot = (id: NodeId) => Matrix | null;

/** Serialize `ids` (and the definitions they reference) for the clipboard. */
export function buildClipboard(doc: SvgDocument, ids: readonly NodeId[], toRoot: ToRoot): string {
  const built = selectionDocument(doc, ids, toRoot);
  return built ? serializeDocument(built.doc, { clipboard: true }) : '';
}

export interface SelectionDocument {
  doc: SvgDocument;
  /** Node in `doc` → the node of the source document it was copied from. */
  source: Map<NodeId, NodeId>;
}

/**
 * A standalone document holding `ids` and the definitions they use.
 * By default each element gets its full position baked into its own
 * transform. With `wrapAncestors`, it keeps its own transform and sits in a
 * <g> carrying its ancestors' instead, so measurements made in its parent's
 * space (animation pivots) still hold.
 */
export function selectionDocument(
  doc: SvgDocument,
  ids: readonly NodeId[],
  toRoot: ToRoot,
  options: { wrapAncestors?: boolean } = {},
): SelectionDocument | null {
  const root = doc.root;
  if (!root || !ids.length) return null;
  const order = [...doc.walk()].map((n) => n.id);
  const sorted = [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b));

  const clip = new SvgDocument();
  const rootAttrs: Record<string, string> = { viewBox: root.attrs.viewBox ?? '0 0 800 600' };
  const svg: ElementNode = { kind: 'element', id: 'r', tag: 'svg', attrs: rootAttrs, children: [], parent: null };
  clip.load({ rootId: svg.id, nodes: [svg], animations: {}, destinations: [] });

  const ancestorsOf = (id: NodeId): Matrix | null => {
    const parent = doc.get(id).parent;
    if (!parent || parent === root.id) return null;
    const own = toRoot(id);
    return own ? multiply(own, invert(parseTransform(doc.element(id).attrs.transform))) : toRoot(parent);
  };
  const wraps = new Map<NodeId, string>();
  const items = sorted.map((id) => {
    const sub = doc.extract(id);
    const top = sub.nodes[0] as ElementNode;
    if (options.wrapAncestors) {
      const outer = ancestorsOf(id);
      const t = outer ? formatTransform(outer) : '';
      if (t) wraps.set(id, t);
    } else {
      // Bake every ancestor transform (and nested viewBoxes) into the element.
      const full = toRoot(id) ?? parseTransform(top.attrs.transform);
      const t = formatTransform(full);
      if (t) top.attrs.transform = t;
      else delete top.attrs.transform;
    }
    return { ...sub, destinations: [] };
  });

  // Definitions used by the copied elements (transitively), unless copied already.
  const inside = new Set(items.flatMap((s) => s.nodes.map((n) => n.id)));
  const byId = new Map<string, NodeId>();
  for (const n of doc.walk()) if (n.kind === 'element' && n.attrs.id && !inside.has(n.id)) byId.set(n.attrs.id, n.id);
  const defs: Subtree[] = [];
  const seen = new Set<string>();
  const queue = [...referencedIds(items.flatMap((s) => s.nodes))];
  while (queue.length) {
    const ref = queue.shift()!;
    if (seen.has(ref)) continue;
    seen.add(ref);
    const nodeId = byId.get(ref);
    if (!nodeId) continue;
    const sub = { ...doc.extract(nodeId), destinations: [] };
    defs.push(sub);
    queue.push(...referencedIds(sub.nodes));
  }

  const source = new Map<NodeId, NodeId>();
  const copy = (sub: Subtree) => {
    const olds = sub.nodes.map((n) => n.id);
    let i = 0;
    return reidentify(sub, () => {
      const id = clip.newId();
      source.set(id, olds[i++]!);
      return id;
    });
  };

  if (defs.length) {
    const defsEl: ElementNode = { kind: 'element', id: clip.newId(), tag: 'defs', attrs: {}, children: [], parent: null };
    clip.insert({ rootId: defsEl.id, nodes: [defsEl], animations: {}, destinations: [] }, svg.id, 0);
    for (const d of defs) clip.insert(copy(d), defsEl.id, 99999);
  }
  for (const item of items) {
    const t = wraps.get(item.rootId);
    let parent = svg.id;
    if (t) {
      const g: ElementNode = { kind: 'element', id: clip.newId(), tag: 'g', attrs: { transform: t }, children: [], parent: null };
      clip.insert({ rootId: g.id, nodes: [g], animations: {}, destinations: [] }, svg.id, 99999);
      parent = g.id;
    }
    clip.insert(copy(item), parent, 99999);
  }

  return { doc: clip, source };
}

export interface PastePlan {
  /** Definitions to add to the document's <defs>. */
  defs: Subtree[];
  /** Elements to insert into the target group, in order. */
  items: Subtree[];
  /** True if the text wasn't editor clipboard content (a whole SVG to add as a group). */
  foreign: boolean;
}

/** Structural fingerprint of a subtree, ignoring internal ids. */
function fingerprint(sub: Subtree): string {
  const byId = new Map(sub.nodes.map((n) => [n.id, n]));
  const render = (id: NodeId): unknown => {
    const n = byId.get(id) as SvgNode;
    return n.kind === 'text' ? n.text : [n.tag, n.attrs, n.children.map(render)];
  };
  return JSON.stringify(render(sub.rootId));
}

/**
 * Turn clipboard text into fresh subtrees for `doc`. Elements land in the
 * group `targetId`, whose user space maps to the root by `targetToRoot`.
 * Definitions identical to ones already in the document are not duplicated.
 */
export function planPaste(doc: SvgDocument, text: string, targetToRoot: Matrix): PastePlan | null {
  if (!/<svg[\s>]/i.test(text)) return null;
  const result = importText(text, 'clipboard.svg');
  let fragment = result.subtree;

  if (!result.clipboard) {
    dedupeIds(fragment, idsIn(doc.walk()));
    return { defs: [], items: [reidentify(fragment, () => doc.newId())], foreign: true };
  }

  const root = fragment.nodes.find((n) => n.id === fragment.rootId) as ElementNode;
  const byId = new Map(fragment.nodes.map((n) => [n.id, n]));
  const topIds = root.children.filter((id) => byId.get(id)?.kind === 'element');

  // Drop definitions the document already has, identical, under the same id.
  const docById = new Map<string, NodeId>();
  for (const n of doc.walk()) if (n.kind === 'element' && n.attrs.id) docById.set(n.attrs.id, n.id);
  const defsIds: NodeId[] = [];
  const skip = new Set<NodeId>();
  for (const id of topIds) {
    const el = byId.get(id) as ElementNode;
    if (el.tag !== 'defs') continue;
    for (const childId of el.children) {
      const child = byId.get(childId);
      if (child?.kind !== 'element') continue;
      const existing = child.attrs.id ? docById.get(child.attrs.id) : undefined;
      if (existing && fingerprint(doc.extract(existing)) === fingerprint(sliceSubtree(fragment, childId))) {
        for (const n of sliceSubtree(fragment, childId).nodes) skip.add(n.id);
      } else defsIds.push(childId);
    }
  }
  fragment = { ...fragment, nodes: fragment.nodes.filter((n) => !skip.has(n.id)) };

  // Ids clashing with the document get renamed, references follow.
  dedupeIds(fragment, idsIn(doc.walk()));
  fragment = reidentify(fragment, () => doc.newId());
  const remapped = new Map<NodeId, NodeId>();
  {
    // reidentify keeps order: map old ids → new by position.
    const before = result.subtree.nodes.filter((n) => !skip.has(n.id));
    before.forEach((n, i) => remapped.set(n.id, fragment.nodes[i]!.id));
  }

  const fromRoot = invert(targetToRoot);
  const items = topIds
    .filter((id) => (byId.get(id) as ElementNode).tag !== 'defs')
    .map((id) => {
      const sub = sliceSubtree(fragment, remapped.get(id)!);
      const top = sub.nodes[0] as ElementNode;
      const t = formatTransform(multiply(fromRoot, parseTransform(top.attrs.transform)));
      if (t) top.attrs.transform = t;
      else delete top.attrs.transform;
      top.parent = null;
      return sub;
    });
  const defs = defsIds.map((id) => {
    const sub = sliceSubtree(fragment, remapped.get(id)!);
    sub.nodes[0]!.parent = null;
    return sub;
  });
  return { defs, items, foreign: false };
}
