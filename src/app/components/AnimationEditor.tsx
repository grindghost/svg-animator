/** Inspector section: the animations of the selected element, with their settings. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { Section, SegmentedField, SelectField, SliderField, ToggleField } from './Fields';
import { animationDef, ANIMATIONS, GROUPS, usesAnchor, withDefaults, type AnimationDef, type ParamDef } from '@/anim/catalog';
import { ANCHOR_POINTS, anchorOf, editingAnimation, setAnchor } from '@/canvas/anchor';
import type { AnimationSpec, NodeId } from '@/core/model';
import { doc, history } from '@/state/editor';
import { addAnimation, moveAnimation, pickerRequest, playing, previewAnimation, removeAnimation, startPreview, stopPreview, togglePlay, updateAnimation } from '../animation';

const REPEATS: [number, string][] = [[0, 'Forever'], [1, 'Once'], [2, '2 times'], [3, '3 times'], [5, '5 times'], [10, '10 times']];

function PathField({ id, value, onChange }: { id: NodeId; value: string; onChange: (d: string) => void }) {
  const paths = [...doc.walk()].filter((n) => n.kind === 'element' && n.tag === 'path' && n.id !== id && n.attrs.d);
  return (
    <div class="fld">
      <span class="fld-label">Path</span>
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
      <p class="fld-help">{value ? 'The center of the element follows this line.' : 'Paste path data, or copy the shape of a path in the drawing.'}</p>
    </div>
  );
}

function ParamField({ def, pd, spec, nodeId }: { def: AnimationDef; pd: ParamDef; spec: AnimationSpec; nodeId: NodeId }) {
  const params = withDefaults(def, spec.params);
  const set = (value: number | string | boolean) => updateAnimation(nodeId, spec.id, { params: { [pd.key]: value } }, `Change ${pd.label.toLowerCase()}`);
  switch (pd.kind) {
    case 'number':
      return <SliderField label={pd.label} value={params[pd.key] as number} min={pd.min} max={pd.max} step={pd.step} unit={pd.unit} onChange={set} />;
    case 'choice':
      return <SegmentedField label={pd.label} value={params[pd.key] as string} options={pd.options} onChange={set} />;
    case 'toggle':
      return <ToggleField label={pd.label} checked={params[pd.key] as boolean} onChange={set} />;
    case 'path':
      return <PathField id={nodeId} value={params[pd.key] as string} onChange={set} />;
  }
}

const POINT_NAMES = ['Top left', 'Top', 'Top right', 'Left', 'Center', 'Right', 'Bottom left', 'Bottom', 'Bottom right'];

/** The point the animation turns or scales around: 9 presets, or dragged on the canvas. */
function OriginField({ nodeId, spec }: { nodeId: NodeId; spec: AnimationSpec }) {
  const a = anchorOf(spec);
  const on = ANCHOR_POINTS.findIndex((p) => p.x === a.x && p.y === a.y);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div class="fld">
      <span class="fld-label">Origin</span>
      <div class="anchor-field">
        <div class="anchor-grid" role="radiogroup" aria-label="Origin">
          {ANCHOR_POINTS.map((p, i) => (
            <button
              key={i}
              role="radio"
              aria-checked={i === on}
              class={`anchor-pt${i === on ? ' is-on' : ''}`}
              title={POINT_NAMES[i]}
              aria-label={POINT_NAMES[i]}
              onClick={() => setAnchor(nodeId, spec.id, p, 'Change origin')}
            />
          ))}
        </div>
        <div class="anchor-side">
          <span class="anchor-value">{on >= 0 ? POINT_NAMES[on] : `${pct(a.x)} · ${pct(a.y)}`}</span>
          <span>Or drag the target on the canvas.</span>
          {spec.anchor && (
            <button class="btn small btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setAnchor(nodeId, spec.id, undefined, 'Reset origin')}>
              Reset
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function summary(spec: AnimationSpec): string {
  const repeat = spec.repeat ? `${spec.repeat}×` : 'loop';
  const delay = spec.delay ? ` · after ${spec.delay}s` : '';
  return `${spec.duration}s · ${repeat}${delay}`;
}

function AnimationCard({ nodeId, spec, index, count, open, toggle }: { nodeId: NodeId; spec: AnimationSpec; index: number; count: number; open: boolean; toggle: () => void }) {
  const def = animationDef(spec.type);
  const name = def?.label ?? spec.type;
  const update = (patch: Partial<AnimationSpec>, label: string) => updateAnimation(nodeId, spec.id, patch, label);
  return (
    <div class={`anim-card${open ? ' is-open' : ''}`}>
      <div class="anim-head">
        <button class="anim-title" aria-expanded={open} onClick={toggle}>
          <svg class="anim-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M4.5 2.5L8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span class="anim-name">{name}</span>
          <span class="anim-summary">{summary(spec)}</span>
        </button>
        <span class="anim-actions">
          {count > 1 && (
            <>
              <button class="icon-btn tiny" title="Move up (applied first)" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => moveAnimation(nodeId, spec.id, -1)}>
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 9.5v-7M3 5.5l3-3 3 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
              <button class="icon-btn tiny" title="Move down" aria-label={`Move ${name} down`} disabled={index === count - 1} onClick={() => moveAnimation(nodeId, spec.id, 1)}>
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2.5v7M3 6.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
            </>
          )}
          <button class="icon-btn tiny danger" title="Remove animation" aria-label={`Remove ${name}`} onClick={() => removeAnimation(nodeId, spec.id)}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
          </button>
        </span>
      </div>
      {open && (
        <div class="anim-body">
          {!def && <p class="fld-help">This animation type isn't known to this version. It is kept in the file as it is.</p>}
          {def && (
            <>
              <div class="anim-group">
                <span class="anim-group-title">Timing</span>
                <SliderField label="Duration" value={spec.duration} min={0.1} max={10} inputMax={120} step={0.1} unit="s" onChange={(v) => update({ duration: Math.max(0.05, v) }, 'Change duration')} />
                <SliderField label="Delay" value={spec.delay ?? 0} min={0} max={10} inputMax={120} step={0.1} unit="s" onChange={(v) => update({ delay: Math.max(0, v) }, 'Change delay')} />
                <SelectField label="Repeat" value={String(spec.repeat ?? 0)} onChange={(v) => update({ repeat: Number(v) }, 'Change repeat')}>
                  {REPEATS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                  {spec.repeat && !REPEATS.some(([v]) => v === spec.repeat) ? <option value={spec.repeat}>{spec.repeat} times</option> : null}
                </SelectField>
              </div>
              {(def.params.length > 0 || usesAnchor(spec)) && (
                <div class="anim-group">
                  <span class="anim-group-title">Settings</span>
                  {def.params.map((pd) => (
                    <ParamField key={pd.key} def={def} pd={pd} spec={spec} nodeId={nodeId} />
                  ))}
                  {usesAnchor(spec) && <OriginField nodeId={nodeId} spec={spec} />}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** "+ Add animation" button that opens a picker of every animation, by group. Hovering one plays it on the selection. */
function AddAnimation({ ids, onAdded, startOpen = false }: { ids: readonly NodeId[]; onAdded: (animationId: string) => void; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const ref = useRef<HTMLDivElement>(null);
  // Opened on its own (nothing animated yet): leave the keyboard to the canvas.
  const quiet = useRef(startOpen);
  // The context menu's "Add animation…" opens the picker.
  const request = pickerRequest.value;
  useEffect(() => {
    if (!request) return;
    pickerRequest.value = false;
    setOpen(true);
  }, [request]);
  useEffect(() => {
    if (!open) {
      stopPreview();
      return;
    }
    if (quiet.current) quiet.current = false;
    else {
      ref.current?.scrollIntoView({ block: 'nearest' });
      ref.current?.querySelector<HTMLButtonElement>('.anim-pick')?.focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      // Only while the picker has focus: otherwise Escape keeps its canvas meaning.
      if (e.key === 'Escape' && ref.current?.contains(document.activeElement)) {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      stopPreview();
    };
  }, [open]);

  const add = (type: string) => {
    let last = '';
    history.transact(ids.length > 1 ? `Add animation to ${ids.length} elements` : 'Add animation', () => {
      for (const id of ids) last = addAnimation(id, type).id;
    });
    setOpen(false);
    onAdded(last);
  };

  return (
    <div class="anim-add" ref={ref}>
      <button class={`anim-add-btn${open ? ' is-open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span aria-hidden="true">{open ? '×' : '+'}</span> {open ? 'Close' : ids.length > 1 ? `Add animation to ${ids.length} elements` : 'Add animation'}
      </button>
      {open && (
        <div class="anim-picker" role="menu" aria-label="Animations" onMouseLeave={stopPreview}>
          <p class="anim-picker-hint">Hover an animation to try it on the canvas. Click to add it.</p>
          {GROUPS.map((g) => (
            <div key={g} class="anim-picker-group">
              <span class="anim-group-title">{g}</span>
              <div class="anim-picker-grid">
                {ANIMATIONS.filter((a) => a.group === g).map((a) => (
                  <button
                    key={a.type}
                    role="menuitem"
                    class={`anim-pick${previewAnimation.value?.spec.type === a.type ? ' is-trying' : ''}`}
                    onMouseEnter={() => startPreview(ids, a.type)}
                    onClick={() => add(a.type)}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Which card is open: a single animation starts open; '' = the user closed it. */
function openCard(openId: string | null, anims: readonly AnimationSpec[]): string | null {
  if (openId === null) return anims.length === 1 ? anims[0]!.id : null;
  return anims.some((a) => a.id === openId) ? openId : null;
}

export function AnimationSection({ ids }: { ids: readonly NodeId[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  // The open card's origin is drawn on the canvas.
  const single = ids.length === 1 ? ids[0]! : null;
  const shown = single ? openCard(openId, doc.animationsOf(single)) : null;
  useEffect(() => {
    editingAnimation.value = single && shown ? { nodeId: single, animationId: shown } : null;
    return () => {
      editingAnimation.value = null;
    };
  }, [single, shown]);
  if (ids.length !== 1) {
    return (
      <Section title="Animations">
        <AddAnimation ids={ids} onAdded={() => undefined} />
        <p class="fld-help">Adds the same animation to each selected element. Select a single element to fine-tune it.</p>
      </Section>
    );
  }
  const id = ids[0]!;
  const anims = doc.animationsOf(id);
  const open = shown;
  return (
    <Section
      title="Animations"
      hint={anims.length ? String(anims.length) : undefined}
      actions={
        anims.length > 0 && (
          <button class="btn small btn-ghost" onClick={() => togglePlay()}>
            {playing.value ? 'Stop' : 'Preview'}
          </button>
        )
      }
    >
      {anims.length > 0 && (
        <div class="anim-list">
          {anims.map((a, i) => (
            <AnimationCard key={a.id} nodeId={id} spec={a} index={i} count={anims.length} open={open === a.id} toggle={() => setOpenId(open === a.id ? '' : a.id)} />
          ))}
        </div>
      )}
      <AddAnimation key={`${id}:${anims.length === 0}`} ids={ids} onAdded={setOpenId} startOpen={anims.length === 0} />
      {anims.length > 1 && <p class="fld-help">Animations stack: the first one wraps the others.</p>}
    </Section>
  );
}
