/** Align / distribute / stacking buttons, shared by the context menu and the inspector. */
import type { JSX } from 'preact';
import type { OrderOp } from '@/core/arrange';
import { ALIGN_LABELS, type AlignMode } from '@/canvas/align';
import { alignSelection, distributeSelection, orderSelection } from '../arrange';
import { kbd } from '../keys';
import { keyObject } from '@/state/selection';
import type { BooleanOp } from '@/core/boolean';
import { BOOLEAN_LABELS, pathfinder, pathfinderBlocker, pathfinderBusy } from '../pathfinder';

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
  const target = keyObject.value ? ' to master' : ' to artboard';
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

/** Two overlapping squares, outlined, with the part each operation keeps filled. */
const B = (keep: string, evenOdd = false) => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M2 2h8v8H2zM6 6h8v8H6z" fill="none" stroke="currentColor" stroke-width="1" opacity=".45" />
    <path d={keep} fill="currentColor" fill-rule={evenOdd ? 'evenodd' : undefined} />
  </svg>
);

const BOOLEAN_ICONS: Record<BooleanOp, JSX.Element> = {
  unite: B('M2 2h8v4h4v8H6v-4H2z'),
  subtract: B('M2 2h8v4H6v4H2z'),
  intersect: B('M6 6h4v4H6z'),
  exclude: B('M2 2h8v8H2zM6 6h8v8H6z', true),
};

const BOOLEAN_HINTS: Record<BooleanOp, string> = {
  unite: 'merge the shapes into one',
  subtract: 'cut the front shapes out of the back one',
  intersect: 'keep only where the shapes overlap',
  exclude: 'keep only where they don’t overlap',
};

/** Unite, subtract, intersect and exclude the selected shapes. */
export function PathfinderButtons({ after }: { after?: () => void }) {
  const blocker = pathfinderBlocker();
  const busy = pathfinderBusy.value;
  return (
    <div class="button-row" role="group" aria-label="Combine shapes">
      {(Object.keys(BOOLEAN_ICONS) as BooleanOp[]).map((op) => (
        <IconButton
          key={op}
          title={blocker ?? `${BOOLEAN_LABELS[op]}: ${keyObject.value && op === 'subtract' ? 'cut the others out of the master' : BOOLEAN_HINTS[op]}`}
          disabled={!!blocker || busy}
          onClick={() => {
            void pathfinder(op);
            after?.();
          }}
        >
          {BOOLEAN_ICONS[op]}
        </IconButton>
      ))}
    </div>
  );
}
