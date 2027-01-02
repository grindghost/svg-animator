/** The export panel's state, and what its button does. */
import { effect, signal } from '@preact/signals';
import type { SvgDocument } from '@/core/model';
import { loopSeconds, MAX_SECONDS } from '@/export/plan';
import { onlyElements } from '@/export/selection';
import { renderVideo } from '@/export/video';
import { doc, notify } from '@/state/editor';
import { selection } from '@/state/selection';
import { finishEditing } from '@/text/session';
import { download, exportName, exportSvg } from './actions';
import { animatedSelectionSvg, animatedSvg } from './animation';

export type ExportScope = 'canvas' | 'selection';
export type ExportFormat = 'svg' | 'video';

export const exportOpen = signal(false);
export const exportScope = signal<ExportScope>('canvas');
export const exportFormat = signal<ExportFormat>('svg');

/** Video settings, kept while the editor is open. */
export const videoSeconds = signal(5);
export const videoFps = signal(30);
/** Pixels on the short side. */
export const videoShort = signal(1080);
export const videoBackground = signal('#ffffff');

/** Progress of the video being made, 0 to 1; null when none is. */
export const videoProgress = signal<number | null>(null);
let abort: AbortController | null = null;

export function openExport(scope: ExportScope = 'canvas'): void {
  if (doc.isEmpty) return;
  if (videoProgress.value === null) {
    finishEditing();
    exportScope.value = scope;
    const loop = exportLoop();
    if (loop) videoSeconds.value = loop;
  }
  exportOpen.value = true;
}

export function closeExport(): void {
  // A video in progress keeps its panel: it holds the progress and the Cancel button.
  if (videoProgress.value === null) exportOpen.value = false;
}

export const toggleExport = () => (exportOpen.value ? closeExport() : openExport());

// The panel follows the document and the selection.
effect(() => {
  if (!selection.value.length && exportScope.value === 'selection' && videoProgress.value === null) exportScope.value = 'canvas';
});
doc.subscribe((change) => {
  if (change.type !== 'reset') return;
  cancelVideo();
  exportOpen.value = false;
});

/** Length of one clean loop of what would be exported, if there is one. */
export function exportLoop(): number | null {
  const what: SvgDocument | null = exportScope.value === 'selection' ? onlyElements(doc, selection.value) : doc;
  return what && loopSeconds(what);
}

export const validSeconds = (v: number) => Number.isFinite(v) && v >= 0.1 && v <= MAX_SECONDS;

/** The file to export or film, or null (with a message) when there is nothing to show. */
function exportedSvg(): string | null {
  if (exportScope.value === 'canvas') return animatedSvg({ metadata: false, fonts: true });
  const svg = animatedSelectionSvg(selection.value);
  if (!svg) notify('Nothing to export: the selection is hidden or empty.', 'warning');
  return svg;
}

export function runExport(): void {
  if (doc.isEmpty || videoProgress.value !== null) return;
  finishEditing();
  if (exportFormat.value === 'video') return void exportVideo();
  if (exportScope.value === 'canvas') exportSvg();
  else {
    const svg = exportedSvg();
    if (!svg) return;
    const name = `${exportName()}-selection.svg`;
    download(new Blob([svg], { type: 'image/svg+xml' }), name);
    notify(`Saved ${name}.`, 'success');
  }
  exportOpen.value = false;
}

async function exportVideo(): Promise<void> {
  if (!validSeconds(videoSeconds.value)) return;
  const svg = exportedSvg();
  if (!svg) return;
  const name = exportName() + (exportScope.value === 'selection' ? '-selection' : '');
  const job = new AbortController();
  abort = job;
  videoProgress.value = 0;
  try {
    const { blob, extension } = await renderVideo(svg, {
      short: videoShort.value,
      seconds: videoSeconds.value,
      fps: videoFps.value,
      background: videoBackground.value,
      signal: job.signal,
      onProgress: (p) => (videoProgress.value = p),
    });
    download(blob, `${name}.${extension}`);
    notify(
      extension === 'mp4' ? `Saved ${name}.mp4.` : `Saved ${name}.webm. This browser can't write MP4 at this size; Chrome, Edge or Safari usually can.`,
      extension === 'mp4' ? 'success' : 'warning',
      extension === 'mp4' ? 4000 : 8000,
    );
    exportOpen.value = false;
  } catch (error) {
    if (!job.signal.aborted) notify(`The video could not be made: ${error instanceof Error ? error.message : 'unknown error'}`, 'error', 8000);
  } finally {
    abort = null;
    videoProgress.value = null;
  }
}

export function cancelVideo(): void {
  abort?.abort();
}

