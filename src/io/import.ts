/**
 * File → model fragment. Handles plain SVG, v2 SVG (with editor metadata),
 * v1 exported SVG and v1 `.svganim` projects.
 */
import type { AnimationSpec, NamedDestination, NodeId, Subtree } from '@/core/model';
import { normalizeAnimation } from '@/anim/catalog';
import { GENERATED_ID, readV2Metadata, tryJson, type V2Metadata } from './format';
import { referencedIds } from './ids';
import { domToSubtree, parseSvgDocument, SvgParseError } from './parse';
import { looksLikeV1, migrateV1, readV1Store, V1_AUTO_ID, type V1Store } from './v1';

export type ImportFormat = 'svg' | 'v2' | 'v1-svg' | 'v1-project';

export interface ImportResult {
  subtree: Subtree;
  format: ImportFormat;
  warnings: string[];
  /** Content copied from the editor (children in root user space). */
  clipboard: boolean;
  /** Embedded font CSS written by the editor ('' if none). */
  fonts: string;
}

let destSeq = 0;
const newDestinationId = () => `d${Date.now().toString(36)}${(++destSeq).toString(36)}`;

export function importText(text: string, fileName = ''): ImportResult {
  let svgText = text;
  let projectStore: V1Store | null = null;
  let format: ImportFormat = 'svg';

  if (/\.svganim$/i.test(fileName) || text.trimStart().startsWith('{')) {
    const project = tryJson(text) as { metadata?: unknown; svg?: unknown } | undefined;
    if (!project || typeof project.svg !== 'string') throw new SvgParseError('This project file is damaged or not an SVG Animator project.');
    svgText = project.svg;
    projectStore = readV1Store(project.metadata);
    format = 'v1-project';
  }

  const dom = parseSvgDocument(svgText);
  const root = dom.documentElement;
  // Our embedded fonts sit in generated defs (dropped by the parser): read them first.
  const fonts = Array.from(root.querySelectorAll('style[data-sa-fonts]'))
    .map((el) => el.textContent ?? '')
    .join('\n');

  // Find the editor's own metadata among the <metadata> elements.
  let v2: V2Metadata | null = null;
  let embeddedV1: V1Store | null = null;
  for (const el of Array.from(root.querySelectorAll('metadata'))) {
    const json = tryJson(el.textContent ?? '');
    v2 ??= readV2Metadata(json);
    embeddedV1 ??= readV1Store(json);
  }

  const warnings: string[] = [];
  let bySvgId = new Map<string, AnimationSpec[]>();
  let destinations: { svgId: string; name: string; animationId?: string; createdAt: string; id?: string }[] = [];

  if (v2) {
    format = 'v2';
    bySvgId = new Map(Object.entries(v2.animations));
    destinations = v2.destinations.map((d) => ({ ...d, svgId: d.target }));
  } else {
    const store = projectStore ?? embeddedV1;
    if (store || looksLikeV1(root)) {
      if (format === 'svg') format = 'v1-svg';
      const migration = migrateV1(root, store);
      bySvgId = migration.animations;
      destinations = migration.destinations;
      warnings.push(...migration.warnings);
    }
  }

  const parsed = domToSubtree(root);
  warnings.push(...parsed.warnings);
  const subtree = parsed.subtree;

  // Attach animations and destinations to nodes through their SVG id.
  const nodeBySvgId = new Map<string, NodeId>();
  for (const node of subtree.nodes) {
    if (node.kind === 'element' && node.attrs.id) nodeBySvgId.set(node.attrs.id, node.id);
  }
  let lost = 0;
  for (const [svgId, specs] of bySvgId) {
    const nodeId = nodeBySvgId.get(svgId);
    if (!nodeId) {
      lost += specs.length;
      continue;
    }
    subtree.animations[nodeId] = specs.map((s) => normalizeAnimation({ ...s, params: { ...s.params } }));
  }
  if (lost) warnings.push(`${lost} animation${lost > 1 ? 's' : ''} pointed to missing elements and were skipped`);

  subtree.destinations = destinations.flatMap((d): NamedDestination[] => {
    const nodeId = nodeBySvgId.get(d.svgId);
    if (!nodeId) return [];
    return [{ id: d.id ?? newDestinationId(), nodeId, name: d.name, animationId: d.animationId, createdAt: d.createdAt }];
  });

  stripGeneratedIds(subtree, format);
  return { subtree, format, warnings, clipboard: v2?.clipboard === true, fonts };
}

/**
 * Remove ids that only exist because an editor generated them (v1 gave an id
 * to every element; v2 to animated ones), unless something references them.
 */
function stripGeneratedIds(subtree: Subtree, format: ImportFormat): void {
  const pattern = format === 'v2' ? GENERATED_ID : format === 'svg' ? null : V1_AUTO_ID;
  if (!pattern) return;
  const refs = referencedIds(subtree.nodes);
  for (const node of subtree.nodes) {
    if (node.kind !== 'element') continue;
    const id = node.attrs.id;
    if (id && pattern.test(id) && !refs.has(id)) delete node.attrs.id;
  }
}

export async function importFile(file: File): Promise<ImportResult> {
  return importText(await file.text(), file.name);
}
