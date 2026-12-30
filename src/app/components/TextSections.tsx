/**
 * Inspector sections for text boxes: characters (font, size, weight,
 * styles, color), paragraphs (alignment, spacing) and lists. While typing,
 * character styles apply to the selected characters and paragraph settings
 * to the paragraphs under the caret; otherwise to the whole box.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { NodeId } from '@/core/model';
import { docVersion } from '@/state/editor';
import { FONTS, fontStack, hasFace, type FontCategory, type FontEntry } from '@/text/fonts';
import { layoutRich } from '@/text/layout';
import { BULLETS, LINE_HEIGHT, NUMBERINGS, type Align, type ListType, type Numbering, type RunStyle } from '@/text/rich';
import { applyBox, applyParagraph, applyRunStyle, editorTick, textState } from '@/text/session';
import { ColorField } from './Appearance';
import { NumberInput, Section, SegmentedField, SliderField } from './Fields';

/** The shared value of a list, or undefined when they differ. */
function same<T>(values: T[]): T | undefined {
  return values.length && values.every((v) => v === values[0]) ? values[0] : undefined;
}

const WEIGHTS = [
  [100, 'Thin'],
  [200, 'Extra light'],
  [300, 'Light'],
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'Semibold'],
  [700, 'Bold'],
  [800, 'Extra bold'],
  [900, 'Black'],
] as const;

const CATEGORIES: { value: FontCategory | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'sans-serif', label: 'Sans' },
  { value: 'serif', label: 'Serif' },
  { value: 'display', label: 'Display' },
  { value: 'handwriting', label: 'Script' },
  { value: 'monospace', label: 'Mono' },
];

// ---------- Font picker ----------

function FontPicker({ value, onPick }: { value: string | undefined; onPick: (family: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<FontCategory | 'all'>('all');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FONTS.filter((f) => (category === 'all' || f.category === category) && (!q || f.family.toLowerCase().includes(q)));
  }, [query, category]);

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  useEffect(() => setActive(0), [query, category]);

  const pick = (f: FontEntry) => {
    onPick(f.family);
    setOpen(false);
    setQuery('');
  };

  // Show a name in its own font only when that font is already here (no download just to preview).
  const previewFont = (f: FontEntry) => (!f.google || hasFace(f.family, 400, false) ? fontStack(f.family) : undefined);

  return (
    <div class="font-field" ref={root}>
      <button type="button" class="select font-current" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span style={{ fontFamily: value ? previewFont(FONTS.find((f) => f.family === value) ?? { family: value, category: 'sans-serif', google: false }) : undefined }}>
          {value ?? 'Mixed'}
        </span>
      </button>
      {open && (
        <div class="font-picker" role="dialog" aria-label="Fonts">
          <input
            ref={search}
            class="font-search"
            placeholder="Search fonts"
            aria-label="Search fonts"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') setOpen(false);
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive(Math.min(list.length - 1, active + 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive(Math.max(0, active - 1));
              }
              if (e.key === 'Enter' && list[active]) pick(list[active]!);
            }}
          />
          <div class="font-cats" role="tablist">
            {CATEGORIES.map((c) => (
              <button key={c.value} type="button" role="tab" aria-selected={category === c.value} class={category === c.value ? 'is-on' : ''} onClick={() => setCategory(c.value)}>
                {c.label}
              </button>
            ))}
          </div>
          <ul class="font-list" role="listbox" aria-label="Fonts">
            {list.map((f, i) => (
              <li
                key={f.family}
                role="option"
                aria-selected={f.family === value}
                class={`${i === active ? 'is-active' : ''}${f.family === value ? ' is-on' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(f)}
                ref={(el) => {
                  if (i === active) el?.scrollIntoView({ block: 'nearest' });
                }}
              >
                <span style={{ fontFamily: previewFont(f) }}>{f.family}</span>
                <span class="font-tag">{f.google ? 'Google' : 'System'}</span>
              </li>
            ))}
            {!list.length && <li class="font-none">No font matches.</li>}
          </ul>
          <p class="font-note">Google fonts are downloaded from Google when you pick one, then embedded in your exported file. System fonts depend on the viewer's computer.</p>
        </div>
      )}
    </div>
  );
}

// ---------- Characters ----------

function StyleToggle({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: ComponentChildren }) {
  return (
    <button type="button" class={`text-toggle${on ? ' is-on' : ''}`} aria-pressed={on} title={label} aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
}

export function TextSection({ id }: { id: NodeId }) {
  docVersion.value;
  editorTick.value;
  const state = textState(id);
  const ids = [id];
  const s = state.styles;
  const pick = <K extends keyof RunStyle>(k: K) => same(s.map((x) => x[k]));
  const family = pick('fontFamily');
  const size = pick('fontSize');
  const weight = pick('fontWeight');
  const fill = pick('fill');
  const all = (k: 'italic' | 'underline' | 'strike') => s.length > 0 && s.every((x) => x[k]);
  const bold = s.length > 0 && s.every((x) => x.fontWeight >= 600);
  const run = (patch: Partial<RunStyle>, label: string) => void applyRunStyle(ids, patch, label);
  const width = state.rich.width;

  return (
    <Section title="Text" hint={state.partial ? <span class="insp-badge">Selection</span> : undefined}>
      <FontPicker value={family} onPick={(f) => run({ fontFamily: f }, 'Change font')} />
      <div class="fld-pair text-row">
        <select class="select" aria-label="Weight" value={weight ?? ''} onChange={(e) => run({ fontWeight: Number((e.target as HTMLSelectElement).value) }, 'Change weight')}>
          {weight === undefined && <option value="">Mixed</option>}
          {WEIGHTS.map(([w, name]) => (
            <option key={w} value={w}>
              {name}
            </option>
          ))}
        </select>
        <NumberInput label="Font size" prefix="Size" value={size ?? s[0]?.fontSize ?? 16} mixed={size === undefined} min={0.1} max={10000} step={1} onCommit={(v) => run({ fontSize: v }, 'Change font size')} />
      </div>
      <div class="text-toggles">
        <StyleToggle on={bold} label="Bold (⌘B)" onClick={() => run({ fontWeight: bold ? 400 : 700 }, 'Bold')}>
          <b>B</b>
        </StyleToggle>
        <StyleToggle on={all('italic')} label="Italic (⌘I)" onClick={() => run({ italic: !all('italic') }, 'Italic')}>
          <i>I</i>
        </StyleToggle>
        <StyleToggle on={all('underline')} label="Underline (⌘U)" onClick={() => run({ underline: !all('underline') }, 'Underline')}>
          <u>U</u>
        </StyleToggle>
        <StyleToggle on={all('strike')} label="Strikethrough (⌘⇧X)" onClick={() => run({ strike: !all('strike') }, 'Strikethrough')}>
          <s>S</s>
        </StyleToggle>
        <span class="text-toggles-sep" />
        <div class="text-color">
          <ColorField color={fill ?? s[0]?.fill ?? '#000000'} label="Text" onChange={(c) => run({ fill: c }, 'Change text color')} />
        </div>
      </div>
      <SegmentedField
        label="Width"
        value={width === null ? 'auto' : 'fixed'}
        options={[
          { value: 'auto', label: 'Grows with text' },
          { value: 'fixed', label: 'Fixed, wraps' },
        ]}
        onChange={(v) => applyBox(ids, (r) => ({ width: v === 'auto' ? null : Math.max(1, Math.round(layoutRich(r).width)) }), 'Change text width')}
      />
      {width !== null && <NumberInput label="Box width" prefix="W" value={width} min={1} step={1} onCommit={(v) => applyBox(ids, () => ({ width: Math.max(1, v) }), 'Change text width')} />}
      {!state.partial && <p class="fld-help">Select characters while typing to style only them.</p>}
    </Section>
  );
}

// ---------- Paragraphs ----------

const ALIGNS: { value: Align; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
];

export function ParagraphSection({ id }: { id: NodeId }) {
  docVersion.value;
  editorTick.value;
  const state = textState(id);
  const ids = [id];
  const ps = state.paragraphs;
  const align = same(ps.map((p) => p.align ?? 'left')) ?? 'left';
  const lh = same(ps.map((p) => p.lineHeight ?? LINE_HEIGHT));
  const before = same(ps.map((p) => p.spaceBefore ?? 0));
  const after = same(ps.map((p) => p.spaceAfter ?? 0));
  const size = state.rich.base.fontSize;
  const step = size >= 20 ? 1 : 0.5;
  return (
    <Section title="Paragraph">
      <SegmentedField label="Align" value={align} options={ALIGNS} onChange={(v) => applyParagraph(ids, () => ({ align: v === 'left' ? undefined : v }), 'Align text')} />
      <SliderField
        label="Line spacing"
        value={Math.round((lh ?? LINE_HEIGHT) * 100) / 100}
        min={0.8}
        max={3}
        step={0.05}
        unit="×"
        onChange={(v) => applyParagraph(ids, () => ({ lineHeight: Math.abs(v - LINE_HEIGHT) < 1e-9 ? undefined : v }), 'Change line spacing')}
      />
      <div class="fld">
        <span class="fld-label">Space between paragraphs</span>
        <div class="fld-pair">
          <NumberInput label="Space before" prefix="Before" value={before ?? 0} mixed={before === undefined} min={0} step={step} onCommit={(v) => applyParagraph(ids, () => ({ spaceBefore: v || undefined }), 'Change space before')} />
          <NumberInput label="Space after" prefix="After" value={after ?? 0} mixed={after === undefined} min={0} step={step} onCommit={(v) => applyParagraph(ids, () => ({ spaceAfter: v || undefined }), 'Change space after')} />
        </div>
      </div>
    </Section>
  );
}

// ---------- Lists ----------

const LIST_KINDS: { value: 'none' | ListType; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'ul', label: '• Bullets' },
  { value: 'ol', label: '1. Numbers' },
];

export function ListSection({ id }: { id: NodeId }) {
  docVersion.value;
  editorTick.value;
  const state = textState(id);
  const ids = [id];
  const ps = state.paragraphs;
  const kind = same(ps.map((p) => p.list ?? 'none')) ?? 'none';
  const level = same(ps.map((p) => p.level ?? 1)) ?? ps[0]?.level ?? 1;
  const r = state.rich;
  const slot = (level - 1) % Math.max(1, kind === 'ol' ? r.numbering.length : r.bullets.length);
  const bullet = r.bullets[(level - 1) % r.bullets.length] ?? '•';
  const numbering = r.numbering[(level - 1) % r.numbering.length] ?? 'decimal';

  const setLevel = (delta: number) =>
    applyParagraph(ids, (p) => (p.list ? { level: Math.min(5, Math.max(1, (p.level ?? 1) + delta)) } : {}), delta > 0 ? 'Indent list' : 'Outdent list');

  return (
    <Section title="List">
      <SegmentedField
        label="Type"
        value={kind}
        options={LIST_KINDS}
        onChange={(v) => applyParagraph(ids, (p) => (v === 'none' ? { list: undefined, level: undefined } : { list: v, level: p.level ?? 1 }), v === 'none' ? 'Remove list' : 'Make list')}
      />
      {kind !== 'none' && (
        <>
          <div class="fld fld-inline">
            <span class="fld-label">Level</span>
            <div class="list-level">
              <button type="button" class="icon-btn tiny" title="Outdent (⇧Tab)" aria-label="Outdent" disabled={level <= 1} onClick={() => setLevel(-1)}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M6 3h6M6 7h6M6 11h6M4 5L2 7l2 2" /></svg>
              </button>
              <span class="list-level-num">{level}</span>
              <button type="button" class="icon-btn tiny" title="Indent (Tab)" aria-label="Indent" disabled={level >= 5} onClick={() => setLevel(1)}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M6 3h6M6 7h6M6 11h6M2 5l2 2-2 2" /></svg>
              </button>
            </div>
          </div>
          {kind === 'ul' && (
            <div class="fld">
              <span class="fld-label">Bullet{level > 1 ? ` (level ${level})` : ''}</span>
              <div class="bullet-picker" role="radiogroup" aria-label="Bullet">
                {BULLETS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    role="radio"
                    aria-checked={b === bullet}
                    class={b === bullet ? 'is-on' : ''}
                    onClick={() =>
                      applyBox(ids, (cur) => {
                        const bullets = [...cur.bullets];
                        while (bullets.length <= slot) bullets.push(bullets[bullets.length - 1] ?? '•');
                        bullets[slot] = b;
                        return { bullets };
                      }, 'Change bullet')
                    }
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>
          )}
          {kind === 'ol' && (
            <div class="fld fld-inline">
              <span class="fld-label">Numbering{level > 1 ? ` (level ${level})` : ''}</span>
              <select
                class="select"
                value={numbering}
                onChange={(e) =>
                  applyBox(ids, (cur) => {
                    const list = [...cur.numbering];
                    while (list.length <= slot) list.push(list[list.length - 1] ?? 'decimal');
                    list[slot] = (e.target as HTMLSelectElement).value as Numbering;
                    return { numbering: list };
                  }, 'Change numbering')
                }
              >
                {NUMBERINGS.map((n) => (
                  <option key={n.value} value={n.value}>
                    {n.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <SliderField
            label="Indent"
            value={Math.round(r.listIndent * 10) / 10}
            min={0}
            max={Math.max(10, Math.ceil(r.base.fontSize * 5))}
            inputMax={10000}
            step={r.base.fontSize >= 20 ? 1 : 0.5}
            onChange={(v) => applyBox(ids, () => ({ listIndent: v }), 'Change list indent')}
          />
          <p class="fld-help">Tab and ⇧Tab change the level while typing. Enter on an empty item ends the list.</p>
        </>
      )}
    </Section>
  );
}
