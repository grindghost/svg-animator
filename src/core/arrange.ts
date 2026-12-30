/**
 * Structural edits on the tree: stacking order, grouping, ungrouping and
 * moving elements between groups without changing where they appear.
 * Every function runs as one undoable transaction.
 */
import { InsertCommand, MoveCommand, RemoveCommand, SetAttrsCommand, SetTextCommand } from './commands';
import { formatTransform, invert, isIdentity, multiply, multiplyAll, parseTransform, type Matrix } from './geometry';
import type { History } from './history';
import type { ElementNode, NodeId, SvgDocument, SvgNode } from './model';
import { referencedIds, renameIds } from '@/io/ids';

export interface ArrangeContext {
  doc: SvgDocument;
  history: History;
  /** Siblings that count for stacking order (drawn elements, not defs or whitespace). */
  isVisual: (id: NodeId) => boolean;
  /**
   * Matrix from a container's user space (where its children's `transform`
   * applies) to a space shared by the whole document. Used to keep elements
   * in place when they change group. Defaults to the model's transforms.
   */
  spaceOf?: (containerId: NodeId) => Matrix | null;
}

type AttrPatch = Record<string, string | null>;

export function inDocumentOrder(doc: SvgDocument, ids: Iterable<NodeId>): NodeId[] {
  const set = new Set(ids);
  const out: NodeId[] = [];
  for (const node of doc.walk()) if (set.has(node.id)) out.push(node.id);
  return out;
}

/** Drop ids whose ancestor is also listed: they travel with it. */
export function topLevel(doc: SvgDocument, ids: readonly NodeId[]): NodeId[] {
  return ids.filter((id) => doc.has(id) && !ids.some((other) => other !== id && doc.has(other) && doc.contains(other, id)));
}

/** Container user space → root user space, from `transform` attributes only. */
export function modelSpaceOf(doc: SvgDocument, containerId: NodeId): Matrix {
  const chain: Matrix[] = [];
  for (let cur: NodeId | null = containerId; cur && cur !== doc.rootId; cur = doc.get(cur).parent) {
    chain.unshift(parseTransform(doc.element(cur).attrs.transform));
  }
  return multiplyAll(...chain);
}

const spaceOf = (ctx: ArrangeContext, id: NodeId) => (ctx.spaceOf ? ctx.spaceOf(id) : modelSpaceOf(ctx.doc, id));

// ---------- Stacking order ----------

export type OrderOp = 'front' | 'forward' | 'backward' | 'back';

export const ORDER_LABELS: Record<OrderOp, string> = {
  front: 'Bring to front',
  forward: 'Bring forward',
  backward: 'Send backward',
  back: 'Send to back',
};

/**
 * New order of one parent's children. Later children are drawn on top.
 * Forward/backward step each selected element past one visual sibling.
 */
export function reorderChildren(
  children: readonly NodeId[],
  selected: ReadonlySet<NodeId>,
  isVisual: (id: NodeId) => boolean,
  op: OrderOp,
): NodeId[] {
  const arr = [...children];
  const counts = (id: NodeId) => selected.has(id) || isVisual(id);
  if (op === 'front') return [...arr.filter((id) => !selected.has(id)), ...arr.filter((id) => selected.has(id))];
  if (op === 'back') {
    const rest = arr.filter((id) => !selected.has(id));
    const at = rest.findIndex(isVisual);
    if (at < 0) return arr;
    rest.splice(at, 0, ...arr.filter((id) => selected.has(id)));
    return rest;
  }
  if (op === 'forward') {
    for (let i = arr.length - 1; i >= 0; i--) {
      if (!selected.has(arr[i]!)) continue;
      let j = i + 1;
      while (j < arr.length && !counts(arr[j]!)) j++;
      if (j >= arr.length || selected.has(arr[j]!)) continue; // top, or blocked by a selected sibling
      const [id] = arr.splice(i, 1);
      arr.splice(j, 0, id!);
    }
    return arr;
  }
  for (let i = 0; i < arr.length; i++) {
    if (!selected.has(arr[i]!)) continue;
    let j = i - 1;
    while (j >= 0 && !counts(arr[j]!)) j--;
    if (j < 0 || selected.has(arr[j]!)) continue;
    const [id] = arr.splice(i, 1);
    arr.splice(j, 0, id!);
  }
  return arr;
}

/** Rearrange a parent's children into `target` with as few moves as needed. */
function applyOrder(ctx: ArrangeContext, parentId: NodeId, target: readonly NodeId[], label: string): void {
  for (let k = 0; k < target.length; k++) {
    const id = target[k]!;
    if (ctx.doc.element(parentId).children[k] !== id) ctx.history.execute(new MoveCommand(ctx.doc, id, parentId, k, label));
  }
}

/** Change stacking order. Returns false if nothing moved. */
export function reorder(ctx: ArrangeContext, ids: readonly NodeId[], op: OrderOp): boolean {
  const { doc, history } = ctx;
  const byParent = new Map<NodeId, Set<NodeId>>();
  for (const id of topLevel(doc, ids)) {
    const parent = doc.get(id).parent;
    if (!parent) continue;
    if (!byParent.has(parent)) byParent.set(parent, new Set());
    byParent.get(parent)!.add(id);
  }
  const label = ORDER_LABELS[op];
  let changed = false;
  history.transact(label, () => {
    for (const [parent, selected] of byParent) {
      const children = doc.element(parent).children;
      const next = reorderChildren(children, selected, ctx.isVisual, op);
      if (next.every((id, i) => id === children[i])) continue;
      applyOrder(ctx, parent, next, label);
      changed = true;
    }
  });
  return changed;
}

// ---------- Moving between groups ----------

/**
 * Move nodes into `parentId`, before `anchor` (null = on top), keeping
 * their order and where they appear on the canvas.
 */
export function moveNodes(ctx: ArrangeContext, ids: readonly NodeId[], parentId: NodeId, anchor: NodeId | null, label = 'Move'): NodeId[] {
  const { doc, history } = ctx;
  const moving = inDocumentOrder(doc, topLevel(doc, ids)).filter((id) => !doc.contains(id, parentId));
  if (!moving.length) return [];
  // An anchor that moves too can't mark the spot: use the next sibling that stays.
  if (anchor && moving.includes(anchor)) {
    const siblings = doc.element(parentId).children;
    anchor = siblings.slice(siblings.indexOf(anchor)).find((id) => !moving.includes(id)) ?? null;
  }
  // Measure everything before the tree changes.
  const target = spaceOf(ctx, parentId);
  const patches = new Map<NodeId, AttrPatch>();
  for (const id of moving) {
    const from = doc.get(id).parent!;
    if (from === parentId || doc.get(id).kind !== 'element') continue;
    const source = spaceOf(ctx, from);
    if (!source || !target) continue;
    const own = parseTransform(doc.element(id).attrs.transform);
    const next = multiplyAll(invert(target), source, own);
    patches.set(id, { transform: formatTransform(next) || null });
  }

  history.transact(label, () => {
    for (const id of moving) {
      const kids = doc.element(parentId).children.filter((c) => c !== id);
      const index = anchor ? kids.indexOf(anchor) : kids.length;
      if (doc.get(id).parent !== parentId || doc.indexOf(id) !== index) {
        history.execute(new MoveCommand(doc, id, parentId, index, label));
      }
    }
    const changed = new Map([...patches].filter(([id, p]) => (doc.element(id).attrs.transform ?? null) !== p.transform));
    if (changed.size) history.execute(new SetAttrsCommand(doc, changed, label));
  });
  return moving;
}

// ---------- Group / ungroup ----------

/** Wrap the elements in a new `<g>`, placed where the frontmost one was. */
export function group(ctx: ArrangeContext, ids: readonly NodeId[]): NodeId | null {
  const { doc, history } = ctx;
  const items = inDocumentOrder(doc, topLevel(doc, ids)).filter((id) => doc.get(id).parent);
  if (!items.length) return null;
  const front = items[items.length - 1]!;
  const parent = doc.get(front).parent!;
  const g: ElementNode = { kind: 'element', id: doc.newId(), tag: 'g', attrs: {}, children: [], parent: null };
  return history.transact('Group', () => {
    history.execute(new InsertCommand(doc, { rootId: g.id, nodes: [g], animations: {}, destinations: [] }, parent, doc.indexOf(front) + 1, 'Group'));
    moveNodes(ctx, items, g.id, null, 'Group');
    return g.id;
  });
}

/** Properties a group passes down to its children. */
const INHERITED = new Set([
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'color', 'font-family',
  'font-size', 'font-weight', 'font-style', 'font-variant', 'text-anchor', 'dominant-baseline', 'letter-spacing',
  'word-spacing', 'visibility', 'display', 'paint-order', 'clip-rule', 'cursor', 'pointer-events',
  'shape-rendering', 'text-rendering', 'image-rendering', 'color-interpolation',
]);
/** What a group does that its children can't take over. */
const BLOCKING = ['clip-path', 'mask', 'filter'];

/** Why `id` can't be ungrouped, or null if it can. */
export function ungroupBlocker(doc: SvgDocument, id: NodeId): string | null {
  const node = doc.get(id);
  if (node.kind !== 'element' || node.tag !== 'g') return 'Only groups can be ungrouped.';
  if (doc.animationsOf(id).length) return 'This group is animated: ungrouping would lose its animation.';
  if (doc.destinations.some((d) => d.nodeId === id)) return 'This group is a named destination.';
  const effect = BLOCKING.find((a) => node.attrs[a] && node.attrs[a] !== 'none');
  if (effect) return `This group has a ${effect}: ungrouping would change how it looks.`;
  return null;
}

/**
 * Replace groups by their children, pushing the group's transform, opacity
 * and inherited styles down so nothing moves or changes color.
 * Returns the freed children; groups that can't be ungrouped are skipped.
 */
export function ungroup(ctx: ArrangeContext, ids: readonly NodeId[]): { freed: NodeId[]; skipped: string[] } {
  const { doc, history } = ctx;
  const freed: NodeId[] = [];
  const skipped: string[] = [];
  const groups = inDocumentOrder(doc, topLevel(doc, ids));
  history.transact('Ungroup', () => {
    for (const gid of groups) {
      const reason = ungroupBlocker(doc, gid);
      if (reason) {
        skipped.push(reason);
        continue;
      }
      const g = doc.element(gid);
      const parent = g.parent!;
      const t = parseTransform(g.attrs.transform);
      const kids = g.children.filter((c) => doc.get(c).kind === 'element');
      const patches = new Map<NodeId, AttrPatch>();
      for (const c of kids) {
        const child = doc.element(c);
        const patch: AttrPatch = {};
        if (!isIdentity(t)) patch.transform = formatTransform(multiply(t, parseTransform(child.attrs.transform))) || null;
        for (const [key, value] of Object.entries(g.attrs)) {
          if (INHERITED.has(key) && child.attrs[key] === undefined) patch[key] = value;
        }
        if (g.attrs.opacity !== undefined) {
          const o = Number(g.attrs.opacity) * (child.attrs.opacity !== undefined ? Number(child.attrs.opacity) : 1);
          if (Number.isFinite(o)) patch.opacity = String(Math.round(o * 1000) / 1000);
        }
        if (g.attrs.style) patch.style = [g.attrs.style, child.attrs.style].filter(Boolean).join(';').replace(/;;+/g, ';');
        if (g.attrs.class) patch.class = [g.attrs.class, child.attrs.class].filter(Boolean).join(' ');
        if (Object.keys(patch).length) patches.set(c, patch);
      }
      for (const c of kids) {
        const siblings = doc.element(parent).children.filter((s) => s !== c);
        history.execute(new MoveCommand(doc, c, parent, siblings.indexOf(gid), 'Ungroup'));
      }
      if (patches.size) history.execute(new SetAttrsCommand(doc, patches, 'Ungroup'));
      history.execute(new RemoveCommand(doc, [gid], 'Ungroup'));
      freed.push(...kids);
    }
  });
  return { freed, skipped };
}

// ---------- Visibility and names ----------

export const isHidden = (doc: SvgDocument, id: NodeId) => doc.element(id).attrs.display === 'none';

/** Hide all, or show all if they are all hidden. */
export function toggleHidden(ctx: ArrangeContext, ids: readonly NodeId[]): void {
  const { doc, history } = ctx;
  const els = ids.filter((id) => doc.has(id) && doc.get(id).kind === 'element');
  if (!els.length) return;
  const show = els.every((id) => isHidden(doc, id));
  const patches = new Map(els.map((id) => [id, { display: show ? null : 'none' } as AttrPatch]));
  history.execute(new SetAttrsCommand(doc, patches, show ? 'Show' : 'Hide'));
}

export const VALID_ID = /^[A-Za-z_][\w.-]*$/;

/**
 * Set an element's SVG id and update everything that points to it
 * (gradients, `<use>`, CSS selectors…). Returns an error message or null.
 */
export function renameElement(ctx: ArrangeContext, id: NodeId, name: string): string | null {
  const { doc, history } = ctx;
  const node = doc.element(id);
  const next = name.trim();
  const prev = node.attrs.id ?? '';
  if (next === prev) return null;
  if (next && !VALID_ID.test(next)) return 'Names start with a letter and use letters, digits, “-”, “_” or “.”.';
  const all = [...doc.walk()];
  if (next && all.some((n) => n.kind === 'element' && n.id !== id && n.attrs.id === next)) return `“${next}” is already used.`;

  if (!prev) {
    history.execute(SetAttrsCommand.one(doc, id, { id: next }, 'Rename'));
    return null;
  }
  if (!next) {
    if (referencedIds(all).has(prev)) return `Other elements use “${prev}”; give it another name instead.`;
    history.execute(SetAttrsCommand.one(doc, id, { id: null }, 'Rename'));
    return null;
  }

  // Rename on copies, then record only what differs.
  const copies = all.map((n) => structuredClone(n) as SvgNode);
  renameIds(copies, new Map([[prev, next]]));
  const patches = new Map<NodeId, AttrPatch>();
  const texts: [NodeId, string][] = [];
  copies.forEach((copy, i) => {
    const orig = all[i]!;
    if (copy.kind === 'text' && orig.kind === 'text') {
      if (copy.text !== orig.text) texts.push([orig.id, copy.text]);
      return;
    }
    if (copy.kind !== 'element' || orig.kind !== 'element') return;
    const patch: AttrPatch = {};
    for (const [k, v] of Object.entries(copy.attrs)) if (orig.attrs[k] !== v) patch[k] = v;
    if (Object.keys(patch).length) patches.set(orig.id, patch);
  });
  history.transact('Rename', () => {
    history.execute(new SetAttrsCommand(doc, patches, 'Rename'));
    for (const [tid, text] of texts) history.execute(new SetTextCommand(doc, tid, text, 'Rename'));
  });
  return null;
}
