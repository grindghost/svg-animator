/**
 * Colors: every color of the document (or of the selection) as swatches and
 * on a wheel. Change one, merge some, or turn, saturate, lighten and
 * contrast them all, wherever they are written: fills, strokes, text,
 * gradient stops, shadows, markers, style sheets.
 */
import { useMemo, useState } from 'preact/hooks';
import { parseColor, rgbHex, rgbToLch, type Adjust } from '@/core/color';
import { ROLES, similarMerges, type ColorRole, type PaletteEntry, type PaletteSort } from '@/core/palette';
import { doc, docVersion, inspectorOpen, notify } from '@/state/editor';
import { selection } from '@/state/selection';
import { beginLiveEdit, endLiveEdit } from '../animation';
import {
  adjust, beginSwatchEdit, editSwatch, endSwatchEdit, grayscaleColors, invertColors, palette, paletteRoles, paletteScope, paletteSort,
  picked, pickedNow, pickSwatch, remapColors, replaceColors, resetAdjust, roleCounts, selectUsers, setAdjust, setSwatch, toggleColors, wheelLinked,
} from '../palette';
import { ColorWheel } from './ColorWheel';
import { Section, SliderField } from './Fields';
import { Icon } from './Icon';

const SORTS: { value: PaletteSort; label: string }[] = [
  { value: 'usage', label: 'Most used' },
  { value: 'hue', label: 'Hue' },
  { value: 'lightness', label: 'Lightness' },
  { value: 'saturation', label: 'Saturation' },
  { value: 'similarity', label: 'Similarity' },
  { value: 'document', label: 'Document order' },
];

const ROLE_WORDS: Record<ColorRole, [string, string]> = {
  fill: ['fill', 'fills'],
  stroke: ['stroke', 'strokes'],
  text: ['text', 'text'],
  gradient: ['gradient stop', 'gradient stops'],
  effect: ['shadow', 'shadows'],
};

function usage(e: PaletteEntry): string {
  const parts = (Object.entries(e.roles) as [ColorRole, number][]).map(([role, n]) => `${n} ${ROLE_WORDS[role][n === 1 ? 0 : 1]}`);
  return `${e.hex.toUpperCase()} · ${parts.join(', ')}`;
}

const DRAG_TYPE = 'application/x-sa-swatch';

function Swatches({ entries, pickedSet }: { entries: readonly PaletteEntry[]; pickedSet: ReadonlySet<string> }) {
  const [over, setOver] = useState<string | null>(null);
  return (
    <div class="sw-grid" role="listbox" aria-multiselectable="true" aria-label="Document colors">
      {entries.map((e) => (
        <button
          key={e.hex}
          type="button"
          role="option"
          aria-selected={pickedSet.has(e.hex)}
          class={`sw-cell${pickedSet.has(e.hex) ? ' is-picked' : ''}${over === e.hex ? ' is-drop' : ''}`}
          style={{ '--swatch': e.hex }}
          title={`${usage(e)}\nClick to pick · Shift-click to pick several · Drag onto another color to replace it`}
          draggable
          onClick={(ev) => pickSwatch(e.hex, ev.shiftKey || ev.metaKey || ev.ctrlKey)}
          onDragStart={(ev) => {
            ev.dataTransfer?.setData(DRAG_TYPE, e.hex);
            ev.dataTransfer!.effectAllowed = 'move';
          }}
          onDragOver={(ev) => {
            if (!ev.dataTransfer?.types.includes(DRAG_TYPE)) return;
            ev.preventDefault();
            setOver(e.hex);
          }}
          onDragLeave={() => setOver((o) => (o === e.hex ? null : o))}
          onDrop={(ev) => {
            ev.preventDefault();
            setOver(null);
            const from = ev.dataTransfer?.getData(DRAG_TYPE);
            if (!from || from === e.hex) return;
            // Dropping a picked swatch moves every picked one.
            const moving = pickedSet.has(from) ? [...pickedSet].filter((h) => h !== e.hex) : [from];
            replaceColors(moving, e.color, moving.length > 1 ? 'Merge colors' : 'Replace color');
          }}
        >
          <span class="sw-count">{e.count}</span>
        </button>
      ))}
    </div>
  );
}

/** The one picked color: picker, hex, and what to do with it. */
function SwatchEditor({ entry, others }: { entry: PaletteEntry; others: readonly PaletteEntry[] }) {
  const [replacing, setReplacing] = useState(false);
  const hex = entry.hex;
  const lch = rgbToLch(entry.color);
  return (
    <div class="sw-editor">
      <div class="sw-editor-row">
        <div class="paint">
          <span class="swatch-wrap" style={{ '--swatch': hex }}>
            <input
              type="color"
              class="swatch"
              aria-label="Picked color"
              value={hex}
              onPointerDown={() => {
                beginLiveEdit('Change color');
                beginSwatchEdit(hex);
                editingFrom.current = hex;
              }}
              onInput={(e) => {
                const v = (e.target as HTMLInputElement).value;
                beginLiveEdit('Change color');
                if (!editingFrom.current) {
                  beginSwatchEdit(hex);
                  editingFrom.current = hex;
                }
                editSwatch(v);
              }}
              onChange={() => {
                endLiveEdit();
                endSwatchEdit();
                editingFrom.current = null;
              }}
              onBlur={() => {
                endLiveEdit();
                endSwatchEdit();
                editingFrom.current = null;
              }}
            />
          </span>
          <input
            class="paint-hex"
            aria-label="Picked color value"
            spellcheck={false}
            value={hex.toUpperCase()}
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              const v = input.value.trim();
              const color = parseColor(v.startsWith('#') || !/^[0-9a-f]{3,8}$/i.test(v) ? v : `#${v}`);
              if (color) setSwatch(hex, { ...color, a: 1 });
              else input.value = hex.toUpperCase();
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </div>
      </div>
      <p class="fld-help sw-editor-info">
        <span>{usage(entry).split(' · ')[1]}</span>
        <span class="sw-editor-meta" title="OKLCH lightness, chroma and hue">
          L {Math.round(lch.l * 100)} · C {Math.round(lch.c * 100)} · H {Math.round(lch.h)}°
        </span>
      </p>
      <div class="btn-pair">
        <button class="btn small btn-outline" title="Select the elements that show this color" onClick={() => notifySelected(selectUsers([hex]))}>
          Select elements
        </button>
        <button class="btn small btn-outline" aria-expanded={replacing} disabled={!others.length} onClick={() => setReplacing(!replacing)}>
          Replace with…
        </button>
      </div>
      {replacing && (
        <div class="sw-replace">
          <span class="fld-label">Replace {hex.toUpperCase()} with</span>
          <div class="sw-grid is-small">
            {others.map((o) => (
              <button
                key={o.hex}
                type="button"
                class="sw-cell"
                style={{ '--swatch': o.hex }}
                title={usage(o)}
                onClick={() => {
                  setReplacing(false);
                  replaceColors([hex], o.color, 'Replace color');
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const editingFrom = { current: null as string | null };

function notifySelected(n: number): void {
  if (!n) notify('No element on the canvas shows this color directly (it may come from a style sheet).', 'info');
}

function AdjustSection({ count, total }: { count: number; total: number }) {
  const a = adjust.value;
  const set = (patch: Partial<Adjust>) => setAdjust({ ...adjust.value, ...patch });
  const target = count ? `${count} picked ${count === 1 ? 'color' : 'colors'}` : `all ${total} ${total === 1 ? 'color' : 'colors'}`;
  const changed = a.hue || a.saturation || a.lightness || a.contrast;
  return (
    <Section
      title="Adjust"
      id="colors-adjust"
      hint={target}
      actions={
        changed ? (
          <button class="btn small btn-ghost" onClick={resetAdjust} title="Back to the colors before this adjustment">
            Reset
          </button>
        ) : undefined
      }
    >
      <SliderField label="Hue" value={a.hue} min={-180} max={180} step={1} unit="°" onChange={(v) => set({ hue: v })} />
      <SliderField label="Saturation" value={a.saturation} min={-100} max={100} step={1} unit="%" onChange={(v) => set({ saturation: v })} />
      <SliderField label="Lightness" value={a.lightness} min={-100} max={100} step={1} unit="%" onChange={(v) => set({ lightness: v })} />
      <SliderField label="Contrast" value={a.contrast} min={-100} max={100} step={1} unit="%" onChange={(v) => set({ contrast: v })} />
      <div class="btn-pair">
        <button class="btn small btn-outline" onClick={grayscaleColors} title={`Remove the saturation of ${target}`}>
          Grayscale
        </button>
        <button class="btn small btn-outline" onClick={invertColors} title={`Swap light and dark, keeping the hues, for ${target}`}>
          Invert lightness
        </button>
      </div>
    </Section>
  );
}

function MergeSection({ entries }: { entries: readonly PaletteEntry[] }) {
  const [tolerance, setTolerance] = useState(4);
  const moves = useMemo(() => similarMerges(entries, tolerance / 100), [entries, tolerance]);
  const after = entries.length - moves.size;
  return (
    <Section title="Merge similar colors" id="colors-merge">
      <div class="fld">
        <div class="fld-row">
          <span class="fld-label">Tolerance</span>
          <span class="fld-label">{tolerance}</span>
        </div>
        <input
          class="range"
          type="range"
          min={1}
          max={30}
          step={1}
          value={tolerance}
          aria-label="Tolerance"
          style={{ '--fill': `${((tolerance - 1) / 29) * 100}%` }}
          onInput={(e) => setTolerance(Number((e.target as HTMLInputElement).value))}
        />
      </div>
      <p class="fld-help">
        {moves.size
          ? `${entries.length} colors become ${after}: each group of near-identical colors takes its most used one.`
          : 'No colors are this close. Raise the tolerance to group more.'}
      </p>
      {moves.size > 0 && (
        <div class="sw-merge-preview" aria-hidden="true">
          {[...moves].slice(0, 24).map(([from, to]) => (
            <span key={from} class="sw-merge-pair" title={`${from.toUpperCase()} → ${rgbHex(to).toUpperCase()}`}>
              <span style={{ background: from }} />
              <span style={{ background: rgbHex(to) }} />
            </span>
          ))}
        </div>
      )}
      <button class="btn small btn-outline" disabled={!moves.size} onClick={() => remapColors(moves, 'Merge similar colors')}>
        {moves.size ? `Merge ${moves.size} ${moves.size === 1 ? 'color' : 'colors'}` : 'Merge colors'}
      </button>
    </Section>
  );
}

export function ColorsPanel() {
  docVersion.value;
  const entries = palette.value;
  const pickedSet = pickedNow.value;
  const counts = roleCounts.value;
  const roles = paletteRoles.value;
  const hasSelection = selection.value.length > 0;
  const scope = paletteScope.value;
  const one = pickedSet.size === 1 ? entries.find((e) => pickedSet.has(e.hex)) ?? null : null;

  const toggleRole = (role: ColorRole, only: boolean) => {
    const next = new Set(only ? [] : roles);
    if (only) next.add(role);
    else if (next.has(role)) next.delete(role);
    else next.add(role);
    if (next.size) paletteRoles.value = next;
  };

  return (
    <aside class={`panel panel-colors floating${inspectorOpen.value ? ' beside-inspector' : ''}`} aria-label="Colors">
      <header class="panel-header">
        <h2 class="panel-title">Colors</h2>
        <button class="icon-btn small panel-close" title="Close colors" aria-label="Close Colors panel" onClick={toggleColors}>
          ×
        </button>
      </header>
      <div class="panel-body colors-body">
        {doc.isEmpty ? (
          <p class="fld-help colors-pad">Open an SVG to see its colors.</p>
        ) : (
          <>
            <div class="colors-pad colors-controls">
              <div class="segmented" role="radiogroup" aria-label="Colors of">
                {(['document', 'selection'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={scope === s}
                    class={scope === s ? 'is-on' : ''}
                    disabled={s === 'selection' && !hasSelection && scope !== 'selection'}
                    title={s === 'selection' ? 'Only the selected elements and the gradients, shadows and markers they use' : 'Every color of the document'}
                    onClick={() => (paletteScope.value = s)}
                  >
                    {s === 'document' ? 'Document' : `Selection${hasSelection ? ` (${selection.value.length})` : ''}`}
                  </button>
                ))}
              </div>
              <div class="role-chips" role="group" aria-label="Kinds of color">
                {ROLES.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    class={`role-chip${roles.has(r.value) ? ' is-on' : ''}`}
                    aria-pressed={roles.has(r.value)}
                    disabled={!counts[r.value] && !roles.has(r.value)}
                    title={`${r.label}: ${counts[r.value] ?? 0} ${counts[r.value] === 1 ? 'color' : 'colors'} · Alt-click to show only these`}
                    onClick={(e) => toggleRole(r.value, e.altKey)}
                  >
                    {r.label}
                    <span class="role-chip-count">{counts[r.value] ?? 0}</span>
                  </button>
                ))}
              </div>
            </div>

            {scope === 'selection' && !hasSelection ? (
              <p class="fld-help colors-pad">Select elements on the canvas to see their colors.</p>
            ) : !entries.length ? (
              <p class="fld-help colors-pad">No colors here{roles.size < ROLES.length ? ' with these filters' : ''}.</p>
            ) : (
              <>
                <div class="colors-wheel-wrap">
                  <ColorWheel entries={entries} picked={pickedSet} />
                  <button
                    class={`icon-btn small cw-link${wheelLinked.value ? ' is-on' : ''}`}
                    aria-pressed={wheelLinked.value}
                    title={wheelLinked.value ? 'Linked: dragging a dot turns every color. Click to move dots one by one.' : 'Unlinked: a dot moves alone. Click to turn every color together.'}
                    onClick={() => (wheelLinked.value = !wheelLinked.value)}
                  >
                    <Icon name="link" size={15} />
                  </button>
                  <p class="fld-help cw-help">
                    {wheelLinked.value ? 'Drag to turn every color · outward for more vivid · Shift: turn only' : 'Drag a dot to change that color'}
                  </p>
                </div>

                <Section
                  title="Swatches"
                  id="colors-swatches"
                  hint={`${entries.length}`}
                  actions={
                    <select class="select sw-sort" aria-label="Sort swatches" value={paletteSort.value} onChange={(e) => (paletteSort.value = (e.target as HTMLSelectElement).value as PaletteSort)}>
                      {SORTS.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  }
                >
                  <Swatches entries={entries} pickedSet={pickedSet} />
                  {one ? (
                    <SwatchEditor key={'editor'} entry={one} others={entries.filter((e) => e !== one)} />
                  ) : pickedSet.size > 1 ? (
                    <div class="sw-multi">
                      <span class="fld-help">{pickedSet.size} colors picked: adjustments apply to them only.</span>
                      <div class="btn-pair">
                        <button class="btn small btn-outline" onClick={() => notifySelected(selectUsers(pickedSet))}>
                          Select elements
                        </button>
                        <button
                          class="btn small btn-outline"
                          title="Replace them all with the most used one"
                          onClick={() => {
                            const keep = entries.filter((e) => pickedSet.has(e.hex)).sort((a, b) => b.count - a.count)[0]!;
                            replaceColors(pickedSet, keep.color, 'Merge colors');
                          }}
                        >
                          Merge
                        </button>
                      </div>
                      <button class="btn small btn-ghost" onClick={() => (picked.value = new Set())}>
                        Clear picks
                      </button>
                    </div>
                  ) : (
                    <p class="fld-help">Pick a color to change it. Shift-click to pick several, drag one onto another to replace it.</p>
                  )}
                </Section>

                <AdjustSection count={pickedSet.size} total={entries.length} />
                <MergeSection entries={entries} />
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

