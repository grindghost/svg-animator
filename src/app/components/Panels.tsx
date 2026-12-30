import type { ComponentChildren } from 'preact';
import type { ElementNode } from '@/core/model';
import { doc, docVersion, togglePanel } from '@/state/editor';
import { selection } from '@/state/selection';
import { AlignButtons, OrderButtons } from './ArrangeButtons';
import { AnimationSection } from './AnimationEditor';
import { AppearanceSection } from './Appearance';
import { scope, select } from '@/state/selection';
import { animationDef } from '@/anim/catalog';

export function Panel({ side, title, children }: { side: 'left' | 'right'; title: string; children: ComponentChildren }) {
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

export function label(node: ElementNode): string {
  if (node.attrs.id) return node.attrs.id;
  if (node.tag === 'text') {
    const text = [...doc.walk(node.id)].map((n) => (n.kind === 'text' ? n.text : '')).join('').trim();
    if (text) return `“${text.slice(0, 24)}”`;
  }
  return node.tag;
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
          <div class="arrange">
            <AlignButtons count={selected.length} />
            <OrderButtons count={selected.length} />
          </div>
        </section>
      )}
      {selected.length > 0 && <AppearanceSection ids={selected.map((n) => n.id)} />}
      {selected.length > 0 && <AnimationSection ids={selected.map((n) => n.id)} />}
      {!selected.length && (
      <>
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
                <button
                  class="list-button"
                  onClick={() => {
                    const parent = node.parent;
                    scope.value = parent && parent !== doc.rootId ? parent : null;
                    select([node.id]);
                  }}
                >
                  <span class="list-main">{label(node)}</span>
                  <span class="muted">{anims.map((a) => `${animationDef(a.type)?.label ?? a.type} ${a.duration}s`).join(', ')}</span>
                </button>
              </li>
            ))}
          </ul>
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
      {!animated.length && <p class="muted small">Select an element, then add an animation from the Inspector.</p>}
      </>
      )}
    </Panel>
  );
}
