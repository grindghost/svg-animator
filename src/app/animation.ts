/** Animation editing and playback, as the inspector, top bar and export use them. */
import { signal } from '@preact/signals';
import { animationMarkup } from '@/anim/smil';
import { createAnimation } from '@/anim/catalog';
import { SetAnimationsCommand } from '@/core/commands';
import type { AnimationSpec, ElementNode, NodeId } from '@/core/model';
import { serializeDocument } from '@/io/serialize';
import { selectionDocument } from '@/canvas/clipboard';
import { elementToRoot, parentSpaceBox } from '@/canvas/stage';
import { doc, history } from '@/state/editor';
import { fontStyleMarkup } from '@/text/session';

/** SMIL for one element, measured on the live canvas. */
export function renderAnimations(node: ElementNode, animations: readonly AnimationSpec[], uid: () => string) {
  const parent = node.parent ? doc.element(node.parent) : null;
  return animationMarkup(animations, { box: parentSpaceBox(node.id), uid, direct: parent?.tag === 'clipPath' });
}

/** The animated file, exactly as exported. */
export function animatedSvg(options: { metadata?: boolean; pretty?: boolean; fonts?: boolean } = {}): string {
  const { fonts = false, ...rest } = options;
  return serializeDocument(doc, { ...rest, renderAnimations, extraDefs: fonts ? [fontStyleMarkup()] : [] });
}

/**
 * The selected elements as a standalone, readable SVG file: their
 * definitions included, no editor metadata. With `animations`, their SMIL
 * too, exactly as the export writes it.
 */
export function selectionSvg(ids: readonly NodeId[], options: { animations?: boolean } = {}): string {
  const built = selectionDocument(doc, ids, elementToRoot, { wrapAncestors: options.animations });
  if (!built) return '';
  const original = (node: ElementNode) => {
    const id = built.source.get(node.id);
    return id && doc.has(id) ? doc.element(id) : node;
  };
  return serializeDocument(built.doc, {
    metadata: false,
    pretty: true,
    renderAnimations: options.animations ? (node, anims, uid) => renderAnimations(original(node), anims, uid) : undefined,
  });
}

// ---------- Playback ----------

/** Canvas shows the exported animation instead of the editable drawing. */
export const playing = signal(false);

export const hasAnimations = () => doc.animatedNodes().length > 0;

export function togglePlay(force?: boolean): void {
  playing.value = force ?? (!playing.value && hasAnimations());
}

// ---------- Editing ----------

function setAnimations(id: NodeId, next: AnimationSpec[], label: string): void {
  history.execute(new SetAnimationsCommand(doc, id, next, label));
}

export function addAnimation(id: NodeId, type: string): AnimationSpec {
  const spec = createAnimation(type);
  setAnimations(id, [...doc.animationsOf(id), spec], 'Add animation');
  playing.value = true;
  return spec;
}

export function removeAnimation(id: NodeId, animationId: string): void {
  setAnimations(id, doc.animationsOf(id).filter((a) => a.id !== animationId), 'Remove animation');
  if (!hasAnimations()) playing.value = false;
}

export function moveAnimation(id: NodeId, animationId: string, delta: -1 | 1): void {
  const list = [...doc.animationsOf(id)];
  const i = list.findIndex((a) => a.id === animationId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  setAnimations(id, list, 'Reorder animations');
}

export function updateAnimation(id: NodeId, animationId: string, patch: Partial<AnimationSpec>, label = 'Change animation'): void {
  const list = doc.animationsOf(id).map((a) =>
    a.id === animationId ? { ...a, ...patch, params: { ...a.params, ...(patch.params ?? {}) } } : a,
  );
  setAnimations(id, list, label);
}

/** Slider drags: everything between begin and end is one undo step. */
export function beginLiveEdit(label: string): void {
  if (!history.inTransaction) history.begin(label);
}

export function endLiveEdit(): void {
  if (history.inTransaction) history.commit();
}
