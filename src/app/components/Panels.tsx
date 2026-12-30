import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { ElementNode, NodeId } from '@/core/model';
import { doc, docVersion, togglePanel } from '@/state/editor';
import { isSelectable, scope, select, selection, selectionSet, toggleSelected } from '@/state/selection';

function Panel({ side, title, children }: { side: 'left' | 'right'; title: string; children: ComponentChildren }) {
  const which = side === 'left' ? 'layers' : 'inspector';
  return (
    <aside class={`panel panel-${side} floating`} aria-label={title}>
      <header class="panel-header">
        <h2 class="panel-title">{title}</h2>
        <button
          class="icon-btn small panel-close"
          title={`Hide panel (${side === 'left' ? '[' : ']'})`}
          aria-label={`Hide ${title} panel`}
          onClick={() => togglePanel(which)}
        >
          {side === 'left' ? '‹' : '›'}
        </button>
      </header>
      <div class="panel-body">{children}</div>
    </aside>
  );
}

/** Elements that are plumbing rather than drawing; listed but dimmed. */
const DEFINITION_TAGS = new Set(['defs', 'style', 'linearGradient', 'radialGradient', 'clipPath', 'mask', 'filter', 'symbol', 'marker', 'pattern', 'title', 'desc']);

function label(node: ElementNode): string {
  if (node.attrs.id) return node.attrs.id;
  if (node.tag === 'text') {
    const text = [...doc.walk(node.id)].map((n) => (n.kind === 'text' ? n.text : '')).join('').trim();
    if (text) return `“${text.slice(0, 24)}”`;
  }
  return node.tag;
}

function LayerRow({ id, depth, collapsed, toggle }: { id: NodeId; depth: number; collapsed: Set<NodeId>; toggle: (id: NodeId) => void }) {
  const node = doc.element(id);
  const kids = node.children.filter((c) => doc.get(c).kind === 'element');
  const isOpen = !collapsed.has(id);
  const animCount = doc.animationsOf(id).length;
  const selectable = isSelectable(id);
  const selected = selectionSet.value.has(id);

  const onClick = (e: MouseEvent) => {
    if (!selectable) return;
    // Selecting from the tree enters the element's parent group, so the canvas agrees.
    const parent = node.parent;
    scope.value = parent && parent !== doc.rootId ? parent : null;
    if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelected(id);
    else select([id]);
  };

  return (
    <li>
      <div
        class={`layer${DEFINITION_TAGS.has(node.tag) ? ' is-definition' : ''}${selected ? ' is-selected' : ''}${selectable ? ' is-selectable' : ''}`}
        style={{ paddingLeft: `${depth * 14 + 4}px` }}
        onClick={onClick}
      >
        {kids.length ? (
          <button
            class="layer-twisty"
            aria-expanded={isOpen}
            aria-label={isOpen ? 'Collapse' : 'Expand'}
            onClick={(e) => {
              e.stopPropagation();
              toggle(id);
            }}
          >
            {isOpen ? '▾' : '▸'}
          </button>
        ) : (
          <span class="layer-twisty" />
        )}
        <span class="layer-tag">{node.tag}</span>
        <span class="layer-name">{label(node) === node.tag ? '' : label(node)}</span>
        {animCount > 0 && (
          <span class="layer-badge" title={`${animCount} animation${animCount > 1 ? 's' : ''}`}>
            {animCount}
          </span>
        )}
      </div>
      {isOpen && kids.length > 0 && (
        <ul>
          {kids.map((c) => (
            <LayerRow key={c} id={c} depth={depth + 1} collapsed={collapsed} toggle={toggle} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function LayersPanel() {
  docVersion.value; // re-render on document changes
  selection.value;
  const [collapsed, setCollapsed] = useState<Set<NodeId>>(new Set());
  const toggle = (id: NodeId) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  };

  return (
    <Panel side="left" title="Layers">
      {doc.rootId ? (
        <ul class="layers">
          <LayerRow id={doc.rootId} depth={0} collapsed={collapsed} toggle={toggle} />
        </ul>
      ) : (
        <p class="muted">Import an SVG to see its elements here.</p>
      )}
    </Panel>
  );
}

export function Inspector() {
  docVersion.value;
  const root = doc.root;
  if (!root) {
    return (
      <Panel side="right" title="Inspector">
        <p class="muted">Select an element to style and animate it.</p>
      </Panel>
    );
  }

  const elements = [...doc.walk()].filter((n) => n.kind === 'element').length;
  const animated = doc.animatedNodes().map((id) => ({ node: doc.element(id), anims: doc.animationsOf(id) }));
  const total = animated.reduce((n, a) => n + a.anims.length, 0);

  const selected = selection.value.filter((id) => doc.has(id)).map((id) => doc.element(id));

  return (
    <Panel side="right" title={selected.length ? 'Selection' : 'Document'}>
      {selected.length > 0 && (
        <section class="section section-first">
          <h3 class="section-title">
            {selected.length === 1 ? `${selected[0]!.tag}${selected[0]!.attrs.id ? ` · ${selected[0]!.attrs.id}` : ''}` : `${selected.length} elements`}
          </h3>
          {selected.length === 1 && selected[0]!.attrs.transform && (
            <p class="muted small mono">{selected[0]!.attrs.transform}</p>
          )}
          <p class="muted small">Styling and animation controls arrive in the next phases.</p>
        </section>
      )}
      <dl class="props">
        <dt>View box</dt>
        <dd>{root.attrs.viewBox ?? '—'}</dd>
        <dt>Elements</dt>
        <dd>{elements}</dd>
        <dt>Animations</dt>
        <dd>{total}</dd>
      </dl>

      {animated.length > 0 && (
        <section class="section">
          <h3 class="section-title">Animated elements</h3>
          <ul class="list">
            {animated.map(({ node, anims }) => (
              <li key={node.id}>
                <span class="list-main">{label(node)}</span>
                <span class="muted">{anims.map((a) => `${a.type} ${a.duration}s`).join(', ')}</span>
              </li>
            ))}
          </ul>
          <p class="muted small">Editing animations arrives with the new animation engine.</p>
        </section>
      )}

      {doc.destinations.length > 0 && (
        <section class="section">
          <h3 class="section-title">Named destinations</h3>
          <ul class="list">
            {doc.destinations.map((d) => (
              <li key={d.id}>
                <span class="list-main">{d.name}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Panel>
  );
}
