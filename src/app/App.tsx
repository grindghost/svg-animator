import { useEffect } from 'preact/hooks';
import { dirty, doc, inspectorOpen, layersOpen, panelsVisible, togglePanel } from '@/state/editor';
import { Canvas } from './components/Canvas';
import { Inspector } from './components/Panels';
import { LayersPanel } from './components/Layers';
import { Toasts } from './components/Toasts';
import { Toolbar } from './components/Toolbar';
import { TopBar } from './components/TopBar';
import { installShortcuts } from './shortcuts';
import { installClipboard } from './edit';
import { ZoomControls } from './components/ZoomControls';
import { ContextMenu } from './components/ContextMenu';
import { ColorsPanel } from './components/ColorsPanel';
import { ExportPanel } from './components/ExportPanel';
import { colorsOpen } from './palette';

export function App() {
  useEffect(() => installShortcuts(), []);
  useEffect(() => installClipboard(), []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.value && !doc.isEmpty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const showPanels = panelsVisible.value;

  return (
    <div class="app">
      <Canvas />
      {showPanels && <TopBar />}
      {showPanels && layersOpen.value && <LayersPanel />}
      {showPanels && inspectorOpen.value && <Inspector />}
      {showPanels && colorsOpen.value && <ColorsPanel />}
      {showPanels && !layersOpen.value && <EdgeTab side="left" />}
      {showPanels && !inspectorOpen.value && <EdgeTab side="right" />}
      {showPanels && <Toolbar />}
      {showPanels && <ZoomControls />}
      <ExportPanel />
      <ContextMenu />
      <Toasts />
      {!showPanels && (
        <button class="btn floating show-ui" onClick={() => (panelsVisible.value = true)}>
          Show interface
        </button>
      )}
    </div>
  );
}

/** Tab on the window edge where a hidden side panel goes; click to bring it back. */
function EdgeTab({ side }: { side: 'left' | 'right' }) {
  const [which, title, key] = side === 'left' ? (['layers', 'Layers', '['] as const) : (['inspector', 'Inspector', ']'] as const);
  return (
    <button class={`edge-tab edge-tab-${side}`} title={`Show ${title} (${key})`} aria-label={`Show ${title} panel`} onClick={() => togglePanel(which)}>
      <EdgeChevron points={side === 'left' ? 'right' : 'left'} />
    </button>
  );
}

/** Points to where the panel comes from: inward from its edge. */
const EdgeChevron = ({ points }: { points: 'left' | 'right' }) => (
  <svg width="10" height="14" viewBox="0 0 8 10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={points === 'right' ? 'M2.5 1.5L6 5 2.5 8.5' : 'M5.5 1.5L2 5l3.5 3.5'} />
  </svg>
);
