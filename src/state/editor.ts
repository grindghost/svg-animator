import { signal } from '@preact/signals';
import { History, type HistoryState } from '@/core/history';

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

/** The one undo/redo history of the open document. */
export const history = new History();

export const historyState = signal<HistoryState>(history.state);
history.subscribe((state) => (historyState.value = state));

export const activeTool = signal<ToolId>('select');

/** Cmd/Ctrl + \ hides every panel to give the whole window to the canvas. */
export const panelsVisible = signal(true);
export const layersOpen = signal(true);
export const inspectorOpen = signal(true);
