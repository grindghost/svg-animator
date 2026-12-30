/** Inspector section: the animations of the selected element, with their settings. */
import { useState } from 'preact/hooks';
import { animationDef, ANIMATIONS, GROUPS, withDefaults, type AnimationDef, type ParamDef } from '@/anim/catalog';
import type { AnimationSpec, NodeId } from '@/core/model';
import { doc, history } from '@/state/editor';
import { addAnimation, beginLiveEdit, endLiveEdit, moveAnimation, playing, removeAnimation, updateAnimation } from '../animation';

const REPEATS: [number, string][] = [[0, 'Forever'], [1, 'Once'], [2, '2 times'], [3, '3 times'], [5, '5 times'], [10, '10 times']];

const round = (v: number, step: number) => {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  return Number(v.toFixed(Math.min(decimals + 1, 4)));
};

/** Slider + number box. Dragging the slider is one undo step. */
function NumberField(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number, live: boolean) => void;
}) {
  const { label, value, min, max, step, unit } = props;
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      <span class="field-control">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={clamp(value)}
          onPointerDown={() => beginLiveEdit(`Change ${label.toLowerCase()}`)}
          onInput={(e) => props.onChange(Number((e.target as HTMLInputElement).value), true)}
          onChange={endLiveEdit}
          onBlur={endLiveEdit}
        />
        <input
          type="number"
          class="field-number"
          min={min}
          max={max}
          step={step}
          value={round(value, step)}
          onChange={(e) => {
            const v = Number((e.target as HTMLInputElement).value);
            if (Number.isFinite(v)) props.onChange(clamp(v), false);
          }}
        />
        {unit && <span class="field-unit">{unit}</span>}
      </span>
    </label>
  );
}

function PathField({ id, value, onChange }: { id: NodeId; value: string; onChange: (d: string) => void }) {
  const paths = [...doc.walk()].filter((n) => n.kind === 'element' && n.tag === 'path' && n.id !== id && n.attrs.d);
  return (
    <div class="field field-column">
      <span class="field-label">Path</span>
      <select
        class="select"
        value=""
        onChange={(e) => {
          const node = doc.get((e.target as HTMLSelectElement).value);
          if (node.kind === 'element' && node.attrs.d) onChange(node.attrs.d);
        }}
        disabled={!paths.length}
      >
        <option value="">{paths.length ? 'Copy the shape of a path…' : 'No other path in the drawing'}</option>
        {paths.map((p) => (
          <option key={p.id} value={p.id}>
            {(p.kind === 'element' && p.attrs.id) || `path ${p.id}`}
          </option>
        ))}
      </select>
      <textarea
        class="path-data"
        rows={3}
        spellcheck={false}
        placeholder="Path data, e.g. M 0 0 C 50 -40 100 40 150 0"
        value={value}
        onChange={(e) => onChange((e.target as HTMLTextAreaElement).value.trim())}
      />
      {!value && <p class="muted small">The element follows this path, its center on the line.</p>}
    </div>
  );
}

function ParamField({ def, pd, spec, nodeId }: { def: AnimationDef; pd: ParamDef; spec: AnimationSpec; nodeId: NodeId }) {
  const params = withDefaults(def, spec.params);
  const set = (value: number | string | boolean, live = false) => {
    if (live) beginLiveEdit(`Change ${pd.label.toLowerCase()}`);
    updateAnimation(nodeId, spec.id, { params: { [pd.key]: value } }, `Change ${pd.label.toLowerCase()}`);
  };
  switch (pd.kind) {
    case 'number':
      return <NumberField label={pd.label} value={params[pd.key] as number} min={pd.min} max={pd.max} step={pd.step} unit={pd.unit} onChange={(v, live) => set(v, live)} />;
    case 'choice':
      return (
        <label class="field">
          <span class="field-label">{pd.label}</span>
          <span class="segmented" role="radiogroup" aria-label={pd.label}>
            {pd.options.map((o) => (
              <button
                key={o.value}
                role="radio"
                aria-checked={params[pd.key] === o.value}
                class={params[pd.key] === o.value ? 'is-on' : ''}
                onClick={() => set(o.value)}
              >
                {o.label}
              </button>
            ))}
          </span>
        </label>
      );
    case 'toggle':
      return (
        <label class="field field-toggle">
          <input type="checkbox" checked={params[pd.key] as boolean} onChange={(e) => set((e.target as HTMLInputElement).checked)} />
          <span>{pd.label}</span>
        </label>
      );
    case 'path':
      return <PathField id={nodeId} value={params[pd.key] as string} onChange={(d) => set(d)} />;
  }
}

function summary(spec: AnimationSpec): string {
  const repeat = spec.repeat ? `${spec.repeat}×` : 'loop';
  const delay = spec.delay ? ` · after ${spec.delay}s` : '';
  return `${spec.duration}s · ${repeat}${delay}`;
}

function AnimationCard({ nodeId, spec, index, count, open, toggle }: { nodeId: NodeId; spec: AnimationSpec; index: number; count: number; open: boolean; toggle: () => void }) {
  const def = animationDef(spec.type);
  const update = (patch: Partial<AnimationSpec>, label: string) => updateAnimation(nodeId, spec.id, patch, label);
  return (
    <div class={`anim-card${open ? ' is-open' : ''}`}>
      <div class="anim-head">
        <button class="anim-title" aria-expanded={open} onClick={toggle}>
          <span class="anim-twisty">{open ? '▾' : '▸'}</span>
          <span class="anim-name">{def?.label ?? spec.type}</span>
          <span class="anim-summary">{summary(spec)}</span>
        </button>
        {count > 1 && (
          <>
            <button class="icon-btn tiny" title="Move up (applied first)" disabled={index === 0} onClick={() => moveAnimation(nodeId, spec.id, -1)}>
              ↑
            </button>
            <button class="icon-btn tiny" title="Move down" disabled={index === count - 1} onClick={() => moveAnimation(nodeId, spec.id, 1)}>
              ↓
            </button>
          </>
        )}
        <button class="icon-btn tiny" title="Remove animation" aria-label={`Remove ${def?.label ?? spec.type}`} onClick={() => removeAnimation(nodeId, spec.id)}>
          ×
        </button>
      </div>
      {open && (
        <div class="anim-body">
          {!def && <p class="muted small">This animation type isn't known to this version. It is kept in the file as it is.</p>}
          {def && (
            <>
              <NumberField
                label="Duration"
                value={spec.duration}
                min={0.1}
                max={30}
                step={0.1}
                unit="s"
                onChange={(v, live) => {
                  if (live) beginLiveEdit('Change duration');
                  update({ duration: Math.max(0.05, v) }, 'Change duration');
                }}
              />
              <NumberField
                label="Delay"
                value={spec.delay ?? 0}
                min={0}
                max={10}
                step={0.1}
                unit="s"
                onChange={(v, live) => {
                  if (live) beginLiveEdit('Change delay');
                  update({ delay: Math.max(0, v) }, 'Change delay');
                }}
              />
              <label class="field">
                <span class="field-label">Repeat</span>
                <select
                  class="select"
                  value={String(spec.repeat ?? 0)}
                  onChange={(e) => update({ repeat: Number((e.target as HTMLSelectElement).value) }, 'Change repeat')}
                >
                  {REPEATS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                  {spec.repeat && !REPEATS.some(([v]) => v === spec.repeat) ? <option value={spec.repeat}>{spec.repeat} times</option> : null}
                </select>
              </label>
              {def.params.map((pd) => (
                <ParamField key={pd.key} def={def} pd={pd} spec={spec} nodeId={nodeId} />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function AddAnimation({ ids, onAdded }: { ids: readonly NodeId[]; onAdded: (animationId: string) => void }) {
  return (
    <select
      class="select add-animation"
      value=""
      aria-label="Add animation"
      onChange={(e) => {
        const select = e.target as HTMLSelectElement;
        const type = select.value;
        select.value = '';
        if (!type) return;
        let last = '';
        history.transact(ids.length > 1 ? `Add animation to ${ids.length} elements` : 'Add animation', () => {
          for (const id of ids) last = addAnimation(id, type).id;
        });
        onAdded(last);
      }}
    >
      <option value="">+ Add animation…</option>
      {GROUPS.map((g) => (
        <optgroup key={g} label={g}>
          {ANIMATIONS.filter((a) => a.group === g).map((a) => (
            <option key={a.type} value={a.type}>
              {a.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export function AnimationSection({ ids }: { ids: readonly NodeId[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (ids.length !== 1) {
    return (
      <section class="section">
        <h3 class="section-title">Animations</h3>
        <AddAnimation ids={ids} onAdded={() => undefined} />
        <p class="muted small">Adds the same animation to each selected element. Select one element to fine-tune it.</p>
      </section>
    );
  }
  const id = ids[0]!;
  const anims = doc.animationsOf(id);
  // Untouched: a single animation starts open. '' = the user closed it.
  const open = openId === null ? (anims.length === 1 ? anims[0]!.id : null) : anims.some((a) => a.id === openId) ? openId : null;
  return (
    <section class="section">
      <h3 class="section-title">
        Animations
        {anims.length > 0 && !playing.value && <span class="muted small"> · press Play to preview</span>}
      </h3>
      {anims.map((a, i) => (
        <AnimationCard key={a.id} nodeId={id} spec={a} index={i} count={anims.length} open={open === a.id} toggle={() => setOpenId(open === a.id ? '' : a.id)} />
      ))}
      <AddAnimation ids={ids} onAdded={setOpenId} />
      {anims.length > 1 && <p class="muted small">Animations stack: the first one wraps the others.</p>}
    </section>
  );
}
