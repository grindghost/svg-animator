/**
 * Typing on the canvas. An invisible input sits over the <text> element and
 * writes into the model as you type, so the real text renders underneath
 * (with its own font and color). Enter, Escape or clicking away finishes.
 */
import { useLayoutEffect, useRef } from 'preact/hooks';
import { RemoveCommand, SetTextCommand } from '@/core/commands';
import { apply } from '@/core/geometry';
import { textEditing } from '@/canvas/draw';
import { canvasBox, elementToCanvas } from '@/canvas/stage';
import { doc, history } from '@/state/editor';
import { view } from '@/state/view';

function finish(): void {
  const editing = textEditing.value;
  if (!editing) return;
  textEditing.value = null;
  if (!history.inTransaction) return;
  const node = doc.has(editing.textNode) ? doc.get(editing.textNode) : null;
  const empty = !node || node.kind !== 'text' || !node.text.trim();
  if (empty && editing.isNew) return history.rollback();
  if (empty && doc.has(editing.id)) history.execute(new RemoveCommand(doc, [editing.id], 'Delete text'));
  history.commit();
}

export function TextEditor() {
  const editing = textEditing.value;
  view.value; // follow zoom and pan
  const ref = useRef<HTMLInputElement>(null);

  // Focus before the next key press arrives; an existing text gets the caret at its end.
  useLayoutEffect(() => {
    const input = ref.current;
    if (!editing || !input) return;
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [editing?.id]);

  if (!editing || !doc.has(editing.id)) return null;
  const el = doc.element(editing.id);
  const node = doc.get(editing.textNode);
  const text = node.kind === 'text' ? node.text : '';
  const m = elementToCanvas(editing.id);
  if (!m) return null;

  const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
  const fontSize = parseFloat(el.attrs['font-size'] ?? '16') || 16;
  const px = fontSize * scale;
  // Empty text has no box: place the input from the baseline.
  const box = text ? canvasBox(editing.id) : null;
  const origin = apply(m, { x: parseFloat(el.attrs.x ?? '0') || 0, y: (parseFloat(el.attrs.y ?? '0') || 0) - fontSize * 0.8 });
  const left = box ? box.x : origin.x;
  const top = box ? box.y : origin.y;

  return (
    <input
      ref={ref}
      class="text-editor"
      aria-label="Text"
      spellcheck={false}
      value={text}
      size={Math.max(1, text.length + 1)}
      style={{ left: `${left}px`, top: `${top}px`, height: `${box ? box.height : px}px`, fontSize: `${px}px`, fontFamily: el.attrs['font-family'] ?? 'inherit' }}
      onInput={(e) => history.execute(new SetTextCommand(doc, editing.textNode, (e.target as HTMLInputElement).value, editing.isNew ? 'Add text' : 'Edit text'))}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          finish();
        }
      }}
      onBlur={finish}
      onPointerDown={(e) => e.stopPropagation()}
    />
  );
}
