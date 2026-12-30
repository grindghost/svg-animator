/** Inspector section: position, size, scale and rotation, typed or scrubbed. */
import { useState } from 'preact/hooks';
import type { NodeId } from '@/core/model';
import type { TransformKey } from '@/core/transform-props';
import { doc, history } from '@/state/editor';
import { SetAttrsCommand } from '@/core/commands';
import { maxRadius, radiusAttrs, readRadius } from '@/core/corner-radius';
import { localBox } from '@/canvas/stage';
import { selectionProps, setSelectionProp } from '../transform';
import { NumberInput, Section, SliderField } from './Fields';

const LinkIcon = ({ on }: { on: boolean }) => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
    {on ? (
      <path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 013.5 3.5l-1 1M9 11.5l-1 1a2.5 2.5 0 01-3.5-3.5l1-1" />
    ) : (
      <path d="M7 4.5l1-1a2.5 2.5 0 013.5 3.5l-1 1M9 11.5l-1 1a2.5 2.5 0 01-3.5-3.5l1-1M3 3l1.5 1.5M13 13l-1.5-1.5" />
    )}
  </svg>
);

const AngleIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M2 10h8M2 10l6-7M5.5 10a3.5 3.5 0 00-1-2.5" />
  </svg>
);

export function TransformSection({ ids }: { ids: readonly NodeId[] }) {
  const [locked, setLocked] = useState(false);
  const read = selectionProps(ids);
  if (!read) return null;
  const p = read.props;
  const set = (key: TransformKey) => (v: number) => setSelectionProp(ids, key, v);

  /** With the ratio locked, a new width or height scales the other along. */
  const setSize = (key: 'width' | 'height') => (v: number) => {
    const other = key === 'width' ? 'height' : 'width';
    const from = p[key];
    if (!locked || from <= 1e-9) return setSelectionProp(ids, key, v);
    const target = (p[other] * v) / from;
    history.transact('Resize', () => {
      setSelectionProp(ids, key, v);
      if (target > 0) setSelectionProp(ids, other, target);
    });
  };

  const setScale = (key: 'scaleX' | 'scaleY') => (v: number) => {
    if (!read.single) return;
    const other = key === 'scaleX' ? 'scaleY' : 'scaleX';
    const from = read.props[key];
    if (!locked || Math.abs(from) < 1e-9) return setSelectionProp(ids, key, v);
    history.transact('Scale', () => {
      setSelectionProp(ids, key, v);
      setSelectionProp(ids, other, (read.props[other] * v) / from);
    });
  };

  return (
    <Section title="Transform">
      <div class="fld">
        <span class="fld-label">Position</span>
        <div class="fld-pair">
          <NumberInput prefix="X" label="X position" value={p.x} step={1} onCommit={set('x')} />
          <NumberInput prefix="Y" label="Y position" value={p.y} step={1} onCommit={set('y')} />
        </div>
      </div>
      <div class="fld">
        <span class="fld-row">
          <span class="fld-label">{read.single ? 'Size and scale' : 'Size'}</span>
          <button
            class={`icon-btn tiny${locked ? ' is-on' : ''}`}
            aria-pressed={locked}
            title={locked ? 'Proportions locked' : 'Lock proportions'}
            aria-label="Lock proportions"
            onClick={() => setLocked(!locked)}
          >
            <LinkIcon on={locked} />
          </button>
        </span>
        <div class="fld-pair">
          <NumberInput prefix="W" label="Width" value={p.width} min={0.01} step={1} onCommit={setSize('width')} />
          <NumberInput prefix="H" label="Height" value={p.height} min={0.01} step={1} onCommit={setSize('height')} />
        </div>
        {read.single && (
          <div class="fld-pair">
            <NumberInput prefix="↔" label="Horizontal scale" value={read.props.scaleX} step={1} unit="%" onCommit={setScale('scaleX')} />
            <NumberInput prefix="↕" label="Vertical scale" value={read.props.scaleY} step={1} unit="%" onCommit={setScale('scaleY')} />
          </div>
        )}
      </div>
      {read.single && (
        <div class="fld">
          <span class="fld-label">Rotation</span>
          <div class="fld-rotation">
            <NumberInput prefix={<AngleIcon />} label="Rotation" value={read.props.rotation} step={1} unit="°" onCommit={set('rotation')} />
            <button class="btn small btn-outline" title="Rotate 90° counter-clockwise" onClick={() => setSelectionProp(ids, 'rotation', read.props.rotation - 90)}>
              ↺ 90°
            </button>
            <button class="btn small btn-outline" title="Rotate 90° clockwise" onClick={() => setSelectionProp(ids, 'rotation', read.props.rotation + 90)}>
              ↻ 90°
            </button>
          </div>
        </div>
      )}
      {ids.length > 0 && ids.every((id) => doc.has(id) && doc.element(id).tag === 'rect') && <CornerRadiusField ids={ids} />}
    </Section>
  );
}

/** Rounded corners of the selected rects (the same as dragging their corner dots on the canvas). */
function CornerRadiusField({ ids }: { ids: readonly NodeId[] }) {
  const rects = ids.flatMap((id) => {
    const box = localBox(id);
    return box ? [{ id, box, r: Math.max(...Object.values(readRadius(doc.element(id).attrs, box))) }] : [];
  });
  if (!rects.length) return null;
  const max = Math.max(...rects.map((x) => maxRadius(x.box)));
  const fmt = (v: number) => String(Math.round(v * 100) / 100);
  const set = (v: number) =>
    history.execute(
      new SetAttrsCommand(doc, new Map(rects.map((x) => [x.id, radiusAttrs(Math.min(maxRadius(x.box), Math.max(0, v)), fmt)])), 'Corner radius'),
    );
  return (
    <SliderField
      label="Corner radius"
      value={Math.round(rects[0]!.r * 100) / 100}
      min={0}
      max={Math.max(1, Math.floor(max * 100) / 100)}
      step={max > 20 ? 1 : 0.1}
      onChange={set}
    />
  );
}
