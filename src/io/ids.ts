/**
 * SVG `id` attribute bookkeeping: which ids are referenced, and renaming ids
 * so a pasted or imported piece doesn't clash with the document.
 */
import type { ElementNode, SvgNode, Subtree } from '@/core/model';

const REF_ATTRS = new Set(['href', 'xlink:href']);
/** SMIL timing attributes reference ids as `id.event` / `id.begin+1s`. */
const TIMING_ATTRS = new Set(['begin', 'end']);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every id that some attribute or style text points at. */
export function referencedIds(nodes: Iterable<SvgNode>): Set<string> {
  const refs = new Set<string>();
  const scan = (text: string) => {
    for (const m of text.matchAll(/url\(\s*['"]?#([^'")\s]+)/g)) refs.add(m[1]!);
  };
  for (const node of nodes) {
    if (node.kind === 'text') {
      scan(node.text);
      for (const m of node.text.matchAll(/#([A-Za-z_][\w-]*)/g)) refs.add(m[1]!); // CSS #id selectors
      continue;
    }
    for (const [key, value] of Object.entries(node.attrs)) {
      if (REF_ATTRS.has(key) && value.startsWith('#')) refs.add(value.slice(1));
      else if (TIMING_ATTRS.has(key)) {
        for (const m of value.matchAll(/([A-Za-z_][\w-]*)\.(?:begin|end|click|repeat|mouse\w+)/g)) refs.add(m[1]!);
      } else scan(value);
    }
  }
  return refs;
}

/** Rename ids in place and rewrite every reference to them. */
export function renameIds(nodes: SvgNode[], renames: Map<string, string>): void {
  if (renames.size === 0) return;
  const alternation = [...renames.keys()].map(escapeRe).join('|');
  const urlRe = new RegExp(`(url\\(\\s*['"]?#)(${alternation})(?=['")\\s])`, 'g');
  const selectorRe = new RegExp(`#(${alternation})(?![\\w-])`, 'g');
  const timingRe = new RegExp(`(^|[\\s;])(${alternation})(?=\\.)`, 'g');

  const rewriteUrls = (text: string) => text.replace(urlRe, (_, pre: string, id: string) => pre + renames.get(id));

  for (const node of nodes) {
    if (node.kind === 'text') {
      node.text = rewriteUrls(node.text).replace(selectorRe, (_, id: string) => `#${renames.get(id)}`);
      continue;
    }
    for (const [key, value] of Object.entries(node.attrs)) {
      if (key === 'id') {
        node.attrs.id = renames.get(value) ?? value;
      } else if (REF_ATTRS.has(key)) {
        const target = value.startsWith('#') ? renames.get(value.slice(1)) : undefined;
        if (target) node.attrs[key] = `#${target}`;
      } else if (TIMING_ATTRS.has(key)) {
        node.attrs[key] = value.replace(timingRe, (_, pre: string, id: string) => pre + renames.get(id));
      } else if (value.includes('url(')) {
        node.attrs[key] = rewriteUrls(value);
      }
    }
  }
}

/**
 * Rename every id of `subtree` that already exists in `taken`
 * (`logo` → `logo-2`, `logo-3`…). Mutates the subtree's nodes.
 */
export function dedupeIds(subtree: Subtree, taken: Set<string>): void {
  const renames = new Map<string, string>();
  const used = new Set(taken);
  for (const node of subtree.nodes) {
    const id = node.kind === 'element' ? node.attrs.id : undefined;
    if (!id) continue;
    if (!used.has(id)) {
      used.add(id);
      continue;
    }
    let n = 2;
    while (used.has(`${id}-${n}`)) n++;
    renames.set(id, `${id}-${n}`);
    used.add(`${id}-${n}`);
  }
  renameIds(subtree.nodes, renames);
}

export function idsIn(nodes: Iterable<SvgNode>): Set<string> {
  const ids = new Set<string>();
  for (const node of nodes) if (node.kind === 'element' && node.attrs.id) ids.add(node.attrs.id);
  return ids;
}

export function isElement(node: SvgNode): node is ElementNode {
  return node.kind === 'element';
}
