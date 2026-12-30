/**
 * Typing on the canvas: a rich text editor laid over the <text> element,
 * with the same layout the drawing will get (see text/html.ts). The drawn
 * text is hidden meanwhile and rewritten when typing ends: Escape, a click
 * outside, or switching elements.
 */
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { elementToCanvas } from '@/canvas/stage';
import { selection } from '@/state/selection';
import { doc } from '@/state/editor';
import { view } from '@/state/view';
import {
  applyParagraph,
  applyRunStyle,
  attachEditor,
  editingSession,
  editorInput,
  editorStyle,
  editorTick,
  finishEditing,
  textEditing,
  textState,
  trackSelection,
} from '@/text/session';
import { paraLength } from '@/text/html';

/** Places that keep typing going when clicked (the inspector edits the selection). */
const KEEP = '.panel-right, .font-picker, .toasts, .rt-keep';

let separatorSet = false;

export function TextEditor() {
  const editing = textEditing.value;
  view.value; // follow zoom and pan
  editorTick.value; // follow box changes (size, position)
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!editing || !el) return;
    if (!separatorSet) {
      document.execCommand('defaultParagraphSeparator', false, 'div');
      separatorSet = true;
    }
    attachEditor(el);
    el.focus();
    // Caret at the end of the text.
    const s = window.getSelection();
    s?.selectAllChildren(el);
    s?.collapseToEnd();
    trackSelection();
    return () => attachEditor(null);
  }, [editing?.id]);

  // End typing on a click elsewhere, or when the selection moves to another element.
  useEffect(() => {
    if (!editing) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t && (ref.current?.contains(t) || t.closest(KEEP))) return;
      finishEditing();
    };
    const onSelection = () => trackSelection();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('selectionchange', onSelection);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('selectionchange', onSelection);
    };
  }, [editing?.id]);

  useEffect(() => {
    if (editing && !(selection.value.length === 1 && selection.value[0] === editing.id)) finishEditing();
  }, [selection.value, editing?.id]);

  const session = editingSession();
  if (!editing || !session || !doc.has(editing.id)) return null;
  const m = elementToCanvas(editing.id);
  if (!m) return null;
  const r = session.rich;
  const s = 1 / session.k;
  // user → canvas, then the box origin, then the editor's own scale.
  const transform = `matrix(${m.a * s},${m.b * s},${m.c * s},${m.d * s},${m.a * r.x + m.c * r.y + m.e},${m.b * r.x + m.d * r.y + m.f})`;

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    const mod = e.metaKey || e.ctrlKey;
    const ids = [editing.id];
    if (e.key === 'Escape') {
      e.preventDefault();
      finishEditing();
      return;
    }
    if (mod && !e.altKey && ['b', 'i', 'u'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      const style = editorStyle();
      const key = e.key.toLowerCase();
      if (key === 'b') void applyRunStyle(ids, { fontWeight: (style?.fontWeight ?? 400) >= 600 ? 400 : 700 }, 'Bold');
      if (key === 'i') void applyRunStyle(ids, { italic: !style?.italic }, 'Italic');
      if (key === 'u') void applyRunStyle(ids, { underline: !style?.underline }, 'Underline');
      return;
    }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      void applyRunStyle(ids, { strike: !editorStyle()?.strike }, 'Strikethrough');
      return;
    }
    if (e.key !== 'Tab' && e.key !== 'Enter') return;
    const state = textState(editing.id);
    const para = state.paragraphs[0];
    if (e.key === 'Tab' && para?.list) {
      e.preventDefault();
      applyParagraph(ids, (p) => (p.list ? { level: Math.min(5, Math.max(1, (p.level ?? 1) + (e.shiftKey ? -1 : 1))) } : {}), 'Change list level');
      return;
    }
    // Enter in an empty list item leaves the list.
    if (e.key === 'Enter' && !e.shiftKey && para?.list && state.paragraphs.length === 1 && paraLength(para) === 0) {
      e.preventDefault();
      applyParagraph(ids, () => ({ list: undefined, level: undefined }), 'End list');
    }
  };

  const onPaste = (e: ClipboardEvent) => {
    e.preventDefault();
    const text = e.clipboardData?.getData('text/plain') ?? '';
    document.execCommand('insertText', false, text.replace(/\r\n?/g, '\n'));
  };

  return (
    <div
      ref={ref}
      class="rt-box rt-editor"
      contentEditable
      role="textbox"
      aria-multiline="true"
      aria-label="Text"
      spellcheck={false}
      style={{ transform, '--inv': String(1 / (Math.hypot(m.a, m.b) * s || 1)) }}
      onKeyDown={onKeyDown}
      onInput={editorInput}
      onPaste={onPaste}
      onPointerDown={(e) => e.stopPropagation()}
      onDblClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    />
  );
}
