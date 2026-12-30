import { activeTool } from '@/state/editor';

/** Full-window drawing surface. Rendering, zoom and pan arrive in phases 1–2. */
export function Canvas() {
  return (
    <main class="canvas" data-tool={activeTool.value}>
      <div class="empty-state">
        <div class="dropzone">
          <p class="dropzone-title">Drop SVG files here</p>
          <p class="muted">Everything stays in your browser. Nothing is uploaded.</p>
        </div>
      </div>
    </main>
  );
}
