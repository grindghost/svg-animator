import { dirty, doc, docVersion, fileName, history, historyState, inspectorOpen, layersOpen, togglePanel } from '@/state/editor';
import { closeDocument, pickFiles } from '../actions';
import { Icon } from './Icon';
import { isDark, toggleTheme } from '@/state/theme';
import { hasAnimations, playing, togglePlay } from '../animation';
import { exportOpen, toggleExport } from '../export';
import { colorsOpen, toggleColors } from '../palette';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

export function TopBar() {
  const { canUndo, canRedo, undoLabel, redoLabel } = historyState.value;
  docVersion.value;
  const hasDoc = !doc.isEmpty;

  return (
    <header class="topbar floating">
      <div class="topbar-group">
        <a class="brand" href="/index.html" title="Back to home">
          SVG Animator
        </a>
        <span class="badge">v2 preview</span>
        {hasDoc && (
          <span class="file">
            <span class="file-name">{fileName.value ?? 'Untitled'}</span>
            {dirty.value && <span class="file-dirty" title="Changes since last export" />}
            <button class="icon-btn small" title="Close document" onClick={closeDocument}>
              ×
            </button>
          </span>
        )}
      </div>

      <div class="topbar-group">
        <button
          class="icon-btn"
          aria-pressed={layersOpen.value}
          title="Layers"
          onClick={() => togglePanel('layers')}
        >
          <Icon name="layers" />
        </button>
        <button
          class="icon-btn"
          aria-pressed={inspectorOpen.value}
          title="Inspector"
          onClick={() => togglePanel('inspector')}
        >
          <Icon name="sliders" />
        </button>
        <button
          class="icon-btn"
          aria-pressed={colorsOpen.value}
          disabled={!hasDoc}
          title="Colors: every color of the document"
          onClick={toggleColors}
        >
          <Icon name="palette" />
        </button>
        <button
          class="icon-btn"
          title={isDark() ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={isDark() ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={toggleTheme}
        >
          <Icon name={isDark() ? 'sun' : 'moon'} />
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
        <button
          class={`btn btn-play${playing.value ? ' is-playing' : ''}`}
          disabled={!hasDoc || (!playing.value && !hasAnimations())}
          aria-pressed={playing.value}
          title={hasAnimations() ? `${playing.value ? 'Stop' : 'Play'} the animation (Space)` : 'Add an animation to play it'}
          onClick={() => togglePlay()}
        >
          <Icon name={playing.value ? 'stop' : 'play'} size={16} /> {playing.value ? 'Stop' : 'Play'}
        </button>
        <span class="divider" />
        <button class="btn" title={`Open or add SVG files (${MOD}O)`} onClick={pickFiles}>
          <Icon name="upload" /> Import
        </button>
        <button class="btn btn-primary" disabled={!hasDoc} title="Export as SVG or video" aria-expanded={exportOpen.value} data-export-toggle="" onClick={() => toggleExport()}>
          <Icon name="download" /> Export
        </button>
      </div>
    </header>
  );
}
