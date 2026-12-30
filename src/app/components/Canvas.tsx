import { useEffect, useRef, useState } from 'preact/hooks';
import { SvgRenderer } from '@/render/renderer';
import { activeTool, doc, docVersion, notify } from '@/state/editor';
import { artboardBox, fitTo, view } from '@/state/view';
import { attachStage, viewport } from '@/canvas/stage';
import { gesture, installCanvasInteraction, rotation, spaceHeld } from '@/canvas/interaction';
import { cursor, gestureCursor } from '../cursors';
import { importFiles, newDocument, pickFiles } from '../actions';
import { TextEditor } from './TextEditor';
import { artboardEditing } from '@/canvas/artboard';
import { Overlay } from './Overlay';
import { hasAnimations, playbackSvg, playing, previewAnimation, togglePlay } from '../animation';

/** Styles of the isolated stage. The user's own CSS lives in the same shadow tree but can't reach the app. */
const STAGE_CSS = `
  :host { display: block; position: absolute; inset: 0; overflow: hidden; -webkit-user-select: none; user-select: none; }
  .artboard, .artboard * { -webkit-user-select: none; user-select: none; }
  .artboard { position: absolute; transform-origin: 0 0; background: #fff;
    box-shadow: 0 1px 3px rgb(0 0 0 / .12), 0 12px 32px rgb(0 0 0 / .1); }
  .artboard > svg { display: block; width: 100% !important; height: 100% !important; overflow: hidden; }
  .artboard.is-preview { pointer-events: none; }
  .artboard.is-hidden { visibility: hidden; }
`;

/** Full-window drawing surface with zoom and pan. */
export function Canvas() {
  const canvasRef = useRef<HTMLElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const artboardRef = useRef<HTMLDivElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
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
    // Playback layer: the exported file itself, so what plays is what downloads.
    // It comes first: both copies share ids, and `url(#id)` (clips, gradients…)
    // takes the first in the tree, which must be the one that plays.
    const preview = document.createElement('div');
    preview.className = 'artboard is-preview';
    preview.style.display = 'none';
    shadow.insertBefore(preview, artboard);
    previewRef.current = preview;

    // Opening a file fits it on screen.
    const renderer = new SvgRenderer(doc, artboard, (root) => {
      if (root) requestAnimationFrame(() => fitTo(viewport()));
    });
    attachStage(renderer, canvas);
    const uninstall = installCanvasInteraction(canvas, {
      // Tap Space to play or stop the preview; hold it to pan.
      onSpaceTap: () => {
        if (doc.isEmpty) return;
        if (!playing.value && !hasAnimations()) return notify('Add an animation to preview it');
        togglePlay();
      },
    });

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
  const tried = previewAnimation.value;
  const isPlaying = (playing.value || !!tried) && !doc.isEmpty;
  useEffect(() => {
    const artboard = artboardRef.current;
    const preview = previewRef.current;
    if (!artboard || !preview) return;
    artboard.style.display = doc.isEmpty ? 'none' : 'block';
    const ab = artboardBox();
    const box = {
      left: `${v.panX + ab.x * v.zoom}px`,
      top: `${v.panY + ab.y * v.zoom}px`,
      width: `${ab.width * v.zoom}px`,
      height: `${ab.height * v.zoom}px`,
    };
    Object.assign(artboard.style, box);
    Object.assign(preview.style, box);
  });

  // (Re)build the playback layer when playback starts or the document changes while playing.
  const version = docVersion.value;
  useEffect(() => {
    const artboard = artboardRef.current;
    const preview = previewRef.current;
    if (!artboard || !preview) return;
    if (!isPlaying) {
      preview.style.display = 'none';
      preview.replaceChildren();
      artboard.classList.remove('is-hidden');
      return;
    }
    // Measure on the editable drawing (kept laid out, just invisible).
    const frame = requestAnimationFrame(() => {
      preview.innerHTML = playbackSvg();
      preview.style.display = 'block';
      artboard.classList.add('is-hidden');
    });
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, version, tried]);

  const empty = doc.isEmpty;
  // Resize and rotation keep their cursor (turning with the rotation) wherever the pointer goes.
  const g = gesture.value;
  const held = gestureCursor.value;
  const heldCursor =
    held && (g === 'resize' || g === 'rotate') ? cursor(held.kind, held.angle + (g === 'rotate' ? rotation.value?.angle ?? 0 : 0)) : undefined;
  const panning = spaceHeld.value || activeTool.value === 'hand';

  return (
    <main
      ref={canvasRef}
      class={`canvas${dragging ? ' is-dragging' : ''}${panning ? ' is-panning' : ''}${gesture.value === 'pan' ? ' is-grabbing' : ''}${gesture.value === 'rotate' ? ' is-rotating' : ''}${heldCursor ? ' has-cursor' : ''}`}
      style={heldCursor ? { cursor: heldCursor } : undefined}
      data-tool={activeTool.value}
      onPointerDownCapture={(e) => {
        // While playing, a click on the canvas just goes back to editing.
        if (playing.value && e.button === 0 && !spaceHeld.value) {
          e.stopPropagation();
          playing.value = false;
        }
      }}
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
      {!empty && !isPlaying && <Overlay width={size.w} height={size.h} />}
      {!empty && !isPlaying && <TextEditor />}
      {!empty && !isPlaying && artboardEditing.value && (
        <div class="mode-hint floating" role="status">
          <span>
            <strong>Resize the artboard</strong> by dragging its handles · Shift keeps the ratio · Alt from the center
          </span>
          <button class="btn btn-primary small" onClick={() => (artboardEditing.value = false)}>
            Done
          </button>
        </div>
      )}
      {empty && (
        <div class="empty-state">
          <button class="dropzone" onClick={pickFiles}>
            <span class="dropzone-title">Drop SVG files or images here, or click to open</span>
            <span class="muted">Also opens projects made with the previous version (.svganim).</span>
            <span class="muted">Everything stays in your browser. Nothing is uploaded.</span>
          </button>
          <button class="btn new-doc" onClick={() => newDocument()}>
            or start from a blank canvas
          </button>
        </div>
      )}
      {dragging && !empty && <div class="drop-hint">Drop to add to the document</div>}
    </main>
  );
}
