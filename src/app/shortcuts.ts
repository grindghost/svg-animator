import { activeTool, history, panelsVisible, TOOLS } from '@/state/editor';
import { exportSvg, pickFiles } from './actions';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Global keyboard shortcuts. Returns a disposer. */
export function installShortcuts(): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTyping(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();

    if (mod && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) history.redo();
      else history.undo();
      return;
    }
    if (mod && key === 'y') {
      e.preventDefault();
      history.redo();
      return;
    }
    if (mod && key === 'o') {
      e.preventDefault();
      pickFiles();
      return;
    }
    if (mod && (key === 's' || key === 'e')) {
      e.preventDefault();
      exportSvg();
      return;
    }
    if (mod && key === '\\') {
      e.preventDefault();
      panelsVisible.value = !panelsVisible.value;
      return;
    }
    if (mod || e.altKey) return;

    const tool = TOOLS.find((t) => t.key === key);
    if (tool) activeTool.value = tool.id;
  };

  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
