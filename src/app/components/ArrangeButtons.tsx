/** Align / distribute / stacking buttons, shared by the context menu and the inspector. */
import type { JSX } from 'preact';
import type { OrderOp } from '@/core/arrange';
import { ALIGN_LABELS, type AlignMode } from '@/canvas/align';
import { alignSelection, distributeSelection, orderSelection } from '../arrange';
import { kbd } from '../keys';

const S = (d: string) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

const ALIGN_ICONS: Record<AlignMode, JSX.Element> = {
  left: S('M2 1.5v13M4.5 4h8v2.5h-8zM4.5 9.5h5V12h-5z'),
  hcenter: S('M8 1.5v13M3.5 4h9v2.5h-9zM5 9.5h6V12H5z'),
  right: S('M14 1.5v13M3.5 4h8v2.5h-8zM6.5 9.5h5V12h-5z'),
  top: S('M1.5 2h13M4 4.5v8h2.5v-8zM9.5 4.5v5H12v-5z'),
  vcenter: S('M1.5 8h13M4 3.5v9h2.5v-9zM9.5 5v6H12V5z'),
  bottom: S('M1.5 14h13M4 3.5v8h2.5v-8zM9.5 6.5v5H12v-5z'),
};
const ALIGN_KEYS: Record<AlignMode, string> = { left: 'alt+a', hcenter: 'alt+h', right: 'alt+d', top: 'alt+w', vcenter: 'alt+v', bottom: 'alt+s' };

const DIST_X = S('M2 2v12M14 2v12M6.5 5h3v6h-3z');
const DIST_Y = S('M2 2h12M2 14h12M5 6.5h6v3H5z');

export const ORDER_KEYS: Record<OrderOp, string> = { front: 'mod+shift+]', forward: 'mod+]', backward: 'mod+[', back: 'mod+shift+[' };
const ORDER_ICONS: Record<OrderOp, JSX.Element> = {
  front: S('M8 13V3M4 7l4-4 4 4M3 1.5h10'),
  forward: S('M8 13V4M4.5 7.5 8 4l3.5 3.5'),
  backward: S('M8 3v9M4.5 8.5 8 12l3.5-3.5'),
  back: S('M8 3v10M4 9l4 4 4-4M3 14.5h10'),
};
const ORDER_TITLES: Record<OrderOp, string> = { front: 'Bring to front', forward: 'Bring forward', backward: 'Send backward', back: 'Send to back' };

function IconButton({ title, onClick, disabled, children }: { title: string; onClick: () => void; disabled?: boolean; children: JSX.Element }) {
  return (
    <button class="icon-btn small" title={title} aria-label={title} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export function AlignButtons({ count, after }: { count: number; after?: () => void }) {
  const run = (fn: () => void) => () => {
    fn();
    after?.();
  };
  const target = count === 1 ? ' to artboard' : '';
  return (
    <div class="button-row" role="group" aria-label="Align">
      {(Object.keys(ALIGN_ICONS) as AlignMode[]).map((mode) => (
        <IconButton key={mode} title={`${ALIGN_LABELS[mode]}${target} (${kbd(ALIGN_KEYS[mode])})`} disabled={count === 0} onClick={run(() => alignSelection(mode))}>
          {ALIGN_ICONS[mode]}
        </IconButton>
      ))}
      <span class="button-row-sep" />
      <IconButton title="Distribute horizontally (3 or more)" disabled={count < 3} onClick={run(() => distributeSelection('x'))}>
        {DIST_X}
      </IconButton>
      <IconButton title="Distribute vertically (3 or more)" disabled={count < 3} onClick={run(() => distributeSelection('y'))}>
        {DIST_Y}
      </IconButton>
    </div>
  );
}

export function OrderButtons({ count }: { count: number }) {
  return (
    <div class="button-row" role="group" aria-label="Stacking order">
      {(Object.keys(ORDER_ICONS) as OrderOp[]).map((op) => (
        <IconButton key={op} title={`${ORDER_TITLES[op]} (${kbd(ORDER_KEYS[op])})`} disabled={count === 0} onClick={() => orderSelection(op)}>
          {ORDER_ICONS[op]}
        </IconButton>
      ))}
    </div>
  );
}
