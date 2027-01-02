/**
 * The document cut down to some of its elements. Everything around them
 * goes; their groups, the styles and the definitions they use stay, so they
 * look and move as they do in the full drawing. Node ids are unchanged.
 */
import { SvgDocument, type NodeId } from '@/core/model';
import { clipOwner } from '@/core/clip';
import { referencedIds } from '@/io/ids';
import { NON_VISUAL } from '@/state/selection';

export function onlyElements(source: SvgDocument, ids: readonly NodeId[]): SvgDocument | null {
  const wanted = new Set(ids.filter((id) => source.has(id)).map((id) => clipOwner(source, id) ?? id));
  if (!source.rootId || !wanted.size) return null;
  const doc = new SvgDocument();
  doc.load(source.extract(source.rootId));

  const path = new Set<NodeId>();
  for (const id of wanted) for (let cur = doc.get(id).parent; cur; cur = doc.get(cur).parent) path.add(cur);
  const dropped = new Set<NodeId>();
  const visit = (id: NodeId): void => {
    for (const childId of doc.element(id).children) {
      const child = doc.get(childId);
      if (wanted.has(childId)) continue;
      if (path.has(childId)) visit(childId);
      else if (child.kind === 'text' || !NON_VISUAL.has(child.tag)) dropped.add(childId);
    }
  };
  visit(doc.rootId!);

  // What the kept elements point at, directly or not. A definition is anything with an id, drawn or not.
  const byId = new Map<string, NodeId>();
  for (const n of doc.walk()) if (n.kind === 'element' && n.attrs.id) byId.set(n.attrs.id, n.id);
  const definitions = new Set<NodeId>();
  for (const n of doc.walk()) if (n.kind === 'element' && n.tag === 'defs') for (const c of n.children) definitions.add(c);
  const isLoose = (id: NodeId): NodeId | null => {
    for (let cur: NodeId | null = id; cur; cur = doc.get(cur).parent) if (dropped.has(cur) || definitions.has(cur)) return cur;
    return null;
  };
  const used = new Set<NodeId>();
  const queue = [...doc.walk()].filter((n) => !isLoose(n.id)).map((n) => n.id);
  const seen = new Set(queue);
  while (queue.length) {
    for (const ref of referencedIds([doc.get(queue.pop()!)])) {
      const target = byId.get(ref);
      if (!target) continue;
      const loose = isLoose(target);
      // Inside defs the whole definition stays; elsewhere only the element itself is needed.
      const keep = loose && definitions.has(loose) ? loose : target;
      if (loose) used.add(keep);
      for (const n of doc.walk(keep)) {
        if (seen.has(n.id)) continue;
        seen.add(n.id);
        queue.push(n.id);
      }
    }
  }

  // Drawn elements that are only referenced (by a <use>, a text on a path) move to definitions.
  const referenced = [...used].filter((id) => !definitions.has(id) && ![...used].some((other) => other !== id && doc.contains(other, id)));
  if (referenced.length) {
    const defs = doc.newId();
    doc.insert({ rootId: defs, nodes: [{ kind: 'element', id: defs, tag: 'defs', attrs: {}, children: [], parent: null }], animations: {}, destinations: [] }, doc.rootId!, 0);
    for (const id of referenced) doc.move(id, defs, Infinity);
  }
  for (const id of dropped) if (!referenced.includes(id)) doc.remove(id);
  for (const id of definitions) {
    if (!doc.has(id) || used.has(id)) continue;
    const node = doc.get(id);
    // A style sheet or an element without an id can't be proven useless.
    if (node.kind === 'element' && node.attrs.id && node.tag !== 'style') doc.remove(id);
  }
  return doc;
}
