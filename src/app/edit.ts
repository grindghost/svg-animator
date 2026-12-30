/** Editing operations on the selection: delete, duplicate, nudge, clipboard. */
import { signal } from '@preact/signals';
import { IDENTITY } from '@/core/geometry';
import { InsertCommand, RemoveCommand } from '@/core/commands';
import { reidentify, type ElementNode, type NodeId, type Subtree } from '@/core/model';
import { dedupeIds, idsIn } from '@/io/ids';
import { buildClipboard, planPaste } from '@/canvas/clipboard';
import { moveSelection } from '@/canvas/interaction';
import { elementToRoot } from '@/canvas/stage';
import { doc, history, notify } from '@/state/editor';
import { scopeChildren, scopeId, select, selection } from '@/state/selection';
import { view } from '@/state/view';
import { importFiles } from './actions';

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

export function deleteSelection(): void {
  const ids = [...selection.value];
  if (!ids.length) return;
  history.execute(new RemoveCommand(doc, ids, ids.length > 1 ? `Delete ${plural(ids.length, 'element')}` : 'Delete'));
}

export function selectAll(): void {
  select(scopeChildren());
}

/** Move the selection by (dx, dy) root user units. */
export function nudge(dx: number, dy: number): void {
  const z = view.value.zoom;
  moveSelection(dx * z, dy * z, 'Nudge');
}

/** Copies right above their originals, same position. */
export function duplicateSelection(): void {
  const order = [...doc.walk()].map((n) => n.id);
  const ids = [...selection.value].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  if (!ids.length) return;
  const created: NodeId[] = [];
  const label = ids.length > 1 ? `Duplicate ${plural(ids.length, 'element')}` : 'Duplicate';
  history.transact(label, () => {
    for (const id of ids) {
      const copy = reidentify({ ...doc.extract(id), destinations: [] }, () => doc.newId());
      dedupeIds(copy, idsIn(doc.walk()));
      const parent = doc.get(id).parent!;
      history.execute(new InsertCommand(doc, copy, parent, doc.indexOf(id) + 1, label));
      created.push(copy.rootId);
    }
  });
  select(created);
}

// ---------- Clipboard ----------

export function copySelection(): string {
  return buildClipboard(doc, selection.value, elementToRoot);
}

/** Paste SVG text into the current group. Returns false if the text isn't SVG. */
export function pasteText(text: string): boolean {
  if (doc.isEmpty) {
    if (!/<svg[\s>]/i.test(text)) return false;
    void importFiles([new File([text], 'Pasted.svg', { type: 'image/svg+xml' })]);
    return true;
  }
  const target = scopeId()!;
  let plan;
  try {
    plan = planPaste(doc, text, target === doc.rootId ? IDENTITY : (elementToRoot(target) ?? IDENTITY));
  } catch (error) {
    notify(`Could not paste: ${error instanceof Error ? error.message : 'invalid SVG'}`, 'error');
    return true;
  }
  if (!plan) return false;

  const items = plan.foreign ? plan.items.map(wrapForeign) : plan.items;
  const created: NodeId[] = [];
  history.transact('Paste', () => {
    if (plan.defs.length) {
      const defsId = ensureDefs();
      for (const d of plan.defs) history.execute(new InsertCommand(doc, d, defsId, Infinity, 'Paste'));
    }
    const parent = plan.foreign ? doc.rootId! : target;
    for (const item of items) {
      history.execute(new InsertCommand(doc, item, parent, Infinity, 'Paste'));
      created.push(item.rootId);
    }
  });
  select(created);
  return true;
}

/** A whole foreign SVG pastes as a movable group, like an imported file. */
function wrapForeign(sub: Subtree): Subtree {
  const root = sub.nodes.find((n) => n.id === sub.rootId) as ElementNode;
  const [, , w, h] = (root.attrs.viewBox ?? '').split(/[\s,]+/).map(Number);
  if (!root.attrs.width && w) root.attrs.width = String(w);
  if (!root.attrs.height && h) root.attrs.height = String(h);
  const group: ElementNode = { kind: 'element', id: doc.newId(), tag: 'g', attrs: {}, children: [root.id], parent: null };
  root.parent = group.id;
  return { ...sub, rootId: group.id, nodes: [group, ...sub.nodes] };
}

/** The root's <defs>, created (undoably) if missing. */
function ensureDefs(): NodeId {
  const root = doc.root!;
  const existing = root.children.find((id) => {
    const n = doc.get(id);
    return n.kind === 'element' && n.tag === 'defs';
  });
  if (existing) return existing;
  const defs: ElementNode = { kind: 'element', id: doc.newId(), tag: 'defs', attrs: {}, children: [], parent: null };
  history.execute(new InsertCommand(doc, { rootId: defs.id, nodes: [defs], animations: {}, destinations: [] }, root.id, 0, 'Add defs'));
  return defs.id;
}

/**
 * Last copy made in this tab. The context menu can't fire real paste events;
 * it reads the clipboard API and falls back to this when reading is refused.
 */
export const lastCopied = signal<string | null>(null);

export async function menuCopy(cut = false): Promise<void> {
  const text = copySelection();
  if (!text) return;
  lastCopied.value = text;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Still pasteable inside the editor through `lastCopied`.
  }
  if (cut) {
    const n = selection.value.length;
    history.execute(new RemoveCommand(doc, [...selection.value], n > 1 ? `Cut ${plural(n, 'element')}` : 'Cut'));
  }
}

export async function menuPaste(): Promise<void> {
  let text: string | null = null;
  try {
    text = await navigator.clipboard.readText();
  } catch {
    // Permission refused or unsupported.
  }
  if (text && pasteText(text)) return;
  if (lastCopied.value && pasteText(lastCopied.value)) return;
  notify('Nothing to paste here. Press ⌘V / Ctrl+V to paste from another app.');
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/** System clipboard events: work without permission prompts. */
export function installClipboard(): () => void {
  const onCopy = (e: ClipboardEvent, cut: boolean) => {
    if (isTyping(e.target) || !selection.value.length || !e.clipboardData) return;
    const text = copySelection();
    if (!text) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', text);
    lastCopied.value = text;
    if (cut) {
      const n = selection.value.length;
      history.execute(new RemoveCommand(doc, [...selection.value], n > 1 ? `Cut ${plural(n, 'element')}` : 'Cut'));
    }
  };
  const copy = (e: ClipboardEvent) => onCopy(e, false);
  const cut = (e: ClipboardEvent) => onCopy(e, true);
  const paste = (e: ClipboardEvent) => {
    if (isTyping(e.target) || !e.clipboardData) return;
    const files = [...e.clipboardData.files].filter((f) => /\.(svg|svganim)$/i.test(f.name) || f.type === 'image/svg+xml');
    if (files.length) {
      e.preventDefault();
      void importFiles(files);
      return;
    }
    const text = e.clipboardData.getData('image/svg+xml') || e.clipboardData.getData('text/plain');
    if (text && pasteText(text)) e.preventDefault();
  };
  document.addEventListener('copy', copy);
  document.addEventListener('cut', cut);
  document.addEventListener('paste', paste);
  return () => {
    document.removeEventListener('copy', copy);
    document.removeEventListener('cut', cut);
    document.removeEventListener('paste', paste);
  };
}
