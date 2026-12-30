import { describe, expect, it } from 'vitest';
import { IDENTITY, multiply, parseTransform, type Matrix } from '@/core/geometry';
import { SvgDocument, type ElementNode, type NodeId } from '@/core/model';
import { importText } from '@/io/import';
import { serializeDocument } from '@/io/serialize';
import { buildClipboard, planPaste, selectionDocument } from './clipboard';

const SOURCE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs><linearGradient id="grad"><stop offset="0" stop-color="red"/></linearGradient></defs>
  <g id="group" transform="translate(10 20)"><rect id="box" width="5" height="5" fill="url(#grad)" transform="scale(2)"/></g>
  <circle id="dot" r="3"/>
</svg>`;

function load(text: string) {
  const doc = new SvgDocument();
  doc.load(importText(text).subtree);
  return doc;
}

const bySvgId = (doc: SvgDocument, id: string) =>
  [...doc.walk()].find((n): n is ElementNode => n.kind === 'element' && n.attrs.id === id)!;

/** Model-only stand-in for the DOM measurement: chain of transforms up to the root. */
const toRootOf = (doc: SvgDocument) => (id: NodeId): Matrix => {
  let m = IDENTITY;
  for (let cur: NodeId | null = id; cur && cur !== doc.rootId; cur = doc.get(cur).parent) {
    m = multiply(parseTransform(doc.element(cur).attrs.transform), m);
  }
  return m;
};

describe('clipboard', () => {
  it('copies elements with their position baked and the definitions they use', () => {
    const doc = load(SOURCE);
    const box = bySvgId(doc, 'box');
    doc.setAnimations(box.id, [{ id: 'a1', type: 'spin', duration: 2, params: {} }]);
    const text = buildClipboard(doc, [box.id], toRootOf(doc));

    expect(text).toContain('<linearGradient id="grad">');
    expect(text).toMatch(/<rect[^>]*transform="matrix\(2 0 0 2 10 20\)"/);
    expect(text).not.toContain('<g');
    expect(text).toContain('"clipboard":true');
  });

  it('can keep the element transform and wrap it in its ancestors instead', () => {
    const doc = load(SOURCE);
    const box = bySvgId(doc, 'box');
    const built = selectionDocument(doc, [box.id], toRootOf(doc), { wrapAncestors: true })!;
    const text = serializeDocument(built.doc, { metadata: false });

    expect(text).toMatch(/<g transform="(translate\(10,? 20\)|matrix\(1 0 0 1 10 20\))"><rect[^>]*transform="scale\(2\)"/);
    expect(text).toContain('<linearGradient id="grad">');
    expect(text).not.toContain('metadata');
    const copied = [...built.doc.walk()].find((n) => n.kind === 'element' && n.tag === 'rect')!;
    expect(built.source.get(copied.id)).toBe(box.id);
  });

  it('pastes into the same document without duplicating definitions', () => {
    const doc = load(SOURCE);
    const box = bySvgId(doc, 'box');
    doc.setAnimations(box.id, [{ id: 'a1', type: 'spin', duration: 2, params: {} }]);
    const plan = planPaste(doc, buildClipboard(doc, [box.id], toRootOf(doc)), IDENTITY)!;

    expect(plan.defs).toHaveLength(0);
    expect(plan.items).toHaveLength(1);
    const pasted = plan.items[0]!.nodes[0] as ElementNode;
    expect(pasted.attrs).toMatchObject({ id: 'box-2', fill: 'url(#grad)', transform: 'matrix(2 0 0 2 10 20)' });
    expect(Object.values(plan.items[0]!.animations).flat()[0]).toMatchObject({ type: 'spin', duration: 2 });
    // Fresh internal ids that the document can accept.
    for (const n of plan.items[0]!.nodes) expect(doc.has(n.id)).toBe(false);
  });

  it('brings definitions into another document, renaming clashes', () => {
    const source = load(SOURCE);
    const target = load(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50">
      <defs><linearGradient id="grad"><stop offset="0" stop-color="blue"/></linearGradient></defs></svg>`);
    const text = buildClipboard(source, [bySvgId(source, 'box').id], toRootOf(source));
    const plan = planPaste(target, text, IDENTITY)!;

    expect(plan.defs).toHaveLength(1);
    expect((plan.defs[0]!.nodes[0] as ElementNode).attrs.id).toBe('grad-2');
    expect((plan.items[0]!.nodes[0] as ElementNode).attrs.fill).toBe('url(#grad-2)');
  });

  it('pastes into a group in that group’s coordinates', () => {
    const doc = load(SOURCE);
    const dot = bySvgId(doc, 'dot');
    const text = buildClipboard(doc, [dot.id], toRootOf(doc));
    const group = bySvgId(doc, 'group');
    const plan = planPaste(doc, text, toRootOf(doc)(group.id))!;
    expect((plan.items[0]!.nodes[0] as ElementNode).attrs.transform).toBe('translate(-10 -20)');
  });

  it('treats an SVG from elsewhere as one piece', () => {
    const doc = load(SOURCE);
    const plan = planPaste(doc, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 5"><rect id="box"/></svg>', IDENTITY)!;
    expect(plan.foreign).toBe(true);
    expect(plan.items).toHaveLength(1);
    expect(JSON.stringify(plan.items[0]!.nodes)).toContain('"id":"box-2"');
    expect(planPaste(doc, 'just some text', IDENTITY)).toBeNull();
  });
});
