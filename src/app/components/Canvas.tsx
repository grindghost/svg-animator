import { useEffect, useRef, useState } from 'preact/hooks';
import { SvgRenderer } from '@/render/renderer';
import { activeTool, doc, docVersion } from '@/state/editor';
import { artboardBox, fitTo, view } from '@/state/view';
import { attachStage, viewport } from '@/canvas/stage';
import { gesture, installCanvasInteraction, spaceHeld } from '@/canvas/interaction';
import { importFiles, pickFiles } from '../actions';
import { Overlay } from './Overlay';

/** Styles of the isolated stage. The user's own CSS lives in the same shadow tree but can't reach the app. */
const STAGE_CSS = `
  :host { display: block; position: absolute; inset: 0; overflow: hidden; }
  .artboard { position: absolute; transform-origin: 0 0; background: #fff;
    box-shadow: 0 1px 3px rgb(0 0 0 / .12), 0 12px 32px rgb(0 0 0 / .1); }
  .artboard > svg { display: block; width: 100% !important; height: 100% !important; overflow: hidden; }
`;

/** Full-window drawing surface with zoom and pan. */
export function Canvas() {
  const canvasRef = useRef<HTMLElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const artboardRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [dragging, setDragging] = useState(false);

  // Mount the shadow root, the renderer and the pointer handling once.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const host = hostRef.current!;
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${STAGE_CSS}</style>`;
    const artboard = document.createElement('div');
    artboard.className = 'artboard';
    shadow.appendChild(artboard);
    artboardRef.current = artboard;

    // Opening a file fits it on screen.
    const renderer = new SvgRenderer(doc, artboard, (root) => {
      if (root) requestAnimationFrame(() => fitTo(viewport()));
    });
    attachStage(renderer, canvas);
    const uninstall = installCanvasInteraction(canvas);

    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      uninstall();
      attachStage(null, null);
      renderer.dispose();
    };
  }, []);

  // Place the artboard from the camera. Its aspect equals the viewBox's, so the SVG scale is exactly `zoom`.
  docVersion.value;
  const v = view.value;
  useEffect(() => {
    const artboard = artboardRef.current;
    if (!artboard) return;
    artboard.style.display = doc.isEmpty ? 'none' : 'block';
    const ab = artboardBox();
    Object.assign(artboard.style, {
      left: `${v.panX + ab.x * v.zoom}px`,
      top: `${v.panY + ab.y * v.zoom}px`,
      width: `${ab.width * v.zoom}px`,
      height: `${ab.height * v.zoom}px`,
    });
  });

  const empty = doc.isEmpty;
  const panning = spaceHeld.value || activeTool.value === 'hand';

  return (
    <main
      ref={canvasRef}
      class={`canvas${dragging ? ' is-dragging' : ''}${panning ? ' is-panning' : ''}${gesture.value === 'pan' ? ' is-grabbing' : ''}`}
      data-tool={activeTool.value}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer?.files.length) void importFiles(e.dataTransfer.files);
      }}
    >
      <div ref={hostRef} class="stage" />
      {!empty && <Overlay width={size.w} height={size.h} />}
      {empty && (
        <div class="empty-state">
          <button class="dropzone" onClick={pickFiles}>
            <span class="dropzone-title">Drop SVG files here, or click to open</span>
            <span class="muted">Also opens projects made with the previous version (.svganim).</span>
            <span class="muted">Everything stays in your browser. Nothing is uploaded.</span>
          </button>
        </div>
      )}
      {dragging && !empty && <div class="drop-hint">Drop to add to the document</div>}
    </main>
  );
}
