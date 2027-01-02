/**
 * The v2 editor in the gym's colors. Every panel, tool and shortcut is the
 * original component; only the shell around them (top bar, empty floor) is
 * new, so features added to the editor show up here by themselves.
 */
import { useEffect, useLayoutEffect } from 'preact/hooks';
import { importFiles } from '@/app/actions';
import { Canvas } from '@/app/components/Canvas';
import { ColorsPanel } from '@/app/components/ColorsPanel';
import { ContextMenu } from '@/app/components/ContextMenu';
import { ExportPanel } from '@/app/components/ExportPanel';
import { LayersPanel } from '@/app/components/Layers';
import { Inspector } from '@/app/components/Panels';
import { Toasts } from '@/app/components/Toasts';
import { Toolbar } from '@/app/components/Toolbar';
import { ZoomControls } from '@/app/components/ZoomControls';
import { installClipboard } from '@/app/edit';
import { colorsOpen } from '@/app/palette';
import { installShortcuts } from '@/app/shortcuts';
import { activeTool, dirty, doc, docVersion, inspectorOpen, layersOpen, panelsVisible, togglePanel } from '@/state/editor';
import { viewport } from '@/canvas/stage';
import { fitTo } from '@/state/view';
import { ATHLETES, athleteFile } from '../art/roster';
import { SCENES } from '../art/scenes';
import { GymTopBar } from './GymTopBar';

/** Same width as the phone rules of editor.css. */
const phone = matchMedia('(max-width: 760px)');
if (phone.matches) layersOpen.value = false;

export function GymApp() {
  useEffect(() => installShortcuts(), []);
  useEffect(() => installClipboard(), []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.value && !doc.isEmpty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  docVersion.value;
  const show = panelsVisible.value;
  const empty = doc.isEmpty;

  // The tools leave with the last drawing: do not keep one in hand without its bar.
  useEffect(() => {
    if (empty) activeTool.value = 'select';
  }, [empty]);

  // On a phone the open panel takes the bottom of the screen: refit the drawing above it.
  const sheet = show && !empty && (layersOpen.value || inspectorOpen.value || colorsOpen.value);
  useLayoutEffect(() => {
    if (phone.matches && !doc.isEmpty) fitTo(viewport());
  }, [sheet]);

  return (
    <div class={`app${empty ? ' is-empty' : ''}`}>
      <Canvas />
      {empty && <Bench />}
      {show && <GymTopBar />}
      {/* Nothing to list, adjust or edit on an empty floor: panels and tools come in with the drawing. */}
      {show && !empty && layersOpen.value && <LayersPanel />}
      {show && !empty && inspectorOpen.value && <Inspector />}
      {show && !empty && colorsOpen.value && <ColorsPanel />}
      {show && !empty && !layersOpen.value && <EdgeTab side="left" />}
      {show && !empty && !inspectorOpen.value && <EdgeTab side="right" />}
      {show && !empty && <Toolbar />}
      {show && <ZoomControls />}
      <ExportPanel />
      <ContextMenu />
      <Toasts />
      {!show && (
        <button class="btn floating show-ui" onClick={() => (panelsVisible.value = true)}>
          Show interface
        </button>
      )}
    </div>
  );
}

const SUBS = ['beating', 'bounce-alt', 'offset-path', 'blink'] as const;

/** Drawings waiting on the bench, for someone who came without one. */
function Bench() {
  const open = (name: string, text: string) => void importFiles([new File([text], name, { type: 'image/svg+xml' })]);
  return (
    <div class="bench">
      <p>No drawing yet? Borrow one.</p>
      <div class="bench-row">
        {SCENES.map((s) => (
          <button key={s.id} class="sub" onClick={() => open(`${s.id}.svg`, s.svg)}>
            <img src={`data:image/svg+xml,${encodeURIComponent(s.svg)}`} alt="" />
            {s.label}
          </button>
        ))}
        {SUBS.map((type) => {
          const a = ATHLETES[type]!;
          const file = athleteFile(a);
          return (
            <button key={type} class="sub" onClick={() => open(file.name, file.text)}>
              <img src={`data:image/svg+xml,${encodeURIComponent(file.text)}`} alt="" />
              {a.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function EdgeTab({ side }: { side: 'left' | 'right' }) {
  const [which, title, key] = side === 'left' ? (['layers', 'Layers', '['] as const) : (['inspector', 'Inspector', ']'] as const);
  return (
    <button class={`edge-tab edge-tab-${side}`} title={`Show ${title} (${key})`} aria-label={`Show ${title} panel`} onClick={() => togglePanel(which)}>
      <svg width="10" height="14" viewBox="0 0 8 10" fill="none" stroke="currentColor" stroke-width="1.800" aria-hidden="true">
        <path d={side === 'left' ? 'M2.500 1.500L6 5 2.500 8.500' : 'M5.500 1.500L2 5l3.500 3.500'} />
      </svg>
    </button>
  );
}
