/** Inspector section: fill, stroke and opacity of the selection. */
import { SetAttrsCommand } from '@/core/commands';
import type { NodeId } from '@/core/model';
import { getRenderer } from '@/canvas/stage';
import { doc, history } from '@/state/editor';
import { beginLiveEdit, endLiveEdit } from '../animation';

type Patch = Record<string, string | null>;

/** Set a presentation attribute on each element, removing the same property from its inline style (which would win). */
export function setStyleProp(ids: readonly NodeId[], prop: string, value: string | null, label: string): void {
  const patches = new Map<NodeId, Patch>();
  for (const id of ids) {
    const attrs = doc.element(id).attrs;
    const patch: Patch = { [prop]: value };
    if (attrs.style) {
      const kept = attrs.style
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d && d.split(':')[0]!.trim().toLowerCase() !== prop);
      const style = kept.join('; ');
      if (style !== attrs.style) patch.style = style || null;
    }
    patches.set(id, patch);
  }
  history.execute(new SetAttrsCommand(doc, patches, label));
}

let probe: CanvasRenderingContext2D | null = null;

/** Any CSS color → #rrggbb for <input type="color">, or null if it isn't a plain color. */
export function toHex(color: string): string | null {
  const c = color.trim();
  if (!c || c === 'none' || c === 'transparent' || c.startsWith('url(')) return null;
  probe ??= document.createElement('canvas').getContext('2d');
  if (!probe) return null;
  probe.fillStyle = '#000';
  probe.fillStyle = c;
  const v = String(probe.fillStyle);
  if (v.startsWith('#')) return v;
  const m = v.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
  return m ? `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : null;
}

/** What the element actually shows (classes and inherited values included). */
function computed(id: NodeId): CSSStyleDeclaration | null {
  const el = getRenderer()?.domOf(id);
  return el instanceof Element ? getComputedStyle(el) : null;
}

function PaintField({ ids, prop, label }: { ids: readonly NodeId[]; prop: 'fill' | 'stroke'; label: string }) {
  const style = computed(ids[0]!);
  const raw = style ? style.getPropertyValue(prop) : doc.element(ids[0]!).attrs[prop] ?? '';
  const isPaintServer = raw.startsWith('url(');
  const hex = toHex(raw);
  const none = !isPaintServer && !hex;
  const mixed = ids.some((id) => (computed(id)?.getPropertyValue(prop) ?? '') !== raw);
  const name = prop === 'fill' ? 'fill' : 'stroke';
  return (
    <div class="field">
      <span class="field-label">{label}</span>
      <span class="field-control">
        <input
          type="color"
          class="swatch"
          aria-label={`${label} color`}
          value={hex ?? (prop === 'fill' ? '#d9d9d9' : '#1b1f27')}
          onPointerDown={() => beginLiveEdit(`Change ${name}`)}
          onInput={(e) => {
            beginLiveEdit(`Change ${name}`);
            setStyleProp(ids, prop, (e.target as HTMLInputElement).value, `Change ${name}`);
          }}
          onChange={endLiveEdit}
          onBlur={endLiveEdit}
        />
        <span class="paint-value mono">{mixed ? 'Mixed' : isPaintServer ? 'Gradient' : none ? 'None' : hex}</span>
        {!none && (
          <button class="icon-btn tiny" title={`No ${name}`} aria-label={`Remove ${name}`} onClick={() => setStyleProp(ids, prop, 'none', `Remove ${name}`)}>
            ⌀
          </button>
        )}
      </span>
    </div>
  );
}

function NumberAttr(props: { ids: readonly NodeId[]; prop: string; label: string; value: number; min: number; max: number; step: number; unit?: string }) {
  const { ids, prop, label, value, min, max, step, unit } = props;
  const set = (v: number, live: boolean) => {
    if (live) beginLiveEdit(`Change ${label.toLowerCase()}`);
    setStyleProp(ids, prop, String(v), `Change ${label.toLowerCase()}`);
  };
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      <span class="field-control">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={Math.min(max, Math.max(min, value))}
          onPointerDown={() => beginLiveEdit(`Change ${label.toLowerCase()}`)}
          onInput={(e) => set(Number((e.target as HTMLInputElement).value), true)}
          onChange={endLiveEdit}
          onBlur={endLiveEdit}
        />
        <input
          type="number"
          class="field-number"
          min={min}
          step={step}
          value={Math.round(value * 100) / 100}
          onChange={(e) => {
            const v = Number((e.target as HTMLInputElement).value);
            if (Number.isFinite(v) && v >= min) set(v, false);
          }}
        />
        {unit && <span class="field-unit">{unit}</span>}
      </span>
    </label>
  );
}

export function AppearanceSection({ ids }: { ids: readonly NodeId[] }) {
  if (!ids.length) return null;
  const style = computed(ids[0]!);
  const strokeWidth = parseFloat(style?.strokeWidth ?? doc.element(ids[0]!).attrs['stroke-width'] ?? '1') || 0;
  const opacity = parseFloat(style?.opacity ?? '1');
  const hasStroke = !!toHex(style?.stroke ?? '') || (style?.stroke ?? '').startsWith('url(');
  // Stroke widths are in user units; offer a range that makes sense for this drawing.
  const maxWidth = Math.max(10, Math.ceil(strokeWidth * 4));
  return (
    <section class="section">
      <h3 class="section-title">Appearance</h3>
      <div class="anim-body flush">
        <PaintField ids={ids} prop="fill" label="Fill" />
        <PaintField ids={ids} prop="stroke" label="Stroke" />
        {hasStroke && <NumberAttr ids={ids} prop="stroke-width" label="Width" value={strokeWidth} min={0} max={maxWidth} step={maxWidth > 20 ? 0.5 : 0.1} />}
        <NumberAttr ids={ids} prop="opacity" label="Opacity" value={Number.isFinite(opacity) ? opacity : 1} min={0} max={1} step={0.01} />
      </div>
    </section>
  );
}
