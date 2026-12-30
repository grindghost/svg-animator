/**
 * Undoable document commands. Build them here, run them with
 * `history.execute(...)`. Each one reverts exactly what it changed.
 */
import type { Command } from './history';
import type { AnimationSpec, NamedDestination, NodeId, SvgDocument, Subtree } from './model';

type AttrPatch = Record<string, string | null>;

/**
 * Set attributes on one or many nodes. Successive commands on the same nodes
 * and keys merge inside a transaction, so a drag is one undo step.
 */
export class SetAttrsCommand implements Command {
  private previous = new Map<NodeId, AttrPatch>();

  constructor(
    private readonly doc: SvgDocument,
    private patches: Map<NodeId, AttrPatch>,
    readonly label = 'Change attributes',
  ) {}

  static one(doc: SvgDocument, id: NodeId, patch: AttrPatch, label?: string): SetAttrsCommand {
    return new SetAttrsCommand(doc, new Map([[id, patch]]), label);
  }

  do(): void {
    const isRedo = this.previous.size > 0;
    for (const [id, patch] of this.patches) {
      const prev = this.doc.setAttrs(id, patch);
      if (!isRedo) this.previous.set(id, prev);
    }
  }

  undo(): void {
    for (const [id, prev] of this.previous) this.doc.setAttrs(id, prev);
  }

  merge(next: Command): boolean {
    if (!(next instanceof SetAttrsCommand) || next.doc !== this.doc) return false;
    if (!sameKeys(this.patches, next.patches)) return false;
    // `next` already ran; keep our original "previous" and adopt its final values.
    this.patches = next.patches;
    return true;
  }
}

function sameKeys(a: Map<NodeId, AttrPatch>, b: Map<NodeId, AttrPatch>): boolean {
  if (a.size !== b.size) return false;
  for (const [id, patch] of a) {
    const other = b.get(id);
    if (!other) return false;
    const ka = Object.keys(patch).sort().join('\0');
    const kb = Object.keys(other).sort().join('\0');
    if (ka !== kb) return false;
  }
  return true;
}

/** Insert a detached subtree (import, paste, draw). Ids must be fresh. */
export class InsertCommand implements Command {
  constructor(
    private readonly doc: SvgDocument,
    private readonly subtree: Subtree,
    private readonly parentId: NodeId,
    private readonly index: number,
    readonly label = 'Insert',
  ) {}

  do(): void {
    this.doc.insert(this.subtree, this.parentId, this.index);
  }

  undo(): void {
    this.doc.remove(this.subtree.rootId);
  }
}

/** Remove nodes with everything attached to them. */
export class RemoveCommand implements Command {
  private removed: { subtree: Subtree; parentId: NodeId; index: number }[] = [];

  constructor(
    private readonly doc: SvgDocument,
    private readonly ids: NodeId[],
    readonly label = 'Delete',
  ) {}

  do(): void {
    // Drop nodes whose ancestor is also removed: they go with it.
    const ids = this.ids.filter((id) => !this.ids.some((other) => other !== id && this.doc.contains(other, id)));
    this.removed = ids.map((id) => this.doc.remove(id));
  }

  undo(): void {
    for (let i = this.removed.length - 1; i >= 0; i--) {
      const { subtree, parentId, index } = this.removed[i]!;
      this.doc.insert(subtree, parentId, index);
    }
  }
}

/** Reparent or reorder one node. `index` counts siblings without the node. */
export class MoveCommand implements Command {
  private previous: { parentId: NodeId; index: number } | null = null;

  constructor(
    private readonly doc: SvgDocument,
    private readonly id: NodeId,
    private readonly parentId: NodeId,
    private readonly index: number,
    readonly label = 'Move',
  ) {}

  do(): void {
    this.previous = this.doc.move(this.id, this.parentId, this.index);
  }

  undo(): void {
    if (this.previous) this.doc.move(this.id, this.previous.parentId, this.previous.index);
  }
}

export class SetAnimationsCommand implements Command {
  private previous: AnimationSpec[] | null = null;

  constructor(
    private readonly doc: SvgDocument,
    private readonly id: NodeId,
    private animations: AnimationSpec[],
    readonly label = 'Change animation',
  ) {}

  do(): void {
    const prev = this.doc.setAnimations(this.id, this.animations);
    this.previous ??= prev;
  }

  undo(): void {
    if (this.previous) this.doc.setAnimations(this.id, this.previous);
  }

  merge(next: Command): boolean {
    if (!(next instanceof SetAnimationsCommand) || next.doc !== this.doc || next.id !== this.id) return false;
    this.animations = next.animations;
    return true;
  }
}

export class SetDestinationsCommand implements Command {
  private previous: NamedDestination[] | null = null;

  constructor(
    private readonly doc: SvgDocument,
    private readonly destinations: NamedDestination[],
    readonly label = 'Change destinations',
  ) {}

  do(): void {
    const prev = this.doc.setDestinations(this.destinations);
    this.previous ??= prev;
  }

  undo(): void {
    if (this.previous) this.doc.setDestinations(this.previous);
  }
}

/** Replace the content of a text node (CSS in <style>, a <text> string). */
export class SetTextCommand implements Command {
  private previous: string | null = null;

  constructor(
    private readonly doc: SvgDocument,
    private readonly id: NodeId,
    private text: string,
    readonly label = 'Edit text',
  ) {}

  do(): void {
    const prev = this.doc.setText(this.id, this.text);
    this.previous ??= prev;
  }

  undo(): void {
    if (this.previous !== null) this.doc.setText(this.id, this.previous);
  }

  merge(next: Command): boolean {
    if (!(next instanceof SetTextCommand) || next.doc !== this.doc || next.id !== this.id) return false;
    this.text = next.text;
    return true;
  }
}

/**
 * Replace an element's attributes patch and all of its children at once
 * (a laid-out text box). Successive replacements of the same element merge.
 */
export class ReplaceContentCommand implements Command {
  private previousAttrs: AttrPatch | null = null;
  private removed: { subtree: Subtree; parentId: NodeId; index: number }[] | null = null;

  constructor(
    private readonly doc: SvgDocument,
    private readonly id: NodeId,
    private attrs: AttrPatch,
    private children: Subtree[],
    readonly label = 'Edit text',
  ) {}

  do(): void {
    const prevAttrs = this.doc.setAttrs(this.id, this.attrs);
    const removed = [...this.doc.element(this.id).children].map((child) => this.doc.remove(child));
    this.previousAttrs ??= prevAttrs;
    this.removed ??= removed;
    this.children.forEach((subtree, i) => this.doc.insert(subtree, this.id, i));
  }

  undo(): void {
    for (const subtree of this.children) this.doc.remove(subtree.rootId);
    if (this.removed) {
      for (let i = this.removed.length - 1; i >= 0; i--) {
        const { subtree, parentId, index } = this.removed[i]!;
        this.doc.insert(subtree, parentId, index);
      }
    }
    if (this.previousAttrs) this.doc.setAttrs(this.id, this.previousAttrs);
  }

  merge(next: Command): boolean {
    if (!(next instanceof ReplaceContentCommand) || next.doc !== this.doc || next.id !== this.id) return false;
    // Keys we set before but `next` doesn't must still be restored on undo: previousAttrs keeps them.
    for (const [k, v] of Object.entries(next.previousAttrs ?? {})) if (!(k in (this.previousAttrs ?? {}))) (this.previousAttrs ??= {})[k] = v;
    this.attrs = next.attrs;
    this.children = next.children;
    return true;
  }
}
