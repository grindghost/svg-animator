/**
 * Document model: the single source of truth of the editor.
 *
 * The SVG is held as a normalized tree of plain nodes. The rendered DOM, the
 * layers panel and the exported file are all derived from it. Nodes have
 * internal ids (`n1`, `n2`…) that never appear in the exported file; the SVG
 * `id` attribute is just another attribute.
 *
 * Mutations happen only through the methods below, which emit fine-grained
 * change events. Each mutation returns what it needs to be reverted, so
 * commands (see commands.ts) can implement undo without snapshots.
 */

export type NodeId = string;

export interface ElementNode {
  kind: 'element';
  id: NodeId;
  /** Qualified tag name, e.g. `rect`, `linearGradient`. */
  tag: string;
  /** Qualified attribute names (`xlink:href`, `xml:space`) to raw values. */
  attrs: Record<string, string>;
  children: NodeId[];
  parent: NodeId | null;
}

export interface TextNode {
  kind: 'text';
  id: NodeId;
  text: string;
  parent: NodeId | null;
}

export type SvgNode = ElementNode | TextNode;

export type ParamValue = number | string | boolean;

/** One animation applied to one node. Turned into SMIL at export. */
export interface AnimationSpec {
  id: string;
  /** Animation type key, e.g. `spin`, `bounce`. */
  type: string;
  /** Seconds per cycle. */
  duration: number;
  params: Record<string, ParamValue>;
  /** Seconds before the first cycle. Default 0. */
  delay?: number;
  /** Number of cycles; 0 or missing = forever. */
  repeat?: number;
  /** Set when the spec was migrated from a v1 file and its params still use v1 conventions. */
  origin?: 'v1';
  /**
   * The point the animation turns, scales or skews around (and the point
   * that rides a motion path), as a fraction of the element's box: 0,0 is
   * the top left, 1,1 the bottom right; outside the box is allowed.
   * Missing = the animation's own default (center, or bottom for bounces).
   */
  anchor?: { x: number; y: number };
  /** Kept in the project but not played or exported. */
  muted?: boolean;
}

/** A bookmark to an element ("named destination"). */
export interface NamedDestination {
  id: string;
  nodeId: NodeId;
  name: string;
  /** Animation this destination was created for, if any. */
  animationId?: string;
  createdAt: string;
}

/** A detached piece of document: what import, paste and delete move around. */
export interface Subtree {
  rootId: NodeId;
  /** Every node of the subtree, root included. Parent links are internal except the root's. */
  nodes: SvgNode[];
  animations: Record<NodeId, AnimationSpec[]>;
  destinations: NamedDestination[];
}

export type DocChange =
  | { type: 'reset' }
  | { type: 'attrs'; id: NodeId; keys: string[] }
  | { type: 'text'; id: NodeId }
  /** The child list of `id` changed (insert, remove, reorder). */
  | { type: 'children'; id: NodeId }
  | { type: 'animations'; id: NodeId }
  | { type: 'destinations' };

type Listener = (change: DocChange) => void;

export class SvgDocument {
  private nodes = new Map<NodeId, SvgNode>();
  private animationsByNode = new Map<NodeId, AnimationSpec[]>();
  private destinationList: NamedDestination[] = [];
  private listeners = new Set<Listener>();
  private seq = 0;
  rootId: NodeId | null = null;

  // ---------- Reading ----------

  get isEmpty(): boolean {
    return this.rootId === null;
  }

  has(id: NodeId): boolean {
    return this.nodes.has(id);
  }

  get(id: NodeId): SvgNode {
    const node = this.nodes.get(id);
    if (!node) throw new Error(`Unknown node ${id}`);
    return node;
  }

  element(id: NodeId): ElementNode {
    const node = this.get(id);
    if (node.kind !== 'element') throw new Error(`Node ${id} is not an element`);
    return node;
  }

  get root(): ElementNode | null {
    return this.rootId ? this.element(this.rootId) : null;
  }

  indexOf(id: NodeId): number {
    const node = this.get(id);
    if (!node.parent) return -1;
    return this.element(node.parent).children.indexOf(id);
  }

  /** True if `ancestor` is `id` or contains it. */
  contains(ancestor: NodeId, id: NodeId): boolean {
    for (let cur: NodeId | null = id; cur; cur = this.get(cur).parent) {
      if (cur === ancestor) return true;
    }
    return false;
  }

  /** Depth-first, document order, starting at `from` (default: root). */
  *walk(from: NodeId | null = this.rootId): Generator<SvgNode> {
    if (!from) return;
    const node = this.get(from);
    yield node;
    if (node.kind === 'element') for (const child of node.children) yield* this.walk(child);
  }

  animationsOf(id: NodeId): readonly AnimationSpec[] {
    return this.animationsByNode.get(id) ?? [];
  }

  /** Node ids that carry at least one animation, in no particular order. */
  animatedNodes(): NodeId[] {
    return [...this.animationsByNode.keys()];
  }

  get destinations(): readonly NamedDestination[] {
    return this.destinationList;
  }

  /** A fresh internal node id, unique in this document. */
  newId(): NodeId {
    let id: NodeId;
    do id = `n${++this.seq}`;
    while (this.nodes.has(id));
    return id;
  }

  /** Snapshot of a node and everything below it, without detaching it. */
  extract(id: NodeId): Subtree {
    const nodes: SvgNode[] = [];
    const animations: Record<NodeId, AnimationSpec[]> = {};
    for (const node of this.walk(id)) {
      nodes.push(cloneNode(node));
      const anims = this.animationsByNode.get(node.id);
      if (anims) animations[node.id] = anims.map(cloneAnimation);
    }
    const ids = new Set(nodes.map((n) => n.id));
    const destinations = this.destinationList.filter((d) => ids.has(d.nodeId)).map((d) => ({ ...d }));
    return { rootId: id, nodes, animations, destinations };
  }

  // ---------- Events ----------

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: DocChange): void {
    for (const listener of this.listeners) listener(change);
  }

  // ---------- Mutations ----------

  /** Replace the whole document (opening a file). Not undoable by design. */
  load(subtree: Subtree | null): void {
    this.nodes.clear();
    this.animationsByNode.clear();
    this.destinationList = [];
    this.rootId = null;
    if (subtree) {
      this.addSubtreeNodes(subtree);
      const root = this.get(subtree.rootId);
      root.parent = null;
      this.rootId = subtree.rootId;
    }
    this.emit({ type: 'reset' });
  }

  /** Attach a detached subtree under `parentId` at `index` (clamped). */
  insert(subtree: Subtree, parentId: NodeId, index: number): void {
    const parent = this.element(parentId);
    for (const node of subtree.nodes) {
      if (this.nodes.has(node.id)) throw new Error(`Node id ${node.id} already in document`);
    }
    this.addSubtreeNodes(subtree);
    this.get(subtree.rootId).parent = parentId;
    parent.children.splice(clamp(index, 0, parent.children.length), 0, subtree.rootId);
    this.emit({ type: 'children', id: parentId });
    if (Object.keys(subtree.animations).length) {
      for (const id of Object.keys(subtree.animations)) this.emit({ type: 'animations', id });
    }
    if (subtree.destinations.length) this.emit({ type: 'destinations' });
  }

  /** Detach a node with its descendants, animations and destinations. */
  remove(id: NodeId): { subtree: Subtree; parentId: NodeId; index: number } {
    const node = this.get(id);
    if (!node.parent) throw new Error('Cannot remove the root node');
    const parentId = node.parent;
    const index = this.indexOf(id);
    const subtree = this.extract(id);

    this.element(parentId).children.splice(index, 1);
    const removed = new Set(subtree.nodes.map((n) => n.id));
    for (const nodeId of removed) {
      this.nodes.delete(nodeId);
      this.animationsByNode.delete(nodeId);
    }
    const before = this.destinationList.length;
    this.destinationList = this.destinationList.filter((d) => !removed.has(d.nodeId));

    this.emit({ type: 'children', id: parentId });
    for (const animatedId of Object.keys(subtree.animations)) this.emit({ type: 'animations', id: animatedId });
    if (this.destinationList.length !== before) this.emit({ type: 'destinations' });
    return { subtree, parentId, index };
  }

  /**
   * Move a node under `parentId` at `index`, where `index` counts the target
   * children *without* the moved node. Returns the previous position.
   */
  move(id: NodeId, parentId: NodeId, index: number): { parentId: NodeId; index: number } {
    const node = this.get(id);
    if (!node.parent) throw new Error('Cannot move the root node');
    if (this.contains(id, parentId)) throw new Error('Cannot move a node into itself');
    const oldParentId = node.parent;
    const oldIndex = this.indexOf(id);

    this.element(oldParentId).children.splice(oldIndex, 1);
    const target = this.element(parentId);
    target.children.splice(clamp(index, 0, target.children.length), 0, id);
    node.parent = parentId;

    this.emit({ type: 'children', id: oldParentId });
    if (parentId !== oldParentId) this.emit({ type: 'children', id: parentId });
    return { parentId: oldParentId, index: oldIndex };
  }

  /** Set (string) or remove (null) attributes. Returns the previous values. */
  setAttrs(id: NodeId, patch: Record<string, string | null>): Record<string, string | null> {
    const node = this.element(id);
    const previous: Record<string, string | null> = {};
    const keys: string[] = [];
    for (const [key, value] of Object.entries(patch)) {
      const old = node.attrs[key] ?? null;
      previous[key] = old;
      if (old === value) continue;
      if (value === null) delete node.attrs[key];
      else node.attrs[key] = value;
      keys.push(key);
    }
    if (keys.length) this.emit({ type: 'attrs', id, keys });
    return previous;
  }

  setText(id: NodeId, text: string): string {
    const node = this.get(id);
    if (node.kind !== 'text') throw new Error(`Node ${id} is not text`);
    const previous = node.text;
    node.text = text;
    if (previous !== text) this.emit({ type: 'text', id });
    return previous;
  }

  setAnimations(id: NodeId, animations: AnimationSpec[]): AnimationSpec[] {
    this.get(id);
    const previous = this.animationsByNode.get(id) ?? [];
    if (animations.length) this.animationsByNode.set(id, animations.map(cloneAnimation));
    else this.animationsByNode.delete(id);
    this.emit({ type: 'animations', id });
    return previous;
  }

  setDestinations(destinations: NamedDestination[]): NamedDestination[] {
    const previous = this.destinationList;
    this.destinationList = destinations.map((d) => ({ ...d }));
    this.emit({ type: 'destinations' });
    return previous;
  }

  private addSubtreeNodes(subtree: Subtree): void {
    for (const node of subtree.nodes) this.nodes.set(node.id, cloneNode(node));
    for (const [id, anims] of Object.entries(subtree.animations)) {
      if (anims.length) this.animationsByNode.set(id, anims.map(cloneAnimation));
    }
    this.destinationList = [...this.destinationList, ...subtree.destinations.map((d) => ({ ...d }))];
  }
}

// ---------- Helpers ----------

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function cloneNode<T extends SvgNode>(node: T): T {
  return node.kind === 'element'
    ? ({ ...node, attrs: { ...node.attrs }, children: [...node.children] } as T)
    : ({ ...node } as T);
}

export function cloneAnimation(spec: AnimationSpec): AnimationSpec {
  return { ...spec, params: { ...spec.params } };
}

/**
 * Give every node of a subtree a fresh id from `newId` (import, paste).
 * Animation and destination references follow.
 */
export function reidentify(subtree: Subtree, newId: () => NodeId): Subtree {
  const map = new Map<NodeId, NodeId>();
  for (const node of subtree.nodes) map.set(node.id, newId());
  const remap = (id: NodeId) => map.get(id) ?? id;

  const nodes = subtree.nodes.map((node): SvgNode => {
    const copy = cloneNode(node);
    copy.id = remap(node.id);
    copy.parent = node.id === subtree.rootId ? node.parent : node.parent && remap(node.parent);
    if (copy.kind === 'element') copy.children = copy.children.map(remap);
    return copy;
  });

  const animations: Record<NodeId, AnimationSpec[]> = {};
  for (const [id, anims] of Object.entries(subtree.animations)) animations[remap(id)] = anims.map(cloneAnimation);

  return {
    rootId: remap(subtree.rootId),
    nodes,
    animations,
    destinations: subtree.destinations.map((d) => ({ ...d, nodeId: remap(d.nodeId) })),
  };
}

/** The part of a detached subtree below `rootId` (inclusive). */
export function sliceSubtree(subtree: Subtree, rootId: NodeId): Subtree {
  const byId = new Map(subtree.nodes.map((n) => [n.id, n]));
  const nodes: SvgNode[] = [];
  const visit = (id: NodeId) => {
    const node = byId.get(id);
    if (!node) return;
    nodes.push(cloneNode(node));
    if (node.kind === 'element') node.children.forEach(visit);
  };
  visit(rootId);
  const ids = new Set(nodes.map((n) => n.id));
  const animations: Record<NodeId, AnimationSpec[]> = {};
  for (const [id, anims] of Object.entries(subtree.animations)) if (ids.has(id)) animations[id] = anims.map(cloneAnimation);
  return {
    rootId,
    nodes,
    animations,
    destinations: subtree.destinations.filter((d) => ids.has(d.nodeId)).map((d) => ({ ...d })),
  };
}

/** Small builder used by parsers and tests. */
export class SubtreeBuilder {
  readonly nodes: SvgNode[] = [];
  private seq = 0;

  constructor(private readonly prefix = 't') {}

  element(tag: string, attrs: Record<string, string>, parent: ElementNode | null): ElementNode {
    const node: ElementNode = { kind: 'element', id: this.nextId(), tag, attrs, children: [], parent: parent?.id ?? null };
    this.nodes.push(node);
    parent?.children.push(node.id);
    return node;
  }

  text(text: string, parent: ElementNode): TextNode {
    const node: TextNode = { kind: 'text', id: this.nextId(), text, parent: parent.id };
    this.nodes.push(node);
    parent.children.push(node.id);
    return node;
  }

  private nextId(): NodeId {
    return `${this.prefix}${++this.seq}`;
  }
}
