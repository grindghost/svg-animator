/**
 * Clipping: which element a <clipPath> clips, and which shapes make it.
 * The shapes inside a clipPath are edited on the canvas as if they sat on
 * the clipped element (they share its user space).
 */
import type { ElementNode, NodeId, SvgDocument } from './model';

/** What a clipPath may hold (no groups). */
export const CLIP_SHAPE_TAGS = new Set(['rect', 'circle', 'ellipse', 'polygon', 'polyline', 'path', 'line', 'text', 'use']);

/** `id` from a `clip-path` attribute or style declaration: `url(#id)`. */
export function clipRef(attrs: Readonly<Record<string, string>>): string | null {
  const value = attrs['clip-path'] ?? attrs.style?.match(/(?:^|;)\s*clip-path\s*:\s*([^;]+)/i)?.[1];
  const m = value?.match(/^\s*url\(\s*['"]?#([^'")\s]+)['"]?\s*\)\s*$/);
  return m ? m[1]! : null;
}

interface Index {
  /** clipPath node → elements it clips, in document order. */
  users: Map<NodeId, NodeId[]>;
  /** clipped element → its clipPath node. */
  clipOf: Map<NodeId, NodeId>;
}

const cache = new WeakMap<SvgDocument, { index: Index | null }>();

function index(doc: SvgDocument): Index {
  let entry = cache.get(doc);
  if (!entry) {
    const fresh: { index: Index | null } = { index: null };
    entry = fresh;
    cache.set(doc, fresh);
    doc.subscribe(() => (fresh.index = null));
  }
  if (entry.index) return entry.index;
  const byId = new Map<string, NodeId>();
  const elements: ElementNode[] = [];
  for (const node of doc.walk()) {
    if (node.kind !== 'element') continue;
    elements.push(node);
    if (node.tag === 'clipPath' && node.attrs.id && !byId.has(node.attrs.id)) byId.set(node.attrs.id, node.id);
  }
  const users = new Map<NodeId, NodeId[]>();
  const clipOf = new Map<NodeId, NodeId>();
  for (const el of elements) {
    const ref = clipRef(el.attrs);
    const clip = ref ? byId.get(ref) : undefined;
    if (!clip || doc.contains(clip, el.id)) continue;
    clipOf.set(el.id, clip);
    users.set(clip, [...(users.get(clip) ?? []), el.id]);
  }
  entry.index = { users, clipOf };
  return entry.index;
}

/** The clipPath that clips `id`, if any. */
export const clipPathOf = (doc: SvgDocument, id: NodeId): NodeId | null => index(doc).clipOf.get(id) ?? null;

/** Elements a clipPath clips. */
export const clipUsers = (doc: SvgDocument, clipPathId: NodeId): readonly NodeId[] => index(doc).users.get(clipPathId) ?? [];

/** For a shape inside a clipPath in use: the element it clips (the first one). */
export function clipOwner(doc: SvgDocument, id: NodeId): NodeId | null {
  if (!doc.has(id)) return null;
  const node = doc.get(id);
  if (node.kind !== 'element' || !CLIP_SHAPE_TAGS.has(node.tag) || !node.parent) return null;
  if (doc.element(node.parent).tag !== 'clipPath') return null;
  return clipUsers(doc, node.parent)[0] ?? null;
}

/** The shapes making the clip of `id` (none when it isn't clipped). */
export function clipShapesOf(doc: SvgDocument, id: NodeId): NodeId[] {
  const clip = clipPathOf(doc, id);
  if (!clip) return [];
  return doc.element(clip).children.filter((c) => {
    const n = doc.get(c);
    return n.kind === 'element' && CLIP_SHAPE_TAGS.has(n.tag);
  });
}
