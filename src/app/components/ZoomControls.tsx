import { doc, docVersion } from '@/state/editor';
import { fitTo, view, zoomTo } from '@/state/view';
import { viewport } from '@/canvas/stage';

export const zoomIn = () => zoomTo(view.value.zoom * 1.25, viewport());
export const zoomOut = () => zoomTo(view.value.zoom / 1.25, viewport());
export const zoomFit = () => fitTo(viewport());
export const zoomActual = () => zoomTo(1, viewport());

export function ZoomControls() {
  docVersion.value;
  if (doc.isEmpty) return null;
  return (
    <div class="zoom floating" role="group" aria-label="Zoom">
      <button class="icon-btn" title="Zoom out (⌘−)" onClick={zoomOut}>
        −
      </button>
      <button class="zoom-value" title="Zoom to 100% (⇧0)" onClick={zoomActual}>
        {Math.round(view.value.zoom * 100)}%
      </button>
      <button class="icon-btn" title="Zoom in (⌘+)" onClick={zoomIn}>
        +
      </button>
      <button class="btn zoom-fit" title="Fit to screen (⇧1)" onClick={zoomFit}>
        Fit
      </button>
    </div>
  );
}
