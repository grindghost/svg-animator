import type { ComponentChildren } from 'preact';

function Panel({ side, title, children }: { side: 'left' | 'right'; title: string; children: ComponentChildren }) {
  return (
    <aside class={`panel panel-${side} floating`} aria-label={title}>
      <h2 class="panel-title">{title}</h2>
      <div class="panel-body">{children}</div>
    </aside>
  );
}

export function LayersPanel() {
  return (
    <Panel side="left" title="Layers">
      <p class="muted">Import an SVG to see its elements here.</p>
    </Panel>
  );
}

export function Inspector() {
  return (
    <Panel side="right" title="Inspector">
      <p class="muted">Select an element to style and animate it.</p>
    </Panel>
  );
}
