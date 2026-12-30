import { useEffect, useRef, useState } from 'preact/hooks';
import { SvgRenderer } from '@/render/renderer';
import { activeTool, doc, docVersion, inspectorOpen, layersOpen, panelsVisible } from '@/state/editor';
import { importFiles, pickFiles } from '../actions';

/** Styles of the isolated stage. The user's own CSS lives in the same shadow tree but can't reach the app. */
const STAGE_CSS = `
  :host { display: block; position: absolute; inset: 0; }
  .artboard { position: absolute; box-shadow: 0 1px 3px rgb(0 0 0 / .12), 0 12px 32px rgb(0 0 0 / .1); background: #fff; }
  .artboard > svg { display: block; width: 100% !important; height: 100% !important; overflow: hidden; }
`;

/** Space kept free around the artboard, matching the floating panels. */
function stageInsets() {
  const gap = 24;
  const visible = panelsVisible.value;
  const panelW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--panel-w')) || 260;
  const side = panelW + 36;
  return {
    top: visible ? 84 : gap,
    bottom: visible ? 88 : gap,
    left: visible && layersOpen.value ? side : gap,
    right: visible && inspectorOpen.value ? side : gap,
  };
}

function viewBoxSize(svg: SVGSVGElement | null): { w: number; h: number } {
  const vb = svg?.getAttribute('viewBox')?.split(/[\s,]+/).map(Number);
  if (vb && vb[2]! > 0 && vb[3]! > 0) return { w: vb[2]!, h: vb[3]! };
  return { w: 800, h: 600 };
}

/** Full-window drawing surface. Zoom and pan arrive in phase 2; for now the artboard fits. */
export function Canvas() {
  const hostRef = useRef<HTMLDivElement>(null);
  const artboardRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [dragging, setDragging] = useState(false);

  // Mount the shadow root and the renderer once.
  useEffect(() => {
    const host = hostRef.current!;
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${STAGE_CSS}</style>`;
    const artboard = document.createElement('div');
    artboard.className = 'artboard';
    shadow.appendChild(artboard);
    artboardRef.current = artboard;

    const renderer = new SvgRenderer(doc, artboard);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
      renderer.dispose();
    };
  }, []);

  // Fit the artboard in the free area (re-run on resize, panel toggles, document changes).
  const version = docVersion.value;
  const insets = stageInsets();
  useEffect(() => {
    const artboard = artboardRef.current;
    if (!artboard) return;
    const svg = artboard.querySelector('svg');
    artboard.style.display = svg ? 'block' : 'none';
    if (!svg) return;
    const { w, h } = viewBoxSize(svg);
    const availW = Math.max(40, size.w - insets.left - insets.right);
    const availH = Math.max(40, size.h - insets.top - insets.bottom);
    const scale = Math.min(availW / w, availH / h);
    const width = w * scale;
    const height = h * scale;
    Object.assign(artboard.style, {
      width: `${width}px`,
      height: `${height}px`,
      left: `${insets.left + (availW - width) / 2}px`,
      top: `${insets.top + (availH - height) / 2}px`,
    });
  }, [size, version, insets.left, insets.right, insets.top, insets.bottom]);

  const empty = doc.isEmpty;

  return (
    <main
      class={`canvas${dragging ? ' is-dragging' : ''}`}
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
