import { useEffect } from 'preact/hooks';
import { inspectorOpen, layersOpen, panelsVisible } from '@/state/editor';
import { Canvas } from './components/Canvas';
import { Inspector, LayersPanel } from './components/Panels';
import { Toolbar } from './components/Toolbar';
import { TopBar } from './components/TopBar';
import { installShortcuts } from './shortcuts';

export function App() {
  useEffect(() => installShortcuts(), []);
  const showPanels = panelsVisible.value;

  return (
    <div class="app">
      <Canvas />
      {showPanels && <TopBar />}
      {showPanels && layersOpen.value && <LayersPanel />}
      {showPanels && inspectorOpen.value && <Inspector />}
      {showPanels && <Toolbar />}
      {!showPanels && (
        <button class="btn floating show-ui" onClick={() => (panelsVisible.value = true)}>
          Show interface
        </button>
      )}
    </div>
  );
}
