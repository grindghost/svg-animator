/**
 * What is selected, and which group the user has "entered" (double-click).
 * Shared by the canvas and the layers panel. Not part of the undo history.
 */
import { computed, signal } from '@preact/signals';
import type { NodeId } from '@/core/model';
import { doc } from './editor';
import { clipOwner } from '@/core/clip';

export const selection = signal<readonly NodeId[]>([]);

/** Group whose children are selected by a click. `null` = the root. */
export const scope = signal<NodeId | null>(null);

export const selectionSet = computed(() => new Set(selection.value));

/**
 * The "master" of a multi-selection (clicked again once selected): align,
 * distribute and the pathfinder work from it. Null aligns to the artboard.
 */
const keyChoice = signal<NodeId | null>(null);
export const keyObject = computed(() => {
  const k = keyChoice.value;
  return k && selection.value.length > 1 && selectionSet.value.has(k) ? k : null;
});

/** Make `id` the master, or drop it if it already is. */
export function toggleKeyObject(id: NodeId): void {
  keyChoice.value = keyObject.value === id ? null : id;
}

/** Elements that are plumbing, never selected on the canvas. */
export const NON_VISUAL = new Set([
  'defs', 'style', 'title', 'desc', 'metadata', 'linearGradient', 'radialGradient', 'clipPath', 'mask',
  'filter', 'symbol', 'marker', 'pattern', 'animate', 'animateTransform', 'animateMotion', 'set', 'script',
]);

export function isSelectable(id: NodeId): boolean {
  if (!doc.has(id) || id === doc.rootId) return false;
  const node = doc.get(id);
  if (node.kind !== 'element' || NON_VISUAL.has(node.tag)) return false;
  // The shapes of a clip in use are edited where they clip.
  if (clipOwner(doc, id)) return true;
  // Nothing inside definitions is drawn where it sits.
  for (let cur = node.parent; cur; cur = doc.get(cur).parent) {
    const tag = doc.element(cur).tag;
    if (NON_VISUAL.has(tag)) return false;
    // A tspan is part of its text: the text is what gets selected.
    if (tag === 'text') return false;
  }
  return true;
}

export const scopeId = () => (scope.value && doc.has(scope.value) ? scope.value : doc.rootId);

/** The ancestor of `id` (or itself) that is a direct child of the current scope. */
export function scopeLevel(id: NodeId | null): NodeId | null {
  const scopeNode = scopeId();
  for (let cur = id; cur; cur = doc.get(cur).parent) {
    if (doc.get(cur).parent === scopeNode) return isSelectable(cur) ? cur : null;
  }
  return null;
}

/** Selectable children of the current scope, in document order. */
export function scopeChildren(): NodeId[] {
  const s = scopeId();
  return s ? doc.element(s).children.filter(isSelectable) : [];
}

export function select(ids: Iterable<NodeId>): void {
  const next = [...new Set(ids)].filter(isSelectable);
  if (next.length === selection.value.length && next.every((id, i) => id === selection.value[i])) return;
  selection.value = next;
}

export function toggleSelected(id: NodeId): void {
  const set = selectionSet.value;
  select(set.has(id) ? selection.value.filter((s) => s !== id) : [...selection.value, id]);
}

export function clearSelection(): void {
  select([]);
}

/** Leave the entered group, or clear the selection. */
export function escape(): void {
  if (selection.value.length) clearSelection();
  else if (scope.value) {
    const parent = doc.has(scope.value) ? doc.get(scope.value).parent : null;
    const left = scope.value;
    scope.value = parent && parent !== doc.rootId ? parent : null;
    if (doc.has(left)) select([left]);
  }
}

// Keep selection and scope valid when nodes disappear (delete, undo of an import…).
doc.subscribe((change) => {
  if (change.type === 'reset') {
    selection.value = [];
    scope.value = null;
    return;
  }
  if (change.type !== 'children') return;
  if (scope.value && !doc.has(scope.value)) scope.value = null;
  const kept = selection.value.filter((id) => doc.has(id) && isSelectable(id));
  if (kept.length !== selection.value.length) selection.value = kept;
});
