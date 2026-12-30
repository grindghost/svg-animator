/**
 * Shared definitions the editor creates for styling: gradients, arrowhead
 * markers and shadow filters. They live in the document's own <defs> (not
 * the generated one), so they are saved, exported and reopened like any
 * other element. Each element gets its own copies, so editing one never
 * changes another.
 */
import { InsertCommand, RemoveCommand, SetAttrsCommand } from '@/core/commands';
import type { ElementNode, NodeId, SvgNode } from '@/core/model';
import { GENERATED_ATTR } from '@/io/parse';
import { doc, history } from '@/state/editor';

/** Marks a definition the editor manages; its value says what it is. */
export const MANAGED = 'data-sa-def';

export interface ElSpec {
  tag: string;
  attrs: Record<string, string>;
  children?: ElSpec[];
}

/** `#id` from `url(#id)` or `url("#id")`, else null. */
export function refOf(value: string | undefined | null): string | null {
  const m = value?.match(/^\s*url\(\s*['"]?#([^'")\s]+)['"]?\s*\)\s*$/);
  return m ? m[1]! : null;
}

export function byAttrId(id: string | null): ElementNode | null {
  if (!id) return null;
  for (const node of doc.walk()) if (node.kind === 'element' && node.attrs.id === id) return node;
  return null;
}

/** The definition an element's attribute points to (`fill`, `marker-end`, `filter`…). */
export function defOf(nodeId: NodeId, attr: string): ElementNode | null {
  return byAttrId(refOf(doc.element(nodeId).attrs[attr]));
}

export function uniqueId(prefix: string): string {
  const taken = new Set<string>();
  for (const node of doc.walk()) if (node.kind === 'element' && node.attrs.id) taken.add(node.attrs.id);
  let i = 1;
  while (taken.has(`${prefix}-${i}`)) i++;
  return `${prefix}-${i}`;
}

/** The document's own <defs>, created first in the root if missing. */
export function ensureDefs(): NodeId {
  const root = doc.root!;
  for (const child of root.children) {
    const node = doc.get(child);
    if (node.kind === 'element' && node.tag === 'defs' && !(GENERATED_ATTR in node.attrs)) return child;
  }
  const defs: ElementNode = { kind: 'element', id: doc.newId(), tag: 'defs', attrs: {}, children: [], parent: null };
  history.execute(new InsertCommand(doc, { rootId: defs.id, nodes: [defs], animations: {}, destinations: [] }, root.id, 0, 'Add definitions'));
  return defs.id;
}

function build(spec: ElSpec, parent: NodeId | null, out: SvgNode[]): ElementNode {
  const el: ElementNode = { kind: 'element', id: doc.newId(), tag: spec.tag, attrs: { ...spec.attrs }, children: [], parent };
  out.push(el);
  for (const child of spec.children ?? []) el.children.push(build(child, el.id, out).id);
  return el;
}

/** Add a definition; returns its model node. `spec.attrs.id` must be set. */
export function insertDef(spec: ElSpec, label: string): ElementNode {
  const defs = ensureDefs();
  const nodes: SvgNode[] = [];
  const el = build(spec, null, nodes);
  history.execute(new InsertCommand(doc, { rootId: el.id, nodes, animations: {}, destinations: [] }, defs, Infinity, label));
  return el;
}

/** Replace a definition's children (gradient stops, marker shape). */
export function setDefChildren(def: ElementNode, children: ElSpec[], label: string): void {
  const current = def.children.map((c) => doc.get(c)).filter((n): n is ElementNode => n.kind === 'element');
  // Same shape: update attributes in place (keeps slider drags light).
  if (current.length === children.length && current.every((c, i) => c.tag === children[i]!.tag && !(children[i]!.children ?? []).length && !c.children.length)) {
    const patches = new Map<NodeId, Record<string, string | null>>();
    current.forEach((c, i) => {
      const next = children[i]!.attrs;
      const patch: Record<string, string | null> = { ...next };
      for (const key of Object.keys(c.attrs)) if (!(key in next)) patch[key] = null;
      patches.set(c.id, patch);
    });
    if (patches.size) history.execute(new SetAttrsCommand(doc, patches, label));
    return;
  }
  if (def.children.length) history.execute(new RemoveCommand(doc, [...def.children], label));
  for (const spec of children) {
    const nodes: SvgNode[] = [];
    const el = build(spec, null, nodes);
    history.execute(new InsertCommand(doc, { rootId: el.id, nodes, animations: {}, destinations: [] }, def.id, Infinity, label));
  }
}

/** Elements (other than `except`) whose attributes point to `#id`. */
export function usersOf(id: string, except?: NodeId): NodeId[] {
  const url = new RegExp(`url\\(\\s*['"]?#${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]?\\s*\\)`);
  const users: NodeId[] = [];
  for (const node of doc.walk()) {
    if (node.kind !== 'element' || node.id === except) continue;
    if (Object.entries(node.attrs).some(([k, v]) => url.test(v) || ((k === 'href' || k === 'xlink:href') && v === `#${id}`))) users.push(node.id);
  }
  return users;
}

/** Remove a managed definition nobody uses any more. */
export function pruneDef(def: ElementNode | null, label: string): void {
  if (!def || !def.attrs.id || !(MANAGED in def.attrs) || !doc.has(def.id)) return;
  if (usersOf(def.attrs.id).length === 0) history.execute(new RemoveCommand(doc, [def.id], label));
}
