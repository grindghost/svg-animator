/**
 * Inspector sections for how elements look: Fill, Stroke (with dashes and
 * line ends) and Effects (blend mode, opacity, drop shadow). Edits apply to every
 * selected element; values are read from the first one.
 */
import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { SetAttrsCommand } from '@/core/commands';
import type { NodeId } from '@/core/model';
import { getRenderer } from '@/canvas/stage';
import { doc, history } from '@/state/editor';
import { beginLiveEdit, endLiveEdit } from '../animation';
import { mixHex, toHex as hexOf } from '../style/color';
import { gradientCss, readPaint, setGradient, setSolid, type Gradient, type GradientStop, type Paint, type PaintProp } from '../style/gradient';
import { canHaveEnds, END_SHAPES, readEnd, setEnd, syncEndColors, type End, type EndShape } from '../style/markers';
import { readShadow, setShadow, type Shadow } from '../style/shadow';
import { dashAttrs, readStroke, type DashStyle, type StrokeStyle } from '../style/stroke';
import { NumberInput, Section, SegmentedField, SelectField, SliderField, ToggleField } from './Fields';

type Patch = Record<string, string | null>;

export const toHex = hexOf;

/** Set a presentation attribute on each element, removing the same property from its inline style (which would win). */
export function setStyleProp(ids: readonly NodeId[], prop: string, value: string | null, label: string): void {
  setStyleProps(ids, { [prop]: value }, label);
}

export function setStyleProps(ids: readonly NodeId[], props: Patch, label: string): void {
  const patches = new Map<NodeId, Patch>();
  const keys = new Set(Object.keys(props));
  for (const id of ids) {
    const attrs = doc.element(id).attrs;
    const patch: Patch = { ...props };
    if (attrs.style) {
      const kept = attrs.style
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d && !keys.has(d.split(':')[0]!.trim().toLowerCase()));
      const style = kept.join('; ');
      if (style !== attrs.style) patch.style = style || null;
    }
    patches.set(id, patch);
  }
  history.execute(new SetAttrsCommand(doc, patches, label));
}

/** What the element actually shows (classes and inherited values included). */
function computed(id: NodeId): CSSStyleDeclaration | null {
  const el = getRenderer()?.domOf(id);
  return el instanceof Element ? getComputedStyle(el) : null;
}

// ---------- Small controls ----------

/** A color swatch with a hidden native picker; drags in the picker are one undo step. */
function ColorSwatch({ color, label, onChange }: { color: string; label: string; onChange: (hex: string) => void }) {
  const undo = `Change ${label.toLowerCase()}`;
  return (
    <span class="swatch-wrap" style={{ '--swatch': color }}>
      <input
        type="color"
        class="swatch"
        aria-label={label}
        value={color}
        onPointerDown={() => beginLiveEdit(undo)}
        onInput={(e) => {
          beginLiveEdit(undo);
          onChange((e.target as HTMLInputElement).value);
        }}
        onChange={endLiveEdit}
        onBlur={endLiveEdit}
      />
    </span>
  );
}

/** Swatch and editable hex code in one box. */
export function ColorField({ color, label, onChange }: { color: string; label: string; onChange: (hex: string) => void }) {
  const text = color.toUpperCase();
  return (
    <div class="paint">
      <ColorSwatch color={color} label={`${label} color`} onChange={onChange} />
      <input
        class="paint-hex"
        aria-label={`${label} color value`}
        spellcheck={false}
        value={text}
        onChange={(e) => {
          const v = (e.target as HTMLInputElement).value.trim();
          const hex = hexOf(v.startsWith('#') || !/^[0-9a-f]{3,8}$/i.test(v) ? v : `#${v}`);
          if (hex) onChange(hex);
          else (e.target as HTMLInputElement).value = text;
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    </div>
  );
}

type PaintKind = 'none' | 'solid' | 'linear' | 'radial';

const PAINT_ICONS: Record<PaintKind, JSX.Element> = {
  none: <path d="M3 3h10v10H3zM3 13L13 3" />,
  solid: <path d="M3 3h10v10H3z" fill="currentColor" />,
  linear: (
    <>
      <path d="M3 3h10v10H3z" />
      <path d="M5.5 3v10M8 3v10M10.5 3v10" opacity="0.6" />
    </>
  ),
  radial: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <circle cx="8" cy="8" r="2.5" opacity="0.6" />
    </>
  ),
};
const PAINT_TITLES: Record<PaintKind, string> = { none: 'None', solid: 'Solid color', linear: 'Linear gradient', radial: 'Radial gradient' };

function PaintKindTabs({ value, onChange }: { value: PaintKind | null; onChange: (k: PaintKind) => void }) {
  return (
    <div class="paint-tabs" role="radiogroup" aria-label="Paint type">
      {(Object.keys(PAINT_ICONS) as PaintKind[]).map((k) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} class={value === k ? 'is-on' : ''} title={PAINT_TITLES[k]} onClick={() => onChange(k)}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
            {PAINT_ICONS[k]}
          </svg>
          <span>{PAINT_TITLES[k].replace(' gradient', '').replace(' color', '')}</span>
        </button>
      ))}
    </div>
  );
}

// ---------- Gradient editor ----------

function GradientEditor({ gradient, onChange }: { gradient: Gradient; onChange: (g: Gradient) => void }) {
  const [selected, setSelected] = useState(0);
  // Pointer moves need the latest gradient, which changes on every move.
  const latest = useRef({ gradient, onChange });
  latest.current = { gradient, onChange };
  const stops = gradient.stops;
  const index = Math.min(selected, stops.length - 1);
  const stop = stops[index]!;

  const withStop = (g: Gradient, i: number, patch: Partial<GradientStop>): Gradient => ({ ...g, stops: g.stops.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const update = (i: number, patch: Partial<GradientStop>) => onChange(withStop(gradient, i, patch));
  const reverse = () => onChange({ ...gradient, stops: stops.map((s) => ({ ...s, offset: 1 - s.offset })) });

  const onBarDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const bar = e.currentTarget as HTMLElement;
    const rect = bar.getBoundingClientRect();
    const at = (x: number) => Math.round(Math.min(1, Math.max(0, (x - rect.left) / rect.width)) * 1000) / 1000;
    const handle = (e.target as HTMLElement).closest<HTMLElement>('[data-stop]');
    let i: number;
    beginLiveEdit('Edit gradient');
    if (handle) {
      i = Number(handle.dataset.stop);
    } else {
      // Click on the bar: a new stop with the color found there.
      const offset = at(e.clientX);
      const sorted = [...stops].sort((a, b) => a.offset - b.offset);
      const after = sorted.find((s) => s.offset >= offset) ?? sorted[sorted.length - 1]!;
      const before = [...sorted].reverse().find((s) => s.offset <= offset) ?? sorted[0]!;
      const t = after.offset === before.offset ? 0 : (offset - before.offset) / (after.offset - before.offset);
      onChange({ ...gradient, stops: [...stops, { offset, color: mixHex(before.color, after.color, t), opacity: before.opacity + (after.opacity - before.opacity) * t }] });
      i = stops.length;
    }
    setSelected(i);
    bar.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const { gradient: g, onChange: change } = latest.current;
      change(withStop(g, i, { offset: at(ev.clientX) }));
    };
    const up = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
      endLiveEdit();
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
  };

  return (
    <div class="grad">
      <div class="grad-bar" onPointerDown={onBarDown} title="Click to add a stop · drag a stop to move it">
        <div class="grad-bar-fill" style={{ background: gradientCss(gradient, true) }} />
        {stops.map((s, i) => (
          <span
            key={i}
            data-stop={i}
            class={`grad-stop${i === index ? ' is-on' : ''}`}
            style={{ left: `${s.offset * 100}%`, '--stop': s.color }}
            role="button"
            tabIndex={0}
            aria-label={`Stop ${i + 1} at ${Math.round(s.offset * 100)}%`}
            onFocus={() => setSelected(i)}
          />
        ))}
      </div>
      <div class="grad-stop-row">
        <ColorField color={stop.color} label="Stop" onChange={(color) => update(index, { color })} />
        <NumberInput label="Stop position" value={stop.offset * 100} min={0} max={100} step={1} unit="%" onCommit={(v) => update(index, { offset: v / 100 })} />
        <button
          class="icon-btn tiny"
          title="Remove this stop"
          aria-label="Remove this stop"
          disabled={stops.length <= 2}
          onClick={() => {
            onChange({ ...gradient, stops: stops.filter((_, j) => j !== index) });
            setSelected(Math.max(0, index - 1));
          }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
        </button>
      </div>
      <SliderField label="Stop opacity" value={Math.round(stop.opacity * 100)} min={0} max={100} step={1} unit="%" onChange={(v) => update(index, { opacity: v / 100 })} />
      {gradient.type === 'linear' && <SliderField label="Angle" value={gradient.angle} min={0} max={360} step={1} unit="°" onChange={(v) => onChange({ ...gradient, angle: v })} />}
      <button class="btn small btn-outline grad-reverse" title="Reverse the colors" onClick={reverse}>
        ⇄ Reverse colors
      </button>
    </div>
  );
}

// ---------- Paint (fill or stroke) ----------

function paintOf(ids: readonly NodeId[], prop: PaintProp): Paint {
  const style = computed(ids[0]!);
  return readPaint(ids[0]!, prop, style?.getPropertyValue(prop) ?? '');
}

function kindOf(p: Paint): PaintKind | null {
  if (p.kind === 'gradient') return p.gradient.type;
  if (p.kind === 'solid') return 'solid';
  if (p.kind === 'none') return 'none';
  return null;
}

function PaintEditor({ ids, prop }: { ids: readonly NodeId[]; prop: PaintProp }) {
  const paint = paintOf(ids, prop);
  const fallback = prop === 'fill' ? '#d9d9d9' : '#1b1f27';
  const name = prop === 'fill' ? 'fill' : 'stroke';
  const baseColor = paint.kind === 'solid' ? paint.color : paint.kind === 'gradient' ? paint.gradient.stops[0]?.color ?? fallback : fallback;

  const solid = (color: string) =>
    history.transact(`Change ${name}`, () => {
      setSolid(ids, prop, color, `Change ${name}`);
      if (prop === 'stroke') syncEndColors(ids, `Change ${name}`);
    });
  const gradient = (g: Gradient) => setGradient(ids, prop, g, `Change ${name} gradient`);

  const setKind = (k: PaintKind) => {
    if (k === kindOf(paint)) return;
    if (k === 'none') return solid('none');
    if (k === 'solid') return solid(baseColor);
    const stops =
      paint.kind === 'gradient'
        ? paint.gradient.stops
        : [
            { offset: 0, color: baseColor, opacity: 1 },
            { offset: 1, color: baseColor === '#ffffff' ? '#5b5bf0' : mixHex(baseColor, '#ffffff', 0.75), opacity: 1 },
          ];
    gradient({ type: k, angle: paint.kind === 'gradient' ? paint.gradient.angle : 90, stops });
  };

  return (
    <div class="paint-editor">
      <PaintKindTabs value={kindOf(paint)} onChange={setKind} />
      {paint.kind === 'solid' && <ColorField color={paint.color} label={prop === 'fill' ? 'Fill' : 'Stroke'} onChange={solid} />}
      {paint.kind === 'gradient' && <GradientEditor gradient={paint.gradient} onChange={gradient} />}
      {paint.kind === 'other' && <p class="fld-help">Painted with a pattern from the file. Pick a type above to replace it.</p>}
    </div>
  );
}

export function FillSection({ ids }: { ids: readonly NodeId[] }) {
  return (
    <Section title="Fill">
      <PaintEditor ids={ids} prop="fill" />
    </Section>
  );
}

// ---------- Stroke ----------

const END_ICON: Record<EndShape, JSX.Element> = {
  none: <path d="M2 8h12" />,
  arrow: <path d="M2 8h8M9 4.5l5 3.5-5 3.5z" fill="currentColor" />,
  stealth: <path d="M2 8h8M8 4l6 4-6 4 2-4z" fill="currentColor" />,
  'open-arrow': <path d="M2 8h11M9.5 4.5L13.5 8l-4 3.5" fill="none" />,
  circle: (
    <>
      <path d="M2 8h8" />
      <circle cx="11.5" cy="8" r="2.5" fill="currentColor" />
    </>
  ),
  'circle-open': (
    <>
      <path d="M2 8h7" />
      <circle cx="11.5" cy="8" r="2.5" fill="none" />
    </>
  ),
  square: (
    <>
      <path d="M2 8h8" />
      <path d="M9.5 5.5h5v5h-5z" fill="currentColor" />
    </>
  ),
  diamond: (
    <>
      <path d="M2 8h7" />
      <path d="M11.5 5l3 3-3 3-3-3z" fill="currentColor" />
    </>
  ),
  bar: (
    <>
      <path d="M2 8h11" />
      <path d="M13 4v8" stroke-width="2" />
    </>
  ),
};

function EndPicker({ ids, end }: { ids: readonly NodeId[]; end: End }) {
  const state = readEnd(ids[0]!, end);
  const title = end === 'start' ? 'Start' : 'End';
  return (
    <div class="fld">
      <span class="fld-label">{title}</span>
      <div class={`end-picker${end === 'start' ? ' is-start' : ''}`} role="radiogroup" aria-label={`${title} of the line`}>
        {END_SHAPES.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={state.shape === o.value}
            class={state.shape === o.value ? 'is-on' : ''}
            title={o.label}
            aria-label={o.label}
            onClick={() => setEnd(ids, end, o.value, state.size)}
          >
            <svg width="18" height="16" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              {END_ICON[o.value]}
            </svg>
          </button>
        ))}
      </div>
      {state.foreign && <p class="fld-help">This end uses a marker from the file. Picking a shape replaces it.</p>}
    </div>
  );
}

const DASHES: { value: DashStyle; label: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
];
const CAPS: { value: StrokeStyle['cap']; label: string }[] = [
  { value: 'butt', label: 'Flat' },
  { value: 'round', label: 'Round' },
  { value: 'square', label: 'Square' },
];
const JOINS: { value: StrokeStyle['join']; label: string }[] = [
  { value: 'miter', label: 'Sharp' },
  { value: 'round', label: 'Round' },
  { value: 'bevel', label: 'Bevel' },
];

export function StrokeSection({ ids }: { ids: readonly NodeId[] }) {
  const paint = paintOf(ids, 'stroke');
  const hasStroke = paint.kind !== 'none';
  const s = readStroke(ids[0]!);
  const unit = s.width || 1;
  const step = unit >= 4 ? 1 : 0.5;
  const maxWidth = Math.max(10, Math.ceil(s.width * 4));
  const ends = ids.every(canHaveEnds);
  const start = ends ? readEnd(ids[0]!, 'start') : null;
  const finish = ends ? readEnd(ids[0]!, 'end') : null;
  const setDash = (patch: Partial<StrokeStyle>) => setStyleProps(ids, dashAttrs({ ...s, ...patch }), 'Change dashes');
  const setOffset = (v: number) => setStyleProp(ids, 'stroke-dashoffset', String(v), 'Change dash offset');

  return (
    <Section title="Stroke">
      <PaintEditor ids={ids} prop="stroke" />
      {hasStroke && (
        <>
          <SliderField
            label="Width"
            value={s.width}
            min={0}
            max={maxWidth}
            inputMax={10000}
            step={maxWidth > 20 ? 0.5 : 0.1}
            onChange={(v) => setStyleProp(ids, 'stroke-width', String(v), 'Change stroke width')}
          />
          <SegmentedField label="Style" value={s.dash} options={DASHES} onChange={(dash) => setDash({ dash, gap: dash === 'dotted' ? unit * 2 : s.gap })} />
          {s.dash !== 'solid' && (
            <div class="fld-trio">
              {s.dash === 'dashed' && <NumberInput prefix="Dash" label="Dash length" value={s.dashLength} min={0.1} step={step} onCommit={(v) => setDash({ dashLength: v })} />}
              <NumberInput prefix="Gap" label="Gap" value={s.gap} min={0} step={step} onCommit={(v) => setDash({ gap: v })} />
              <NumberInput prefix="Shift" label="Dash offset" value={s.offset} step={step} onCommit={setOffset} />
            </div>
          )}
          <SegmentedField label="Caps" value={s.cap} options={CAPS} onChange={(v) => setStyleProp(ids, 'stroke-linecap', v, 'Change line caps')} />
          <SegmentedField label="Corners" value={s.join} options={JOINS} onChange={(v) => setStyleProp(ids, 'stroke-linejoin', v, 'Change corners')} />
          {ends && (
            <>
              <EndPicker ids={ids} end="start" />
              <EndPicker ids={ids} end="end" />
              {(start!.shape !== 'none' || finish!.shape !== 'none') && (
                <SliderField
                  label="End size"
                  value={Math.round(Math.max(start!.size, finish!.size) * 100)}
                  min={30}
                  max={400}
                  step={5}
                  unit="%"
                  onChange={(v) =>
                    history.transact('Change end size', () => {
                      for (const [end, state] of [['start', start!], ['end', finish!]] as const) {
                        if (state.shape !== 'none') setEnd(ids, end, state.shape, v / 100, 'Change end size');
                      }
                    })
                  }
                />
              )}
            </>
          )}
        </>
      )}
    </Section>
  );
}

// ---------- Effects ----------

function ShadowEditor({ ids, shadow }: { ids: readonly NodeId[]; shadow: Shadow }) {
  const set = (patch: Partial<Shadow>) => setShadow(ids, (cur) => ({ ...cur, ...patch }), 'Change shadow');
  const big = Math.max(20, Math.ceil(Math.max(Math.abs(shadow.dx), Math.abs(shadow.dy), shadow.blur) * 3));
  return (
    <>
      <div class="fld">
        <span class="fld-label">Offset</span>
        <div class="fld-pair">
          <NumberInput prefix="X" label="Shadow X offset" value={shadow.dx} step={0.5} onCommit={(v) => set({ dx: v })} />
          <NumberInput prefix="Y" label="Shadow Y offset" value={shadow.dy} step={0.5} onCommit={(v) => set({ dy: v })} />
        </div>
      </div>
      <SliderField label="Blur" value={shadow.blur} min={0} max={big} inputMax={10000} step={0.5} onChange={(v) => set({ blur: v })} />
      <div class="fld fld-inline">
        <span class="fld-label">Color</span>
        <ColorField color={hexOf(shadow.color) ?? '#000000'} label="Shadow" onChange={(color) => set({ color })} />
      </div>
      <SliderField label="Shadow opacity" value={Math.round(shadow.opacity * 100)} min={0} max={100} step={1} unit="%" onChange={(v) => set({ opacity: v / 100 })} />
    </>
  );
}

const BLEND_GROUPS: readonly (readonly [string, string][])[] = [
  [['normal', 'Normal']],
  [['darken', 'Darken'], ['multiply', 'Multiply'], ['color-burn', 'Color burn']],
  [['lighten', 'Lighten'], ['screen', 'Screen'], ['color-dodge', 'Color dodge']],
  [['overlay', 'Overlay'], ['soft-light', 'Soft light'], ['hard-light', 'Hard light']],
  [['difference', 'Difference'], ['exclusion', 'Exclusion']],
  [['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Color'], ['luminosity', 'Luminosity']],
];

/**
 * Set mix-blend-mode in each element's inline style: it is a CSS property,
 * not an SVG presentation attribute, so an attribute would not be honoured
 * everywhere. Any attribute of that name from an imported file is dropped.
 */
function setBlendMode(ids: readonly NodeId[], mode: string): void {
  const patches = new Map<NodeId, Patch>();
  for (const id of ids) {
    const attrs = doc.element(id).attrs;
    const decls = (attrs.style ?? '')
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d && d.split(':')[0]!.trim().toLowerCase() !== 'mix-blend-mode');
    if (mode !== 'normal') decls.push(`mix-blend-mode: ${mode}`);
    const style = decls.join('; ') || null;
    const patch: Patch = {};
    if (style !== (attrs.style ?? null)) patch.style = style;
    if (attrs['mix-blend-mode'] !== undefined) patch['mix-blend-mode'] = null;
    if (Object.keys(patch).length) patches.set(id, patch);
  }
  if (patches.size) history.execute(new SetAttrsCommand(doc, patches, 'Change blend mode'));
}

export function EffectsSection({ ids }: { ids: readonly NodeId[] }) {
  const style = computed(ids[0]!);
  const opacity = parseFloat(style?.opacity ?? '1');
  const blend = style?.mixBlendMode || 'normal';
  const shadow = readShadow(ids[0]!);
  return (
    <Section title="Effects">
      <SelectField label="Blend mode" value={blend} onChange={(v) => setBlendMode(ids, v)}>
        {BLEND_GROUPS.flatMap((group, i) => [
          ...(i ? [<hr key={`hr${i}`} />] : []),
          ...group.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          )),
        ])}
      </SelectField>
      <SliderField
        label="Opacity"
        value={Math.round((Number.isFinite(opacity) ? opacity : 1) * 100)}
        min={0}
        max={100}
        step={1}
        unit="%"
        onChange={(v) => setStyleProp(ids, 'opacity', String(Math.round(v) / 100), 'Change opacity')}
      />
      <ToggleField label="Drop shadow" checked={!!shadow.shadow} onChange={(on) => setShadow(ids, on ? (cur) => cur : null, on ? 'Add shadow' : 'Remove shadow')} />
      {shadow.foreign && !shadow.shadow && <p class="fld-help">This element has a filter from the file. Adding a shadow replaces it.</p>}
      {shadow.shadow && <ShadowEditor ids={ids} shadow={shadow.shadow} />}
    </Section>
  );
}

export function AppearanceSection({ ids }: { ids: readonly NodeId[] }) {
  if (!ids.length) return null;
  return (
    <>
      <FillSection ids={ids} />
      <StrokeSection ids={ids} />
      <EffectsSection ids={ids} />
    </>
  );
}
