import { activeTool, history, panelsVisible, togglePanel, TOOLS } from '@/state/editor';
import { escape, selection } from '@/state/selection';
import { makeClippingMask, releaseClippingMask } from './clip';
import { exportSvg, pickFiles, pickImages } from './actions';
import { deleteSelection, duplicateSelection, nudge, selectAll } from './edit';
import { alignSelection, groupSelection, orderSelection, toggleHiddenSelection, ungroupSelection, zoomToSelection } from './arrange';
import type { AlignMode } from '@/canvas/align';
import { playing, togglePlay } from './animation';
import { zoomActual, zoomFit, zoomIn, zoomOut } from './components/ZoomControls';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Alt + letter aligns (by physical key: Alt changes the typed character on a Mac). */
const ALIGN_CODES: Record<string, AlignMode> = { KeyA: 'left', KeyD: 'right', KeyH: 'hcenter', KeyW: 'top', KeyS: 'bottom', KeyV: 'vcenter' };

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Global keyboard shortcuts. Returns a disposer. Copy/cut/paste go through clipboard events (edit.ts). */
export function installShortcuts(): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTyping(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };

    if (mod) {
      const hasSel = selection.value.length > 0;
      if (e.code === 'BracketRight' && hasSel) return run(() => orderSelection(e.shiftKey ? 'front' : 'forward'));
      if (e.code === 'BracketLeft' && hasSel) return run(() => orderSelection(e.shiftKey ? 'back' : 'backward'));
      if (e.code === 'KeyG' && hasSel) return run(() => (e.shiftKey ? ungroupSelection() : groupSelection()));
      if (e.code === 'KeyH' && e.shiftKey && hasSel) return run(toggleHiddenSelection);
      if (e.code === 'Digit7' && hasSel) return run(() => (e.altKey ? releaseClippingMask() : makeClippingMask()));
      if (key === 'z') return run(() => (e.shiftKey ? history.redo() : history.undo()));
      if (key === 'y') return run(() => history.redo());
      if (key === 'o') return run(pickFiles);
      if (key === 's' || key === 'e') return run(exportSvg);
      if (key === 'a') return run(selectAll);
      if (key === 'd') return run(duplicateSelection);
      if (key === '=' || key === '+') return run(zoomIn);
      if (key === '-') return run(zoomOut);
      if (key === '0') return run(zoomActual);
      if (key === '\\') return run(() => (panelsVisible.value = !panelsVisible.value));
      return;
    }
    if (e.altKey) {
      const mode = ALIGN_CODES[e.code];
      if (mode && selection.value.length) run(() => alignSelection(mode));
      return;
    }

    if (e.shiftKey && e.code === 'Space') return run(() => togglePlay());
    if (key === 'escape' && playing.value) return run(() => togglePlay(false));
    if (e.shiftKey && e.code === 'Digit1') return run(zoomFit);
    if (e.shiftKey && e.code === 'Digit0') return run(zoomActual);
    if (e.shiftKey && e.code === 'Digit2') return run(zoomToSelection);

    const arrow = ARROWS[e.key];
    if (arrow && selection.value.length) {
      const step = e.shiftKey ? 10 : 1;
      return run(() => nudge(arrow[0] * step, arrow[1] * step));
    }
    if (key === 'delete' || key === 'backspace') return run(deleteSelection);
    if (key === 'escape') return run(escape);
    if (e.shiftKey) return;

    // Figma-like panel toggles.
    if (e.code === 'BracketLeft') return run(() => togglePanel('layers'));
    if (e.code === 'BracketRight') return run(() => togglePanel('inspector'));

    const tool = TOOLS.find((t) => t.key === key);
    if (tool?.id === 'image') return run(pickImages);
    if (tool) activeTool.value = tool.id;
  };

  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
