import { closeDocument, pickFiles } from '@/app/actions';
import { hasAnimations, playing, togglePlay } from '@/app/animation';
import { exportOpen, toggleExport } from '@/app/export';
import { Icon, type IconName } from '@/app/components/Icon';
import { colorsOpen, toggleColors } from '@/app/palette';
import { dirty, doc, docVersion, fileName, history, historyState, inspectorOpen, layersOpen, togglePanel } from '@/state/editor';
import { isDark, toggleTheme } from '@/state/theme';
import { Lamp, Mark, Stretch } from '../Mark';

const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

export function GymTopBar() {
  const { canUndo, canRedo, undoLabel, redoLabel } = historyState.value;
  docVersion.value;
  const hasDoc = !doc.isEmpty;
  const lights = isDark() ? 'Lights on' : 'Lights off';
  const canPlay = hasDoc && (playing.value || hasAnimations());

  return (
    <header class="topbar floating">
      <div class="topbar-group">
        <a class="brand" href="/gym.html" title="Back to home">
          <Mark size={28} />
          <span>SVG Animator</span>
        </a>
        {hasDoc && (
          <span class="file">
            <span class="file-name only-wide">{fileName.value ?? 'Untitled'}</span>
            {dirty.value && <span class="file-dirty" title="Changes since last export" />}
            <button class="icon-btn small" title="Close document" aria-label="Close document" onClick={closeDocument}>×</button>
          </span>
        )}
      </div>

      <div class="topbar-group">
        {hasDoc && (
          <>
            <Tool icon="layers" label="Layers" pressed={layersOpen.value} onClick={() => togglePanel('layers')} />
            <Tool icon="sliders" label="Inspector" pressed={inspectorOpen.value} onClick={() => togglePanel('inspector')} />
            <Tool icon="palette" label="Colors: every color of the document" pressed={colorsOpen.value} onClick={toggleColors} className="only-wide" />
          </>
        )}
        <button class={`icon-btn${hasDoc ? ' only-wide' : ''}`} title={lights} aria-label={lights} onClick={toggleTheme}>
          <Lamp out={isDark()} />
        </button>
        {hasDoc && (
          <>
            <span class="divider" />
            <Tool icon="undo" label={canUndo ? `Undo ${undoLabel} (${MOD}Z)` : 'Nothing to undo'} disabled={!canUndo} onClick={() => history.undo()} />
            <Tool icon="redo" label={canRedo ? `Redo ${redoLabel} (${MOD}⇧Z)` : 'Nothing to redo'} disabled={!canRedo} onClick={() => history.redo()} />
            <span class="divider" />
            <button
              class={`btn btn-play${playing.value ? ' is-playing' : ''}`}
              disabled={!canPlay}
              aria-pressed={playing.value}
              title={canPlay ? `${playing.value ? 'Stop' : 'Play'} the animation (Space)` : 'Add an animation to play it'}
              onClick={() => togglePlay()}
            >
              <Icon name={playing.value ? 'stop' : 'play'} size={16} /> <Stretch>{playing.value ? 'Stop' : 'Play'}</Stretch>
            </button>
          </>
        )}
        <button class="btn" title={`Open or add SVG files (${MOD}O)`} onClick={pickFiles}>
          <Icon name="upload" /> <Stretch>Import</Stretch>
        </button>
        <button class="btn btn-primary" disabled={!hasDoc} title="Export as SVG or video" aria-expanded={exportOpen.value} data-export-toggle="" onClick={() => toggleExport()}>
          <Icon name="download" /> <Stretch>Export</Stretch>
        </button>
      </div>
    </header>
  );
}

function Tool({ icon, label, pressed, disabled, onClick, className = '' }: { icon: IconName; label: string; pressed?: boolean; disabled?: boolean; onClick: () => void; className?: string }) {
  return (
    <button class={`icon-btn ${className}`} title={label} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}
