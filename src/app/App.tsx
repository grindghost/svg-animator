import { useEffect } from 'preact/hooks';
import { dirty, doc, inspectorOpen, layersOpen, panelsVisible } from '@/state/editor';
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
      {showPanels && <Toolbar />}
      {showPanels && <ZoomControls />}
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
