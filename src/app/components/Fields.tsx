/**
 * Inspector form controls. One look everywhere: the label on top, the
 * control full width below; numbers sit at the right of the label row.
 * Slider drags are one undo step (beginLiveEdit … endLiveEdit).
 */
import type { ComponentChildren } from 'preact';
import { signal } from '@preact/signals';
import { useId, useRef } from 'preact/hooks';
import { beginLiveEdit, endLiveEdit } from '../animation';

const CLOSED_KEY = 'svg-animator-v2-closed-sections';

function loadClosed(): Set<string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Inspector sections the user folded; remembered across visits. */
const closedSections = signal<Set<string>>(loadClosed());

function toggleSection(id: string): void {
  const next = new Set(closedSections.value);
  if (!next.delete(id)) next.add(id);
  closedSections.value = next;
  try {
    localStorage.setItem(CLOSED_KEY, JSON.stringify([...next]));
  } catch {
    // Private mode: folding lasts for this visit.
  }
}

/** A foldable Inspector section. Its open state is kept per `id` (default: the title). */
export function Section(props: { title: string; id?: string; hint?: ComponentChildren; actions?: ComponentChildren; children: ComponentChildren; class?: string }) {
  const key = props.id ?? props.title;
  const open = !closedSections.value.has(key);
  const bodyId = useId();
  return (
    <section class={`insp-section${open ? '' : ' is-closed'}${props.class ? ` ${props.class}` : ''}`}>
      <header class="insp-section-head">
        <button class="insp-section-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => toggleSection(key)}>
          <svg class="insp-chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M3.5 2L6.5 5l-3 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <h3 class="insp-section-title">{props.title}</h3>
          {props.hint && <span class="insp-section-hint">{props.hint}</span>}
        </button>
        {open && props.actions && <span class="insp-section-actions">{props.actions}</span>}
      </header>
      {open && (
        <div class="insp-section-body" id={bodyId}>
          {props.children}
        </div>
      )}
    </section>
  );
}

const decimalsOf = (step: number) => Math.max(0, Math.min(4, -Math.floor(Math.log10(step))));
const tidy = (v: number, step: number) => Number(v.toFixed(decimalsOf(step)));

/**
 * Drag left/right on an element to change a number: one `step` per pixel,
 * ×10 with Shift, ×0.1 with Alt. The whole drag is one undo step.
 */
export function scrub(opts: {
  value: number;
  step: number;
  min?: number;
  max?: number;
  label: string;
  onChange: (v: number) => void;
  /** Leave this press to the browser (typing in a focused field). */
  skip?: (e: PointerEvent) => boolean;
  /** A press released without dragging. */
  onClick?: () => void;
}) {
  return {
    onPointerDown(e: PointerEvent) {
      if (e.button !== 0 || opts.skip?.(e)) return;
      e.preventDefault();
      const el = e.currentTarget as HTMLElement;
      el.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const start = opts.value;
      let moved = false;
      const move = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        if (!moved) {
          if (Math.abs(dx) < 2) return;
          moved = true;
          beginLiveEdit(opts.label);
          document.documentElement.classList.add('is-scrubbing');
        }
        const k = ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1;
        const step = opts.step * k;
        const v = Math.min(opts.max ?? Infinity, Math.max(opts.min ?? -Infinity, start + Math.round(dx) * step));
        opts.onChange(Number(v.toFixed(decimalsOf(step))));
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        document.documentElement.classList.remove('is-scrubbing');
        if (moved) endLiveEdit();
        else opts.onClick?.();
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    },
  };
}

/** Number box with an optional unit inside the same frame. */
export function NumberInput(props: {
  id?: string;
  value: number;
  min?: number;
  max?: number;
  step: number;
  unit?: string;
  label?: string;
  /** A short label inside the box (X, W, °…) that can be dragged to scrub. */
  prefix?: ComponentChildren;
  /** Placeholder shown instead of the value (several values differ). */
  mixed?: boolean;
  onCommit: (v: number) => void;
}) {
  const { min = -Infinity, max = Infinity, step } = props;
  const input = useRef<HTMLInputElement>(null);
  // The whole box scrubs; a click without dragging focuses it for typing.
  const drag = scrub({
    value: props.value,
    step,
    min,
    max,
    label: `Change ${(props.label ?? 'value').toLowerCase()}`,
    onChange: props.onCommit,
    skip: (e) => e.target === input.current && document.activeElement === input.current,
    onClick: () => {
      input.current?.focus();
      input.current?.select();
    },
  });
  return (
    <span class={`num scrub-box${props.prefix ? ' has-prefix' : ''}`} title="Drag to change · Shift ×10 · Alt ×0.1" {...drag}>
      {props.prefix && <span class="num-prefix scrubbable">{props.prefix}</span>}
      <input
        ref={input}
        id={props.id}
        type="number"
        inputMode="decimal"
        aria-label={props.label}
        min={Number.isFinite(min) ? min : undefined}
        max={Number.isFinite(max) ? max : undefined}
        step={step}
        value={props.mixed ? '' : tidy(props.value, step)}
        placeholder={props.mixed ? 'Mixed' : undefined}
        onChange={(e) => {
          const v = Number((e.target as HTMLInputElement).value);
          if (Number.isFinite(v)) props.onCommit(Math.min(max, Math.max(min, v)));
          else (e.target as HTMLInputElement).value = String(tidy(props.value, step));
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {props.unit && <span class="num-unit">{props.unit}</span>}
    </span>
  );
}

/** Label and value on one line, a full-width slider below. */
export function SliderField(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  /** Upper bound for typed values, when larger than the slider's. */
  inputMax?: number;
  onChange: (v: number) => void;
}) {
  const id = useId();
  const { label, value, min, max, step } = props;
  const undoLabel = `Change ${label.toLowerCase()}`;
  const clamped = Math.min(max, Math.max(min, value));
  const fill = max > min ? ((clamped - min) / (max - min)) * 100 : 0;
  return (
    <div class="fld">
      <div class="fld-row">
        <label
          class="fld-label scrubbable"
          for={id}
          title="Drag to change · Shift ×10 · Alt ×0.1"
          {...scrub({ value, step, min, max: props.inputMax ?? max, label: undoLabel, onChange: props.onChange })}
        >
          {label}
        </label>
        <NumberInput
          value={value}
          min={min}
          max={props.inputMax ?? max}
          step={step}
          unit={props.unit}
          label={label}
          onCommit={props.onChange}
        />
      </div>
      <input
        id={id}
        class="range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        style={{ '--fill': `${fill}%` }}
        onPointerDown={() => beginLiveEdit(undoLabel)}
        onInput={(e) => {
          beginLiveEdit(undoLabel);
          props.onChange(Number((e.target as HTMLInputElement).value));
        }}
        onChange={endLiveEdit}
        onBlur={endLiveEdit}
        onPointerUp={endLiveEdit}
      />
    </div>
  );
}

/** Label on top, a row of exclusive choices below. */
export function SegmentedField<T extends string>(props: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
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
            title={o.label}
            onClick={() => props.onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Label and an on/off switch on one line. */
export function ToggleField(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="fld fld-inline fld-toggle">
      <span class="fld-label">{props.label}</span>
      <input type="checkbox" role="switch" class="switch" checked={props.checked} onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)} />
    </label>
  );
}

/** Label and a dropdown on one line. */
export function SelectField(props: { label: string; value: string; children: ComponentChildren; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div class="fld fld-inline">
      <label class="fld-label" for={id}>
        {props.label}
      </label>
      <select id={id} class="select" value={props.value} onChange={(e) => props.onChange((e.target as HTMLSelectElement).value)}>
        {props.children}
      </select>
    </div>
  );
}

export { beginLiveEdit, endLiveEdit };
