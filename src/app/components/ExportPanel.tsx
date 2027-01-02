/** What to export, as what. Opens under the Export button. */
import { useEffect, useId, useRef } from 'preact/hooks';
import { canEncodeVideo } from '@/export/video';
import { MAX_SECONDS, videoSize } from '@/export/plan';
import { doc, docVersion, panelsVisible } from '@/state/editor';
import { selection } from '@/state/selection';
import { artboardBox } from '@/state/view';
import { contextMenuRequest } from '@/canvas/interaction';
import {
  cancelVideo, closeExport, exportFormat, exportLoop, exportOpen, exportScope, runExport, validSeconds,
  videoBackground, videoFps, videoProgress, videoSeconds, videoShort,
} from '../export';
import { hasAnimations } from '../animation';
import { SelectField } from './Fields';

const SIZES = [
  [720, 'Small (720p)'],
  [1080, 'Full HD (1080p)'],
  [1440, 'Large (1440p)'],
  [2160, '4K (2160p)'],
] as const;

export function ExportPanel() {
  const open = exportOpen.value && panelsVisible.value && !doc.isEmpty;
  return open ? <Panel /> : null;
}

function Panel() {
  docVersion.value;
  const ref = useRef<HTMLElement>(null);
  const secondsId = useId();
  const colorId = useId();
  const progress = videoProgress.value;
  const busy = progress !== null;
  const count = selection.value.length;
  const scope = exportScope.value;
  const video = exportFormat.value === 'video';
  const supported = canEncodeVideo();

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || contextMenuRequest.value) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      closeExport();
      if (!exportOpen.value) document.querySelector<HTMLElement>('[data-export-toggle]')?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const loop = video ? exportLoop() : null;
  const size = scope === 'canvas' ? videoSize(artboardBox(), videoShort.value) : null;
  const ready = !video || (supported && validSeconds(videoSeconds.value));

  return (
    <section ref={ref} class="export-panel floating" role="dialog" aria-label="Export">
      <header class="panel-header">
        <h2 class="panel-title">Export</h2>
        <button class="icon-btn small panel-close" title="Close" aria-label="Close Export panel" disabled={busy} onClick={closeExport}>
          ×
        </button>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) runExport();
        }}
      >
        <fieldset class="export-body" disabled={busy}>
          <Choice
            label="What"
            value={scope}
            options={[
              { value: 'canvas', label: 'Canvas' },
              { value: 'selection', label: count > 1 ? `Selection (${count})` : 'Selection', off: !count && 'Select something on the canvas first' },
            ]}
            onChange={(v) => (exportScope.value = v)}
          />
          <Choice
            label="Format"
            value={exportFormat.value}
            options={[
              { value: 'svg', label: 'Animated SVG' },
              { value: 'video', label: 'Video' },
            ]}
            onChange={(v) => (exportFormat.value = v)}
          />

          {!video && scope === 'selection' && <p class="fld-help">Cropped to the selection, with room for its movement. Your full drawing is not saved by this.</p>}

          {video && !supported && <p class="fld-help">This browser can't make videos. Use a recent Chrome, Edge, Safari or Firefox.</p>}
          {video && supported && (
            <>
              <div class="fld">
                <div class="fld-row">
                  <label class="fld-label" for={secondsId}>
                    Length
                  </label>
                  <span class="num">
                    <input
                      id={secondsId}
                      type="number"
                      inputMode="decimal"
                      min={0.1}
                      max={MAX_SECONDS}
                      step="any"
                      required
                      value={videoSeconds.value}
                      onInput={(e) => (videoSeconds.value = (e.target as HTMLInputElement).valueAsNumber)}
                    />
                    <span class="num-unit">s</span>
                  </span>
                </div>
                {!hasAnimations() ? (
                  <p class="fld-help">Nothing moves yet: the video will be a still picture.</p>
                ) : loop === null ? (
                  <p class="fld-help">These moves have no common loop, so the video may jump when it repeats.</p>
                ) : videoSeconds.value === loop ? (
                  <p class="fld-help">One clean loop: the video repeats without a jump.</p>
                ) : (
                  <button type="button" class="btn small btn-ghost export-loop" onClick={() => (videoSeconds.value = loop)}>
                    Use one clean loop ({loop} s)
                  </button>
                )}
              </div>
              <SelectField label="Size" value={String(videoShort.value)} onChange={(v) => (videoShort.value = Number(v))}>
                {SIZES.map(([px, label]) => (
                  <option key={px} value={px}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <SelectField label="Frames per second" value={String(videoFps.value)} onChange={(v) => (videoFps.value = Number(v))}>
                {[24, 25, 30, 60].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </SelectField>
              <div class="fld fld-inline">
                <label class="fld-label" for={colorId}>
                  Background
                </label>
                <input id={colorId} class="export-color" type="color" value={videoBackground.value} onInput={(e) => (videoBackground.value = (e.target as HTMLInputElement).value)} />
              </div>
              {size && (
                <p class="fld-help">
                  {size.width} × {size.height} pixels
                </p>
              )}
            </>
          )}
          {!busy && (
            <button type="submit" class="btn btn-primary export-go" disabled={!ready}>
              {video ? 'Make the video' : 'Download the SVG'}
            </button>
          )}
        </fieldset>
        {busy && (
          <div class="export-body">
            <progress value={progress} max={1} aria-label="Making the video" />
            <button type="button" class="btn btn-outline export-go" onClick={cancelVideo}>
              Cancel ({Math.round(progress * 100)}%)
            </button>
          </div>
        )}
      </form>
    </section>
  );
}

function Choice<T extends string>(props: { label: string; value: T; options: readonly { value: T; label: string; off?: string | false }[]; onChange: (v: T) => void }) {
  return (
    <div class="fld">
      <span class="fld-label">{props.label}</span>
      <div class="segmented" role="radiogroup" aria-label={props.label}>
        {props.options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={props.value === o.value}
            class={props.value === o.value ? 'is-on' : ''}
            disabled={!!o.off}
            title={o.off || o.label}
            onClick={() => props.onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
