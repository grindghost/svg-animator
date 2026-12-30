/**
 * Clipping masks, as in Illustrator: the frontmost selected shape cuts the
 * others. They go in a new group clipped by a <clipPath> holding the shape,
 * which stays editable on the canvas (see core/clip and canvas/stage).
 */
import { group, inDocumentOrder, topLevel } from '@/core/arrange';
import { CLIP_SHAPE_TAGS, clipOwner, clipPathOf, clipShapesOf, clipUsers } from '@/core/clip';
import { InsertCommand, MoveCommand, RemoveCommand, SetAttrsCommand } from '@/core/commands';
import { formatTransform, invert, multiply } from '@/core/geometry';
import type { ElementNode, NodeId } from '@/core/model';
import { elementToCanvas, parentToCanvas } from '@/canvas/stage';
import { doc, history, notify } from '@/state/editor';
import { select, selection } from '@/state/selection';
import { arrangeContext } from './arrange';
import { ensureDefs, uniqueId } from './defs';

const selected = () => selection.value.filter((id) => doc.has(id));

/** Why the selection can't become a clipping mask, or null. */
export function clipBlocker(): string | null {
  const ids = inDocumentOrder(doc, topLevel(doc, selected()));
  if (ids.length < 2) return 'Select the shape to clip with (in front) and what it should clip.';
  if (ids.some((id) => clipOwner(doc, id))) return 'A clip shape can’t be clipped again.';
  const front = doc.element(ids[ids.length - 1]!);
  if (!CLIP_SHAPE_TAGS.has(front.tag) || front.tag === 'line') return 'The frontmost element must be a shape or a text (not a group or an image).';
  return null;
}

export function makeClippingMask(): void {
  const blocker = clipBlocker();
  if (blocker) {
    notify(blocker, 'error');
    return;
  }
  const ids = inDocumentOrder(doc, topLevel(doc, selected()));
  const shape = ids[ids.length - 1]!;
  const content = ids.slice(0, -1);
  // The new group has no transform: its user space is its parent's.
  const groupSpace = parentToCanvas(content[content.length - 1]!);
  const shapeSpace = elementToCanvas(shape);
  if (!groupSpace || !shapeSpace) return;

  history.transact('Make clipping mask', () => {
    const g = group(arrangeContext, content);
    if (!g) return;
    const defs = ensureDefs();
    const clip: ElementNode = { kind: 'element', id: doc.newId(), tag: 'clipPath', attrs: { id: uniqueId('clip') }, children: [], parent: null };
    history.execute(new InsertCommand(doc, { rootId: clip.id, nodes: [clip], animations: {}, destinations: [] }, defs, doc.element(defs).children.length, 'Make clipping mask'));
    // Same place on screen, now in the group's user space.
    const local = multiply(invert(groupSpace), shapeSpace);
    history.execute(new MoveCommand(doc, shape, clip.id, 0, 'Make clipping mask'));
    history.execute(SetAttrsCommand.one(doc, shape, { transform: formatTransform(local) || null }, 'Make clipping mask'));
    history.execute(SetAttrsCommand.one(doc, g, { 'clip-path': `url(#${clip.attrs.id})` }, 'Make clipping mask'));
    select([g]);
  });
}

/** Clipped elements the selection points to: selected ones, or the owners of selected clip shapes. */
function clippedInSelection(): NodeId[] {
  const out = new Set<NodeId>();
  for (const id of selected()) {
    const owner = clipOwner(doc, id);
    if (owner) out.add(owner);
    else if (clipPathOf(doc, id)) out.add(id);
  }
  return [...out];
}

export const canReleaseClip = () => clippedInSelection().length > 0;

/**
 * Take the clip off: its shapes come back as normal elements, in front of
 * what they clipped (inside it when it is a group).
 */
export function releaseClippingMask(): void {
  const targets = clippedInSelection();
  if (!targets.length) {
    notify('Select a clipped element or its clip shape.', 'error');
    return;
  }
  const freed: NodeId[] = [];
  let shared = false;
  history.transact('Release clipping mask', () => {
    for (const el of targets) {
      const clip = clipPathOf(doc, el)!;
      const shapes = clipShapesOf(doc, el);
      // Measure while they still clip: afterwards they'd be measured inside <defs>.
      const before = new Map(shapes.map((s) => [s, elementToCanvas(s)]));
      const attrs = doc.element(el).attrs;
      const style = attrs.style?.split(';').filter((d) => d.trim() && !/^\s*clip-path\s*:/i.test(d)).join(';').trim();
      history.execute(SetAttrsCommand.one(doc, el, { 'clip-path': null, ...(attrs.style !== undefined ? { style: style || null } : {}) }, 'Release clipping mask'));
      // A clip other elements use stays where it is.
      if (clipUsers(doc, clip).length) {
        shared = true;
        continue;
      }
      const isGroup = doc.element(el).tag === 'g';
      const parent = isGroup ? el : doc.get(el).parent!;
      const space = isGroup ? elementToCanvas(el) : parentToCanvas(el);
      for (const s of shapes) {
        const index = isGroup ? doc.element(el).children.length : doc.indexOf(el) + 1;
        history.execute(new MoveCommand(doc, s, parent, index, 'Release clipping mask'));
        const at = before.get(s);
        if (at && space) {
          history.execute(SetAttrsCommand.one(doc, s, { transform: formatTransform(multiply(invert(space), at)) || null }, 'Release clipping mask'));
        }
        freed.push(s);
      }
      if (!doc.element(clip).children.some((c) => doc.get(c).kind === 'element')) history.execute(new RemoveCommand(doc, [clip], 'Release clipping mask'));
    }
  });
  if (freed.length) select(freed);
  if (shared) notify('That clip is also used by other elements: it stays on them.');
}
