/**
 * Layers panel: the element tree, frontmost on top (like design tools).
 * Click, ⌘/Ctrl-click and Shift-click to select, double-click to rename,
 * drag to reorder or move into a group, right-click for the context menu.
 */
import { Icon, tagIcon } from './Icon';
import { useEffect, useRef, useState } from 'preact/hooks';
import { isHidden, renameElement } from '@/core/arrange';
import type { ElementNode, NodeId } from '@/core/model';
import { contextMenuRequest } from '@/canvas/interaction';
import { doc, docVersion, notify } from '@/state/editor';
import { isSelectable, scope, select, selection, selectionSet, toggleSelected } from '@/state/selection';
import { arrangeContext, moveLayers } from '../arrange';
import { toggleHidden } from '@/core/arrange';
import { Panel, label } from './Panels';

/** Plumbing elements: listed dimmed, folded by default. */
const DEFINITION_TAGS = new Set(['defs', 'style', 'linearGradient', 'radialGradient', 'clipPath', 'mask', 'filter', 'symbol', 'marker', 'pattern', 'title', 'desc', 'metadata']);
const CONTAINERS = new Set(['svg', 'g', 'a', 'switch']);

interface Row {
  id: NodeId;
  depth: number;
  hasKids: boolean;
  open: boolean;
}

type DropPos = 'above' | 'below' | 'inside';

const elementKids = (node: ElementNode) => node.children.filter((c) => doc.get(c).kind === 'element');

/** `toggled` flips the default: open for drawings, folded for definitions. */
const isOpen = (id: NodeId, toggled: ReadonlySet<NodeId>) => DEFINITION_TAGS.has(doc.element(id).tag) === toggled.has(id);

function buildRows(toggled: ReadonlySet<NodeId>): Row[] {
  const rows: Row[] = [];
  const visit = (id: NodeId, depth: number) => {
    // A text's tspans are part of the text, not layers of their own.
    const el = doc.element(id);
    const kids = el.tag === 'text' ? [] : elementKids(el);
    const open = isOpen(id, toggled);
    rows.push({ id, depth, hasKids: kids.length > 0, open });
    if (open) for (let i = kids.length - 1; i >= 0; i--) visit(kids[i]!, depth + 1);
  };
  if (doc.rootId) visit(doc.rootId, 0);
  return rows;
}

const canHoldChildren = (id: NodeId) => (id === doc.rootId || isSelectable(id)) && CONTAINERS.has(doc.element(id).tag);

/** Where a drop at `pos` of row `id` puts the dragged layers, or null if it can't. */
function dropTarget(id: NodeId, pos: DropPos, dragged: readonly NodeId[], row: Row): { parent: NodeId; anchor: NodeId | null } | null {
  if (dragged.some((d) => doc.contains(d, id))) return null;
  if (pos === 'inside' || (pos === 'below' && row.open && row.hasKids && canHoldChildren(id))) {
    return canHoldChildren(id) ? { parent: id, anchor: null } : null;
  }
  if (!isSelectable(id)) return null;
  const parent = doc.get(id).parent!;
  if (!canHoldChildren(parent)) return null;
  // The list shows the front on top: "above" = drawn after it in the file.
  if (pos === 'below') return { parent, anchor: id };
  const siblings = doc.element(parent).children;
  return { parent, anchor: siblings[siblings.indexOf(id) + 1] ?? null };
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
      {off ? <path d="M2.5 2.5l11 11" /> : <circle cx="8" cy="8" r="2" />}
    </svg>
  );
}

function RenameInput({ id, done }: { id: NodeId; done: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const cancel = () => {
    finished.current = true;
    done();
  };
  const commit = () => {
    // Enter commits, then the input unmounts and blurs: only the first counts.
    if (finished.current) return;
    finished.current = true;
    const error = renameElement(arrangeContext, id, ref.current?.value ?? '');
    if (error) notify(error, 'error');
    done();
  };
  return (
    <input
      ref={ref}
      class="layer-rename"
      defaultValue={doc.element(id).attrs.id ?? ''}
      placeholder={doc.element(id).tag}
      aria-label="Layer name (SVG id)"
      spellcheck={false}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') cancel();
      }}
      onBlur={commit}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

export function LayersPanel() {
  docVersion.value; // re-render on document changes
  const sel = selectionSet.value;
  const [toggled, setToggled] = useState<Set<NodeId>>(new Set());
  const [renaming, setRenaming] = useState<NodeId | null>(null);
  const [drop, setDrop] = useState<{ id: NodeId; pos: DropPos } | null>(null);
  const anchor = useRef<NodeId | null>(null);
  const dragged = useRef<NodeId[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  const rows = doc.rootId ? buildRows(toggled) : [];

  // Selection made on the canvas: unfold its groups and scroll it into view.
  const selKey = selection.value.join(',');
  useEffect(() => {
    const ids = selection.value.filter((id) => doc.has(id));
    if (!ids.length) return;
    const next = new Set(toggled);
    for (const id of ids) {
      for (let cur = doc.get(id).parent; cur; cur = doc.get(cur).parent) {
        if (isOpen(cur, next)) continue;
        if (next.has(cur)) next.delete(cur);
        else next.add(cur);
      }
    }
    if (next.size !== toggled.size || [...next].some((id) => !toggled.has(id))) setToggled(next);
    requestAnimationFrame(() => {
      listRef.current?.querySelector(`[data-id="${ids[ids.length - 1]}"]`)?.scrollIntoView({ block: 'nearest' });
    });
  }, [selKey]);

  const toggleOpen = (id: NodeId) => {
    const next = new Set(toggled);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setToggled(next);
  };

  /** Keep the canvas inside the group that holds the clicked layer. */
  const scopeFor = (id: NodeId) => {
    const parent = doc.get(id).parent;
    scope.value = parent && parent !== doc.rootId ? parent : null;
  };

  const onRowClick = (e: MouseEvent, id: NodeId) => {
    if (!isSelectable(id)) return;
    scopeFor(id);
    if (e.shiftKey && anchor.current && doc.has(anchor.current)) {
      const order = rows.map((r) => r.id);
      const [a, b] = [order.indexOf(anchor.current), order.indexOf(id)].sort((x, y) => x - y);
      if (a! >= 0) {
        // A group and its own children can't be selected together: keep the outermost.
        const inRange = order.slice(a, b! + 1).filter(isSelectable);
        const range = inRange.filter((id) => !inRange.some((other) => other !== id && doc.contains(other, id)));
        select(e.metaKey || e.ctrlKey ? [...selection.value, ...range] : range);
        return;
      }
    }
    anchor.current = id;
    if (e.metaKey || e.ctrlKey) toggleSelected(id);
    else select([id]);
  };

  const onRowContextMenu = (e: MouseEvent, id: NodeId) => {
    e.preventDefault();
    if (isSelectable(id) && !sel.has(id)) {
      scopeFor(id);
      anchor.current = id;
      select([id]);
    }
    contextMenuRequest.value = { x: e.clientX, y: e.clientY, source: 'layers' };
  };

  const positionIn = (e: DragEvent, row: Row): DropPos => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const f = (e.clientY - r.top) / r.height;
    if (canHoldChildren(row.id) && f > 0.25 && f < 0.75) return 'inside';
    return f < 0.5 ? 'above' : 'below';
  };

  const rowById = new Map(rows.map((r) => [r.id, r]));

  return (
    <Panel side="left" title="Layers">
      {rows.length ? (
        <div
          ref={listRef}
          class="layers"
          role="tree"
          aria-multiselectable="true"
          onDragLeave={(e) => {
            if (!listRef.current?.contains(e.relatedTarget as Node)) setDrop(null);
          }}
        >
          {rows.map((row) => {
            const node = doc.element(row.id);
            const selectable = isSelectable(row.id);
            const hidden = selectable && isHidden(doc, row.id);
            const name = label(node);
            const dropClass = drop?.id === row.id ? ` drop-${drop.pos}` : '';
            const anims = doc.animationsOf(row.id).length;
            return (
              <div
                key={row.id}
                data-id={row.id}
                role="treeitem"
                aria-level={row.depth + 1}
                aria-selected={sel.has(row.id)}
                aria-expanded={row.hasKids ? row.open : undefined}
                class={`layer${DEFINITION_TAGS.has(node.tag) ? ' is-definition' : ''}${sel.has(row.id) ? ' is-selected' : ''}${selectable ? ' is-selectable' : ''}${hidden ? ' is-hidden' : ''}${dropClass}`}
                style={{ paddingLeft: `${row.depth * 14 + 4}px` }}
                draggable={selectable && renaming !== row.id}
                onClick={(e) => onRowClick(e, row.id)}
                onDblClick={() => selectable && setRenaming(row.id)}
                onContextMenu={(e) => onRowContextMenu(e, row.id)}
                onDragStart={(e) => {
                  const ids = sel.has(row.id) ? [...selection.value] : [row.id];
                  if (!sel.has(row.id)) {
                    scopeFor(row.id);
                    select([row.id]);
                  }
                  dragged.current = ids;
                  e.dataTransfer?.setData('application/x-svg-animator-layers', ids.join(','));
                  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  if (!dragged.current.length) return;
                  const pos = positionIn(e, row);
                  if (!dropTarget(row.id, pos, dragged.current, row)) {
                    if (drop) setDrop(null);
                    return;
                  }
                  e.preventDefault();
                  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                  if (drop?.id !== row.id || drop.pos !== pos) setDrop({ id: row.id, pos });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const target = drop && rowById.get(drop.id) ? dropTarget(drop.id, drop.pos, dragged.current, rowById.get(drop.id)!) : null;
                  setDrop(null);
                  if (target) moveLayers(dragged.current, target.parent, target.anchor);
                  dragged.current = [];
                }}
                onDragEnd={() => {
                  dragged.current = [];
                  setDrop(null);
                }}
              >
                {row.hasKids ? (
                  <button
                    class="layer-twisty"
                    aria-label={row.open ? 'Collapse' : 'Expand'}
                    tabIndex={-1}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleOpen(row.id);
                    }}
                  >
                    {row.open ? '▾' : '▸'}
                  </button>
                ) : (
                  <span class="layer-twisty" />
                )}
                <span class="layer-icon" aria-hidden="true">
                  <Icon name={tagIcon(node.tag)} size={14} />
                </span>
                <span class="layer-tag">{node.tag}</span>
                {renaming === row.id ? (
                  <RenameInput id={row.id} done={() => setRenaming(null)} />
                ) : (
                  <span class="layer-name">{name === node.tag ? '' : name}</span>
                )}
                {anims > 0 && (
                  <span class="layer-badge" title={`${anims} animation${anims > 1 ? 's' : ''}`}>
                    {anims}
                  </span>
                )}
                {selectable && (
                  <button
                    class={`layer-eye${hidden ? ' is-on' : ''}`}
                    title={hidden ? 'Show' : 'Hide'}
                    aria-label={hidden ? 'Show layer' : 'Hide layer'}
                    tabIndex={-1}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleHidden(arrangeContext, sel.has(row.id) ? [...selection.value] : [row.id]);
                    }}
                  >
                    <EyeIcon off={hidden} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p class="muted">Import an SVG to see its elements here.</p>
      )}
    </Panel>
  );
}
