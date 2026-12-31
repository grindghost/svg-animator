/**
 * The practice drawing. It lives in the editor's own document model, so what
 * is built here is a real project: same animations, same exported file.
 */
import { signal } from '@preact/signals';
import { createAnimation } from '@/anim/catalog';
import { animatedSvg, hasAnimations } from '@/app/animation';
import type { ElementNode, NodeId } from '@/core/model';
import { importText } from '@/io/import';
import { doc, docVersion } from '@/state/editor';
import { SCENES } from '../art/scenes';

export const sceneId = signal<string>(SCENES[0]!.id);
export const lessonName = signal('cell.svg');
export const picked = signal<NodeId | null>(null);

const NOT_PARTS = new Set(['defs', 'style', 'title', 'desc', 'metadata', 'linearGradient', 'radialGradient', 'clipPath', 'mask', 'filter', 'symbol', 'pattern', 'marker']);
/** Backdrops of our own scenes: part of the picture, not something to animate. */
const BACKDROPS = new Set(['sky', 'ground', 'floor']);

function partsParent(): ElementNode | null {
  let node = doc.root;
  while (node) {
    const kids: ElementNode[] = childElements(node);
    if (kids.length === 1 && kids[0]!.tag === 'g') node = kids[0]!;
    else return node;
  }
  return null;
}

const childElements = (node: ElementNode) =>
  node.children.map((id) => doc.get(id)).filter((n): n is ElementNode => n.kind === 'element' && !NOT_PARTS.has(n.tag));

/** The pieces one can animate: the first level that has more than one. */
export function parts(): ElementNode[] {
  docVersion.value;
  const parent = partsParent();
  return parent ? childElements(parent).filter((n) => !BACKDROPS.has(n.attrs.id ?? '')) : [];
}

/** The piece that contains a clicked node. */
export function partOf(id: NodeId | null): NodeId | null {
  const ids = new Set(parts().map((p) => p.id));
  for (let cur = id; cur; cur = doc.get(cur).parent) if (ids.has(cur)) return cur;
  return null;
}

export function partName(node: ElementNode, i: number): string {
  const id = node.attrs.id;
  if (!id || id.length > 26) return `${node.tag === 'g' ? 'group' : node.tag} ${i + 1}`;
  return id.replace(/[-_]+/g, ' ');
}

export function loadScene(id: string): void {
  const scene = SCENES.find((s) => s.id === id)!;
  open(scene.svg, `${scene.id}.svg`);
  sceneId.value = id;
  picked.value = parts().find((p) => p.attrs.id === scene.first)?.id ?? null;
}

/** Throws SvgParseError when the file can't be read. */
export async function loadFile(file: File): Promise<void> {
  open(await file.text(), file.name);
  sceneId.value = '';
  picked.value = parts()[0]?.id ?? null;
}

function open(text: string, name: string): void {
  const result = importText(text, name);
  doc.load(result.subtree);
  lessonName.value = name.replace(/\.svganim$/i, '.svg');
}

export const moveOf = (id: NodeId | null) => {
  docVersion.value;
  return id && doc.has(id) ? doc.animationsOf(id)[0] : undefined;
};

/** One move per part here; the editor stacks as many as you like. */
export function give(id: NodeId, type: string | null): void {
  doc.setAnimations(id, type ? [createAnimation(type)] : []);
}

export const moving = () => {
  docVersion.value;
  return hasAnimations();
};

export const lessonFile = (metadata = true) => animatedSvg({ metadata, pretty: true });

export function download(): void {
  const url = URL.createObjectURL(new Blob([lessonFile()], { type: 'image/svg+xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = lessonName.value;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
