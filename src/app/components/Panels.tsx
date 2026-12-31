import type { ComponentChildren } from 'preact';
import type { ElementNode, NodeId } from '@/core/model';
import { doc, docVersion, togglePanel } from '@/state/editor';
import { selection } from '@/state/selection';
import { AlignButtons, OrderButtons, PathfinderButtons } from './ArrangeButtons';
import { AnimationSection } from './AnimationEditor';
import { inspectorTab, stopPreview } from '../animation';
import { CodeSection } from './CodeSection';
import { EffectsSection, FillSection, StrokeSection } from './Appearance';
import { keyObject, scope, select } from '@/state/selection';
import { clipOwner, clipShapesOf } from '@/core/clip';
import { canReleaseClip, releaseClippingMask } from '../clip';
import { kbd } from '../keys';
import { animationDef } from '@/anim/catalog';
import type { Rect } from '@/core/geometry';
import { artboardBox } from '@/state/view';
import { fitArtboardToContent, setArtboard } from '@/canvas/artboard';
import { notify } from '@/state/editor';
import { Icon, tagIcon } from './Icon';
import { NumberInput, Section } from './Fields';
import { TransformSection } from './TransformSection';
import { parseRich, plainText } from '@/text/rich';
import { ListSection, ParagraphSection, TextSection } from './TextSections';
import { startArtboardResize } from './ContextMenu';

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
          <Icon name={side === 'left' ? 'panel-left' : 'panel-right'} size={18} />
        </button>
      </header>
      <div class="panel-body">{children}</div>
    </aside>
  );
}

export function label(node: ElementNode): string {
  if (node.attrs.id) return node.attrs.id;
  if (node.tag === 'text') {
    const rich = parseRich(node.attrs['data-sa-text']);
    const text = (rich ? plainText(rich).replace(/\n+/g, ' ') : [...doc.walk(node.id)].map((n) => (n.kind === 'text' ? n.text : '')).join('')).trim();
    if (text) return `“${text.slice(0, 24)}”`;
  }
  return node.tag;
}

/** Design (shape and style) or Animate: animation is the app's purpose, so it gets a tab of its own. */
function InspectorTabs({ ids }: { ids: readonly NodeId[] }) {
  const count = ids.reduce((n, id) => n + doc.animationsOf(id).length, 0);
  const tab = inspectorTab.value;
  const tabs = [
    { value: 'design', label: 'Design' },
    { value: 'animate', label: 'Animate' },
  ] as const;
  return (
    <div class="insp-tabs" role="tablist" aria-label="Inspector">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={tab === t.value}
          class={`insp-tab${tab === t.value ? ' is-on' : ''}${t.value === 'animate' ? ' is-animate' : ''}`}
          onClick={() => {
            stopPreview();
            inspectorTab.value = t.value;
          }}
        >
          {t.value === 'animate' && <Icon name="play" size={12} />}
          {t.label}
          {t.value === 'animate' && count > 0 && <span class="insp-tab-count">{count}</span>}
        </button>
      ))}
    </div>
  );
}

function SelectionHeader({ nodes }: { nodes: ElementNode[] }) {
  const one = nodes.length === 1 ? nodes[0]! : null;
  const title = one ? label(one) : `${nodes.length} elements`;
  const sub = one ? (title === one.tag ? 'element' : one.tag) : [...new Set(nodes.map((n) => n.tag))].join(', ');
  return (
    <div class="insp-head">
      <span class="insp-head-icon" aria-hidden="true">
        <Icon name={one ? tagIcon(one.tag) : 'layers'} size={16} />
      </span>
      <span class="insp-head-text">
        <span class="insp-head-title">{title}</span>
        <span class="insp-head-sub">{sub}</span>
      </span>
    </div>
  );
}

function ArtboardSection() {
  const box = artboardBox();
  const set = (patch: Partial<Rect>) => setArtboard({ ...box, ...patch });
  return (
    <Section title="Artboard">
      <div class="fld-pair">
        <label class="fld">
          <span class="fld-label">Width</span>
          <NumberInput value={box.width} min={1} step={1} label="Artboard width" onCommit={(v) => set({ width: v })} />
        </label>
        <label class="fld">
          <span class="fld-label">Height</span>
          <NumberInput value={box.height} min={1} step={1} label="Artboard height" onCommit={(v) => set({ height: v })} />
        </label>
      </div>
      <div class="btn-pair">
        <button class="btn small btn-outline" onClick={startArtboardResize}>
          Resize on canvas
        </button>
        <button
          class="btn small btn-outline"
          onClick={() => {
            if (!fitArtboardToContent()) notify('Nothing to fit: the drawing is empty.', 'info');
          }}
        >
          Fit to content
        </button>
      </div>
    </Section>
  );
}

export function Inspector() {
  docVersion.value;
  const root = doc.root;
  if (!root) {
    return (
      <Panel side="right" title="Inspector">
        <div class="insp-empty">
          <p>Open an SVG or start from a blank canvas.</p>
          <p class="fld-help">Then select an element to style and animate it.</p>
        </div>
      </Panel>
    );
  }

  const elements = [...doc.walk()].filter((n) => n.kind === 'element').length - 1;
  const animated = doc.animatedNodes().map((id) => ({ node: doc.element(id), anims: doc.animationsOf(id) }));
  const total = animated.reduce((n, a) => n + a.anims.length, 0);
  const selected = selection.value.filter((id) => doc.has(id)).map((id) => doc.element(id));
  const ids = selected.map((n) => n.id);

  if (selected.length) {
    const isTextBox = selected.length === 1 && selected[0]!.tag === 'text';
    // Clip shapes only cut: their paint doesn't show.
    const clipShapes = ids.every((id) => clipOwner(doc, id));
    const clipped = canReleaseClip();
    return (
      <Panel side="right" title="Selection">
        <SelectionHeader nodes={selected} />
        <InspectorTabs ids={ids} />
        {inspectorTab.value === 'animate' ? (
          <AnimationSection key={ids.join(',')} ids={ids} />
        ) : (
          <>
            <TransformSection ids={ids} />
            <Section title="Arrange" class="insp-arrange">
              <div class="arrange-row">
                <span class="fld-label">Align</span>
                <AlignButtons count={selected.length} />
              </div>
              <div class="arrange-row">
                <span class="fld-label">Order</span>
                <OrderButtons count={selected.length} />
              </div>
              {selected.length >= 2 && (
                <div class="arrange-row">
                  <span class="fld-label">Combine</span>
                  <PathfinderButtons />
                </div>
              )}
              {selected.length >= 2 && (
                <p class="fld-help">
                  {keyObject.value
                    ? 'Aligning to the master (thick outline). Click it again to align to the artboard.'
                    : 'Click a selected element again to make it the master: the others align to it.'}
                </p>
              )}
            </Section>
            {clipped && (
              <Section title="Clipping mask">
                <p class="fld-help">
                  {clipShapes
                    ? 'This shape is a clip: only what lies inside it shows. Move, resize or animate it to change what shows.'
                    : 'Only what lies inside the clip shape (dashed) shows. Select the clip shape in the layers to edit it.'}
                </p>
                <div class="button-row">
                  {!clipShapes && selected.length === 1 && (
                    <button class="btn small btn-outline" onClick={() => select(clipShapesOf(doc, ids[0]!).slice(0, 1))}>
                      Edit clip shape
                    </button>
                  )}
                  <button class="btn small btn-outline" title={`Release clipping mask (${kbd('mod+alt+7')})`} onClick={releaseClippingMask}>
                    Release
                  </button>
                </div>
              </Section>
            )}
            {isTextBox ? (
              <>
                <TextSection id={ids[0]!} />
                <ParagraphSection id={ids[0]!} />
                <ListSection id={ids[0]!} />
              </>
            ) : (
              !clipShapes && <FillSection ids={ids} />
            )}
            {!clipShapes && <StrokeSection ids={ids} />}
            {!clipShapes && <EffectsSection ids={ids} />}
          </>
        )}
        <CodeSection ids={ids} />
      </Panel>
    );
  }

  return (
    <Panel side="right" title="Document">
      <ArtboardSection />
      <Section title="Overview">
        <div class="stats">
          <div class="stat">
            <span class="stat-value">{elements}</span>
            <span class="stat-label">{elements === 1 ? 'element' : 'elements'}</span>
          </div>
          <div class="stat">
            <span class="stat-value">{total}</span>
            <span class="stat-label">{total === 1 ? 'animation' : 'animations'}</span>
          </div>
          <div class="stat">
            <span class="stat-value">{doc.destinations.length}</span>
            <span class="stat-label">{doc.destinations.length === 1 ? 'destination' : 'destinations'}</span>
          </div>
        </div>
      </Section>

      <Section title="Animated elements" hint={animated.length ? String(animated.length) : undefined}>
        {animated.length ? (
          <ul class="list">
            {animated.map(({ node, anims }) => (
              <li key={node.id}>
                <button
                  class="list-button"
                  onClick={() => {
                    const parent = node.parent;
                    scope.value = parent && parent !== doc.rootId ? parent : null;
                    select([node.id]);
                    inspectorTab.value = 'animate';
                  }}
                >
                  <span class="list-icon" aria-hidden="true">
                    <Icon name={tagIcon(node.tag)} size={14} />
                  </span>
                  <span class="list-text">
                    <span class="list-main">{label(node)}</span>
                    <span class="list-sub">{anims.map((a) => animationDef(a.type)?.label ?? a.type).join(' · ')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p class="fld-help">Nothing is animated yet. Select an element, then add an animation.</p>
        )}
      </Section>

      {doc.destinations.length > 0 && (
        <Section title="Named destinations" hint={String(doc.destinations.length)}>
          <ul class="list">
            {doc.destinations.map((d) => (
              <li key={d.id} class="list-plain">
                <span class="list-main">{d.name}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Panel>
  );
}
