import { history, historyState, inspectorOpen, layersOpen } from '@/state/editor';
import { Icon } from './Icon';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

export function TopBar() {
  const { canUndo, canRedo, undoLabel, redoLabel } = historyState.value;

  return (
    <header class="topbar floating">
      <div class="topbar-group">
        <a class="brand" href="/index.html" title="Back to home">
          SVG Animator
        </a>
        <span class="badge">v2 preview</span>
      </div>

      <div class="topbar-group">
        <button
          class="icon-btn"
          aria-pressed={layersOpen.value}
          title="Layers"
          onClick={() => (layersOpen.value = !layersOpen.value)}
        >
          <Icon name="layers" />
        </button>
        <button
          class="icon-btn"
          aria-pressed={inspectorOpen.value}
          title="Inspector"
          onClick={() => (inspectorOpen.value = !inspectorOpen.value)}
        >
          <Icon name="sliders" />
        </button>
        <span class="divider" />
        <button
          class="icon-btn"
          disabled={!canUndo}
          title={canUndo ? `Undo ${undoLabel} (${MOD}Z)` : 'Nothing to undo'}
          onClick={() => history.undo()}
        >
          <Icon name="undo" />
        </button>
        <button
          class="icon-btn"
          disabled={!canRedo}
          title={canRedo ? `Redo ${redoLabel} (${MOD}⇧Z)` : 'Nothing to redo'}
          onClick={() => history.redo()}
        >
          <Icon name="redo" />
        </button>
        <span class="divider" />
        <button class="btn" disabled title="Import arrives in phase 1">
          <Icon name="upload" /> Import
        </button>
        <button class="btn btn-primary" disabled title="Export arrives in phase 1">
          <Icon name="download" /> Export
        </button>
      </div>
    </header>
  );
}
