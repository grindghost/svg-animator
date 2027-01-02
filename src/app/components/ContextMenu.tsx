/** Right-click menu for the canvas and the layers panel. */
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { ORDER_LABELS, type OrderOp } from '@/core/arrange';
import { contextMenuRequest } from '@/canvas/interaction';
import { doc } from '@/state/editor';
import { selection } from '@/state/selection';
import { allHidden, canUngroup, groupSelection, orderSelection, toggleHiddenSelection, ungroupSelection, zoomToSelection } from '../arrange';
import { deleteSelection, duplicateSelection, menuCopy, menuPaste, selectAll } from '../edit';
import { kbd } from '../keys';
import { zoomActual, zoomFit } from './ZoomControls';
import { AlignButtons, ORDER_KEYS, PathfinderButtons } from './ArrangeButtons';
import { artboardEditing, fitArtboardToContent } from '@/canvas/artboard';
import { clearSelection, keyObject } from '@/state/selection';
import { copiedAnimations, copyAnimations, openAnimationPicker, pasteAnimations } from '../animation';
import { openExport } from '../export';
import { canReleaseClip, clipBlocker, makeClippingMask, releaseClippingMask } from '../clip';

type Entry = { label: string; keys?: string; run: () => void; disabled?: boolean; danger?: boolean } | 'separator' | 'align' | 'pathfinder';

function entries(count: number): Entry[] {
  if (count === 0) {
    return [
      { label: 'Paste', keys: 'mod+v', run: () => void menuPaste() },
      { label: 'Select all', keys: 'mod+a', run: selectAll },
      'separator',
      { label: 'Zoom to fit', keys: 'shift+1', run: zoomFit },
      { label: 'Zoom to 100%', keys: 'shift+0', run: zoomActual },
      'separator',
      { label: 'Resize artboard', run: startArtboardResize },
      { label: 'Fit artboard to content', run: () => void fitArtboardToContent() },
    ];
  }
  const order = (op: OrderOp): Entry => ({ label: ORDER_LABELS[op], keys: ORDER_KEYS[op], run: () => orderSelection(op) });
  return [
    { label: 'Cut', keys: 'mod+x', run: () => void menuCopy(true) },
    { label: 'Copy', keys: 'mod+c', run: () => void menuCopy() },
    { label: 'Paste', keys: 'mod+v', run: () => void menuPaste() },
    { label: 'Duplicate', keys: 'mod+d', run: duplicateSelection },
    'separator',
    ...animationEntries(),
    'separator',
    order('front'),
    order('forward'),
    order('backward'),
    order('back'),
    'separator',
    'align',
    ...(count >= 2 ? (['pathfinder'] as Entry[]) : []),
    'separator',
    { label: 'Group', keys: 'mod+g', run: groupSelection },
    { label: 'Ungroup', keys: 'mod+shift+g', run: ungroupSelection, disabled: !canUngroup() },
    ...(canReleaseClip()
      ? [{ label: 'Release clipping mask', keys: 'mod+alt+7', run: releaseClippingMask } as Entry]
      : count >= 2
        ? [{ label: 'Make clipping mask', keys: 'mod+7', run: makeClippingMask, disabled: !!clipBlocker() } as Entry]
        : []),
    { label: allHidden() ? 'Show' : 'Hide', keys: 'mod+shift+h', run: toggleHiddenSelection },
    { label: 'Zoom to selection', keys: 'shift+2', run: zoomToSelection },
    { label: 'Export selection…', run: () => openExport('selection') },
    'separator',
    { label: 'Delete', keys: 'delete', run: deleteSelection, danger: true },
  ];
}

/** Animation comes first after the clipboard: it is what the app is for. */
function animationEntries(): Entry[] {
  const ids = selection.value.filter((id) => doc.has(id));
  const single = ids.length === 1 ? ids[0]! : null;
  const own = single ? doc.animationsOf(single).length : 0;
  const copied = copiedAnimations.value?.length ?? 0;
  return [
    { label: ids.length > 1 ? `Animate ${ids.length} elements…` : 'Add animation…', run: openAnimationPicker },
    { label: 'Copy animations', run: () => single && copyAnimations(single), disabled: !own },
    {
      label: copied > 1 ? `Paste ${copied} animations` : 'Paste animations',
      run: () => pasteAnimations(ids),
      disabled: !copied,
    },
  ];
}

const close = () => (contextMenuRequest.value = null);

export function startArtboardResize(): void {
  clearSelection();
  artboardEditing.value = true;
}

export function ContextMenu() {
  const request = contextMenuRequest.value;
  const ref = useRef<HTMLDivElement>(null);

  // Keep the menu inside the window.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !request) return;
    const r = el.getBoundingClientRect();
    const x = Math.min(request.x, window.innerWidth - r.width - 8);
    const y = request.y + r.height > window.innerHeight - 8 ? Math.max(8, request.y - r.height) : request.y;
    el.style.left = `${Math.max(8, x)}px`;
    el.style.top = `${y}px`;
    el.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true });
  }, [request]);

  useEffect(() => {
    if (!request) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled]), .button-row button:not([disabled])') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
      next?.focus();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('wheel', close, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('wheel', close);
    };
  }, [request]);

  if (!request || doc.isEmpty) return null;
  const count = selection.value.length;

  return (
    <div
      ref={ref}
      class="context-menu"
      role="menu"
      aria-label={count ? 'Selection actions' : 'Canvas actions'}
      style={{ left: `${request.x}px`, top: `${request.y}px` }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {entries(count).map((entry, i) => {
        if (entry === 'separator') return <div key={i} class="menu-sep" role="separator" />;
        if (entry === 'pathfinder') {
          return (
            <div key={i} class="menu-group">
              <div class="menu-caption">Combine shapes</div>
              <PathfinderButtons after={close} />
            </div>
          );
        }
        if (entry === 'align') {
          return (
            <div key={i} class="menu-group">
              <div class="menu-caption">Align to {keyObject.value ? 'master' : 'artboard'}</div>
              <AlignButtons count={count} after={close} />
            </div>
          );
        }
        return (
          <button
            key={i}
            role="menuitem"
            class={`menu-item${entry.danger ? ' is-danger' : ''}`}
            disabled={entry.disabled}
            onClick={() => {
              close();
              entry.run();
            }}
          >
            <span>{entry.label}</span>
            {entry.keys && <kbd>{kbd(entry.keys)}</kbd>}
          </button>
        );
      })}
    </div>
  );
}
