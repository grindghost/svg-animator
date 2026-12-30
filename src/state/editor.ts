import { signal } from '@preact/signals';
import { History, type HistoryState } from '@/core/history';
import { SvgDocument } from '@/core/model';

export type ToolId = 'select' | 'hand' | 'pen' | 'rect' | 'ellipse' | 'line' | 'text' | 'image';

export interface ToolDef {
  id: ToolId;
  label: string;
  /** Single-key shortcut, lowercase. */
  key: string;
}

export const TOOLS: readonly ToolDef[] = [
  { id: 'select', label: 'Select', key: 'v' },
  { id: 'hand', label: 'Hand', key: 'h' },
  { id: 'pen', label: 'Pen', key: 'p' },
  { id: 'rect', label: 'Rectangle', key: 'r' },
  { id: 'ellipse', label: 'Ellipse', key: 'o' },
  { id: 'line', label: 'Line', key: 'l' },
  { id: 'text', label: 'Text', key: 't' },
  { id: 'image', label: 'Image', key: 'i' },
];

/** The open document. There is always one; it is empty until a file is opened. */
export const doc = new SvgDocument();

/** Bumped on every document change, so components that read the model re-render. */
export const docVersion = signal(0);
doc.subscribe(() => docVersion.value++);

/** The one undo/redo history of the open document. */
export const history = new History();

export const historyState = signal<HistoryState>(history.state);
history.subscribe((state) => {
  historyState.value = state;
  dirty.value = true;
});

/** File name the document came from, used for the export name. */
export const fileName = signal<string | null>(null);

/** Changes since the last export. */
export const dirty = signal(false);

export const activeTool = signal<ToolId>('select');

/** Cmd/Ctrl + \ hides every panel to give the whole window to the canvas. */
export const panelsVisible = signal(true);

/** Below this width both side panels don't fit next to the artboard. */
const narrowQuery = typeof matchMedia === 'function' ? matchMedia('(max-width: 1100px)') : null;
export const isNarrow = () => narrowQuery?.matches ?? false;

export const layersOpen = signal(true);
export const inspectorOpen = signal(!isNarrow());

/** Open or close a side panel; on narrow windows only one stays open. */
export function togglePanel(which: 'layers' | 'inspector'): void {
  const [self, other] = which === 'layers' ? [layersOpen, inspectorOpen] : [inspectorOpen, layersOpen];
  self.value = !self.value;
  if (self.value && isNarrow()) other.value = false;
}

// ---------- Notifications ----------

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export const toasts = signal<Toast[]>([]);
let toastSeq = 0;

export function notify(message: string, kind: Toast['kind'] = 'info', ms = 4000): void {
  const toast = { id: ++toastSeq, kind, message };
  toasts.value = [...toasts.value, toast].slice(-4);
  setTimeout(() => dismissToast(toast.id), ms);
}

export function dismissToast(id: number): void {
  toasts.value = toasts.value.filter((t) => t.id !== id);
}
