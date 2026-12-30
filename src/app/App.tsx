import { useEffect } from 'preact/hooks';
import { dirty, doc, inspectorOpen, layersOpen, panelsVisible } from '@/state/editor';
import { Canvas } from './components/Canvas';
import { Inspector, LayersPanel } from './components/Panels';
import { Toasts } from './components/Toasts';
import { Toolbar } from './components/Toolbar';
import { TopBar } from './components/TopBar';
import { installShortcuts } from './shortcuts';

export function App() {
  useEffect(() => installShortcuts(), []);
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
      <Toasts />
      {!showPanels && (
        <button class="btn floating show-ui" onClick={() => (panelsVisible.value = true)}>
          Show interface
        </button>
      )}
    </div>
  );
}
