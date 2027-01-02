import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ANIMATIONS, GROUPS, animationDef } from '@/anim/catalog';
import { thumbMarkup } from '@/app/components/AnimationThumb';
import { playbackSvg } from '@/app/animation';
import { attachStage, nodeAtEvent, getRenderer } from '@/canvas/stage';
import type { NodeId } from '@/core/model';
import { SvgRenderer } from '@/render/renderer';
import { doc, docVersion } from '@/state/editor';
import { SCENES } from '../art/scenes';
import { openInEditor, pickFile } from '../handoff';
import { Stretch } from '../Mark';
import { mode } from '../motion';
import { give, lessonFile, lessonName, loadFile, loadScene, moveOf, partName, partOf, parts, picked, sceneId, moving, download } from './lesson';

/** Moves that need more than one click to make sense stay in the editor. */
const LATER = new Set(['offset-path', 'stroke-dash', 'scroll-vertical']);
const MOVES = ANIMATIONS.filter((a) => !LATER.has(a.type));
const TEAM = { Emphasis: 'red', Motion: 'blue', Effects: 'green' } as const;

const STAGE_CSS = `
  :host { display: block; position: absolute; inset: 0; }
  div { position: absolute; inset: 0; }
  svg { display: block; width: 100%; height: 100%; overflow: hidden; }
  .edit.is-under { opacity: 0; }
  .play { pointer-events: none; }
  .edit * { cursor: pointer; }
`;

export function Practice({ onError }: { onError: (m: string) => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const layers = useRef<{ edit: HTMLElement; play: HTMLElement } | null>(null);
  const [hover, setHover] = useState<NodeId | null>(null);
  const [, resized] = useState(0);

  useEffect(() => {
    const host = hostRef.current!;
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    // A constructed sheet: the security policy refuses <style> elements.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STAGE_CSS);
    shadow.adoptedStyleSheets = [sheet];
    shadow.replaceChildren();
    // The playing copy comes first: shared ids (gradients, clips) resolve to it.
    const play = document.createElement('div');
    play.className = 'play';
    const edit = document.createElement('div');
    edit.className = 'edit';
    shadow.append(play, edit);
    layers.current = { edit, play };
    const renderer = new SvgRenderer(doc, edit);
    attachStage(renderer, boardRef.current);
    if (doc.isEmpty) loadScene(SCENES[0]!.id);
    else docVersion.value++;
    const ro = new ResizeObserver(() => resized((n) => n + 1));
    ro.observe(host);
    return () => {
      ro.disconnect();
      attachStage(null, null);
      renderer.dispose();
    };
  }, []);

  const version = docVersion.value;
  const frozen = mode.value === 'still';
  const plays = moving();
  useEffect(() => {
    const l = layers.current;
    if (!l) return;
    l.play.innerHTML = plays ? playbackSvg() : '';
    l.edit.classList.toggle('is-under', plays);
    const svg = l.play.querySelector('svg');
    // Measured at once: Chrome skips the first repetition of a drawing it has not laid out yet.
    svg?.getBoundingClientRect();
    if (frozen) svg?.pauseAnimations();
  }, [version, frozen, plays]);

  const list = parts();
  const current = picked.value;
  const spec = moveOf(current);
  const artboard = doc.root?.attrs.viewBox?.split(/[\s,]+/).map(Number) ?? [0, 0, 4, 3];
  const ratio = (artboard[2] || 4) / (artboard[3] || 3);

  const bring = (files: Iterable<File>) => {
    const file = [...files][0];
    if (file) loadFile(file).catch((e) => onError(e instanceof Error ? e.message : 'This file could not be read.'));
  };

  return (
    <section class="practice" id="practice" aria-labelledby="practice-title">
      <header class="practice-head">
        <h2 id="practice-title" class="h-floor">Try one&nbsp;rep.</h2>
        <p class="lead">Click a part of the drawing, then give it a move. That is the whole method: no timeline, no keyframes.</p>
      </header>

      <div class="court">
        <div class="court-top">
          <div class="scene-tabs" role="group" aria-label="Practice drawing">
            {SCENES.map((s) => (
              <button key={s.id} aria-pressed={sceneId.value === s.id} onClick={() => loadScene(s.id)}>
                <Stretch>{s.label}</Stretch>
              </button>
            ))}
            <button aria-pressed={sceneId.value === ''} onClick={() => pickFile(bring)}>
              <Stretch>Your own SVG</Stretch>
            </button>
          </div>
        </div>

        <div class="board-col">
          <div ref={boardRef} class="board" style={{ aspectRatio: `${Math.max(0.8, Math.min(2.2, ratio))}` }}>
            <div
              ref={hostRef}
              class="board-stage"
              onClick={(e) => {
                const part = partOf(nodeAtEvent(e));
                if (part) picked.value = part;
              }}
              onPointerMove={(e) => setHover(partOf(nodeAtEvent(e)))}
              onPointerLeave={() => setHover(null)}
            />
            <Outline id={hover !== current ? hover : null} board={boardRef.current} kind="hover" />
            <Outline id={current} board={boardRef.current} kind="picked" />
          </div>
          <div class="parts" role="group" aria-label="Parts of the drawing">
            {list.slice(0, 12).map((p, i) => {
              const has = moveOf(p.id);
              const def = has && animationDef(has.type);
              return (
                <button key={p.id} class={`part${def ? ` is-${TEAM[def.group]}` : ''}`} aria-pressed={p.id === current} onClick={() => (picked.value = p.id)}>
                  {partName(p, i)}
                  {def && <span class="part-move">{def.label}</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div class="moves" role="group" aria-label="Moves">
          {GROUPS.map((g) => (
            <div class={`moves-team is-${TEAM[g]}`} key={g}>
              <h3>{g}</h3>
              <div class="moves-grid">
                {MOVES.filter((m) => m.group === g).map((m) => (
                  <MoveButton key={m.type} type={m.type} label={m.label} on={spec?.type === m.type} disabled={!current} onPick={() => current && give(current, spec?.type === m.type ? null : m.type)} />
                ))}
              </div>
            </div>
          ))}
        </div>

        <div class="court-foot">
          <button class="paint-btn is-light" disabled={!plays} onClick={download}>
            <Stretch>Download the SVG</Stretch>
          </button>
          <button
            class="paint-btn is-ghost"
            onClick={() => {
              const error = openInEditor(lessonName.value, lessonFile());
              if (error) onError(error);
            }}
          >
            <Stretch>Keep going in the editor</Stretch>
          </button>
        </div>
      </div>
    </section>
  );
}

/** Dashed frame around a part, measured on the drawing at rest. */
function Outline({ id, board, kind }: { id: NodeId | null; board: HTMLElement | null; kind: 'hover' | 'picked' }) {
  const el = id ? getRenderer()?.domOf(id) : null;
  if (!board || !(el instanceof SVGGraphicsElement)) return null;
  const b = board.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const pad = 7;
  return (
    <div
      class={`outline is-${kind}`}
      style={{ left: `${r.left - b.left - pad}px`, top: `${r.top - b.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` }}
    />
  );
}

function MoveButton({ type, label, on, disabled, onPick }: { type: string; label: string; on: boolean; disabled: boolean; onPick: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [hot, setHot] = useState(false);
  const html = useMemo(() => thumbMarkup(type, {}, animationDef(type)!.duration), [type]);
  const live = (hot || on) && mode.value !== 'still';
  useEffect(() => {
    const svg = ref.current?.querySelector('svg');
    if (live) svg?.unpauseAnimations();
    else {
      svg?.pauseAnimations();
      svg?.setCurrentTime(0);
    }
  }, [live]);
  return (
    <button class="move" aria-pressed={on} disabled={disabled} onClick={onPick} onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)} onFocus={() => setHot(true)} onBlur={() => setHot(false)}>
      <span ref={ref} class="move-dot" dangerouslySetInnerHTML={{ __html: html }} />
      {label}
    </button>
  );
}
