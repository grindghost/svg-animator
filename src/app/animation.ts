/** Animation editing and playback, as the inspector, top bar and export use them. */
import { signal } from '@preact/signals';
import { animationMarkup } from '@/anim/smil';
import { createAnimation, newAnimationId } from '@/anim/catalog';
import { SetAnimationsCommand } from '@/core/commands';
import type { AnimationSpec, ElementNode, NodeId } from '@/core/model';
import { serializeDocument } from '@/io/serialize';
import { selectionDocument } from '@/canvas/clipboard';
import { elementToRoot, parentSpaceBox } from '@/canvas/stage';
import { doc, history, inspectorOpen, notify, togglePanel } from '@/state/editor';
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
 * The drawing with only the previewed elements moving: their own animations
 * plus the one being tried, so the combination shows before it is applied.
 */
function previewSvg(preview: AnimationPreview): string {
  const ids = new Set(preview.ids);
  return serializeDocument(doc, {
    metadata: false,
    renderAnimations,
    animationsOf: (id) => (ids.has(id) ? [...doc.animationsOf(id), preview.spec] : []),
  });
}

/** What the canvas plays: the whole animation, or a preview from the picker. */
export function playbackSvg(): string {
  const preview = previewAnimation.value;
  return preview ? previewSvg(preview) : animatedSvg({ metadata: false });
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

export interface AnimationPreview {
  ids: readonly NodeId[];
  spec: AnimationSpec;
}

/** An animation tried on the selection (hovered in the picker), not in the document. */
export const previewAnimation = signal<AnimationPreview | null>(null);

export function startPreview(ids: readonly NodeId[], type: string): void {
  const current = previewAnimation.value;
  if (current?.spec.type === type && current.ids.length === ids.length && current.ids.every((id, i) => id === ids[i])) return;
  previewAnimation.value = { ids: [...ids], spec: createAnimation(type) };
}

export function stopPreview(): void {
  previewAnimation.value = null;
}

export function togglePlay(force?: boolean): void {
  playing.value = force ?? (!playing.value && hasAnimations());
}

// ---------- Editing ----------

function setAnimations(id: NodeId, next: AnimationSpec[], label: string): void {
  history.execute(new SetAnimationsCommand(doc, id, next, label));
}

export function addAnimation(id: NodeId, type: string): AnimationSpec {
  previewAnimation.value = null;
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

// ---------- Copy and paste ----------

/** Animations copied from an element, to paste on others. */
export const copiedAnimations = signal<AnimationSpec[] | null>(null);

export function copyAnimations(id: NodeId): void {
  const list = doc.animationsOf(id);
  if (!list.length) return;
  copiedAnimations.value = list.map((a) => ({ ...a, params: { ...a.params } }));
  notify(`Copied ${list.length === 1 ? 'the animation' : `${list.length} animations`}`, 'success');
}

/** Append the copied animations to each element, after the ones it has. */
export function pasteAnimations(ids: readonly NodeId[]): void {
  const copied = copiedAnimations.value;
  if (!copied?.length || !ids.length) return;
  history.transact(ids.length > 1 ? `Paste animations on ${ids.length} elements` : 'Paste animations', () => {
    for (const id of ids) {
      const fresh = copied.map((a) => ({ ...a, id: newAnimationId(), params: { ...a.params } }));
      setAnimations(id, [...doc.animationsOf(id), ...fresh], 'Paste animations');
    }
  });
  playing.value = true;
}

// ---------- Inspector ----------

/** Which inspector tab shows a selection. */
export const inspectorTab = signal<'design' | 'animate'>('design');

/** Set to ask the Animate tab to open its picker (from the context menu); the picker clears it. */
export const pickerRequest = signal(false);

/** Show the Animate tab with the picker open. */
export function openAnimationPicker(): void {
  inspectorTab.value = 'animate';
  if (!inspectorOpen.value) togglePanel('inspector');
  pickerRequest.value = true;
}
