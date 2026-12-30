import { beforeEach, describe, expect, it } from 'vitest';
import { alignOffsets, distributeOffsets } from '@/canvas/align';
import { parseSvg } from '@/io/parse';
import { group, moveNodes, renameElement, reorder, reorderChildren, toggleHidden, ungroup, type ArrangeContext } from './arrange';
import { apply, parseTransform } from './geometry';
import { History } from './history';
import { SvgDocument, type NodeId } from './model';

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs><linearGradient id="grad"><stop offset="0"/></linearGradient></defs>
  <style>#a { stroke: red }</style>
  <rect id="a" width="10" height="10" fill="url(#grad)"/>
  <circle id="b" r="5"/>
  <g id="g" transform="translate(50 0)" fill="blue" opacity="0.5"><path id="c" d="M0 0" opacity="0.5"/><ellipse id="d" rx="1" ry="1" transform="scale(2)"/></g>
  <line id="e" x2="10"/>
</svg>`;

let doc: SvgDocument;
let history: History;
let ctx: ArrangeContext;
const VISUAL = new Set(['rect', 'circle', 'g', 'path', 'ellipse', 'line']);

/** Node id of the element with this SVG id. */
const $ = (svgId: string): NodeId => {
  for (const n of doc.walk()) if (n.kind === 'element' && n.attrs.id === svgId) return n.id;
  throw new Error(svgId);
};
const order = (parent: NodeId = doc.rootId!) =>
  doc.element(parent).children.map((c) => doc.get(c)).filter((n) => n.kind === 'element').map((n) => (n.kind === 'element' ? n.attrs.id ?? n.tag : '')).join(' ');

beforeEach(() => {
  doc = new SvgDocument();
  doc.load(parseSvg(SVG).subtree);
  history = new History();
  ctx = { doc, history, isVisual: (id) => doc.get(id).kind === 'element' && VISUAL.has(doc.element(id).tag) };
});

describe('reorderChildren', () => {
  const vis = (id: string) => id !== 'defs';
  it('steps past one visual sibling and keeps selected blocks', () => {
    expect(reorderChildren(['defs', 'a', 'b', 'c'], new Set(['a']), vis, 'forward')).toEqual(['defs', 'b', 'a', 'c']);
    expect(reorderChildren(['defs', 'a', 'b', 'c'], new Set(['b', 'c']), vis, 'forward')).toEqual(['defs', 'a', 'b', 'c']);
    expect(reorderChildren(['defs', 'a', 'b', 'c'], new Set(['a', 'b']), vis, 'forward')).toEqual(['defs', 'c', 'a', 'b']);
    expect(reorderChildren(['defs', 'a', 'b', 'c'], new Set(['c']), vis, 'backward')).toEqual(['defs', 'a', 'c', 'b']);
  });
  it('sends to back after definitions', () => {
    expect(reorderChildren(['defs', 'a', 'b', 'c'], new Set(['c', 'b']), vis, 'back')).toEqual(['defs', 'b', 'c', 'a']);
    expect(reorderChildren(['defs', 'a', 'b', 'c'], new Set(['a']), vis, 'front')).toEqual(['defs', 'b', 'c', 'a']);
  });
});

describe('reorder', () => {
  it('is one undo step and a no-op when nothing moves', () => {
    expect(reorder(ctx, [$('a')], 'front')).toBe(true);
    expect(order()).toBe('defs style b g e a');
    expect(reorder(ctx, [$('a')], 'front')).toBe(false);
    expect(history.state.undoLabel).toBe('Bring to front');
    history.undo();
    expect(order()).toBe('defs style a b g e');
  });
  it('handles elements from several groups', () => {
    reorder(ctx, [$('c'), $('a')], 'forward');
    expect(order()).toBe('defs style b a g e');
    expect(order($('g'))).toBe('d c');
  });
});

describe('group / ungroup', () => {
  it('groups where the frontmost element was, keeping positions', () => {
    const before = apply(parseTransform(doc.element($('d')).attrs.transform), { x: 1, y: 1 });
    const gid = group(ctx, [$('a'), $('d')])!;
    expect(order()).toBe('defs style b g e');
    expect(doc.get(gid).parent).toBe($('g'));
    expect(order(gid)).toBe('a d');
    // `a` came from the root into the translated group: compensated.
    expect(doc.element($('a')).attrs.transform).toBe('translate(-50 0)');
    expect(apply(parseTransform(doc.element($('d')).attrs.transform), { x: 1, y: 1 })).toEqual(before);
    history.undo();
    expect(order()).toBe('defs style a b g e');
    expect(doc.element($('a')).attrs.transform).toBeUndefined();
  });

  it('ungroups pushing transform, opacity and fill down', () => {
    const { freed } = ungroup(ctx, [$('g')]);
    expect(freed).toHaveLength(2);
    expect(order()).toBe('defs style a b c d e');
    const c = doc.element($('c')).attrs;
    expect(c.transform).toBe('translate(50 0)');
    expect(c.fill).toBe('blue');
    expect(c.opacity).toBe('0.25');
    expect(doc.element($('d')).attrs.transform).toBe('matrix(2 0 0 2 50 0)');
    history.undo();
    expect(order()).toBe('defs style a b g e');
    expect(doc.element($('c')).attrs.opacity).toBe('0.5');
  });

  it('refuses to ungroup an animated group', () => {
    doc.setAnimations($('g'), [{ id: 'x', type: 'spin', duration: 1, params: {} }]);
    expect(ungroup(ctx, [$('g')]).skipped).toHaveLength(1);
    expect(order()).toContain('g');
  });
});

describe('moveNodes', () => {
  it('moves into a group before an anchor, keeping position', () => {
    moveNodes(ctx, [$('e'), $('b')], $('g'), $('d'));
    expect(order($('g'))).toBe('c b e d');
    expect(doc.element($('b')).attrs.transform).toBe('translate(-50 0)');
  });
  it('never moves a group into itself', () => {
    expect(moveNodes(ctx, [$('g')], $('g'), null)).toEqual([]);
  });
});

describe('visibility and names', () => {
  it('toggles display', () => {
    toggleHidden(ctx, [$('a'), $('b')]);
    expect(doc.element($('a')).attrs.display).toBe('none');
    toggleHidden(ctx, [$('a'), $('b')]);
    expect(doc.element($('a')).attrs.display).toBeUndefined();
  });
  it('renames and rewrites references, in one undo step', () => {
    expect(renameElement(ctx, $('grad'), 'sunset')).toBeNull();
    expect(doc.element($('a')).attrs.fill).toBe('url(#sunset)');
    expect(renameElement(ctx, $('a'), 'box')).toBeNull();
    const style = doc.element([...doc.walk()].find((n) => n.kind === 'element' && n.tag === 'style')!.id);
    expect(doc.get(style.children[0]!)).toMatchObject({ text: '#box { stroke: red }' });
    history.undo();
    expect(doc.get(style.children[0]!)).toMatchObject({ text: '#a { stroke: red }' });
    expect(renameElement(ctx, $('b'), 'sunset')).toMatch(/already used/);
    expect(renameElement(ctx, $('b'), '1abc')).toMatch(/start with a letter/);
    expect(renameElement(ctx, $('sunset'), '')).toMatch(/Other elements use/);
  });
});

describe('align and distribute', () => {
  const boxes = [
    { x: 0, y: 0, width: 10, height: 10 },
    { x: 30, y: 5, width: 20, height: 10 },
    { x: 90, y: 20, width: 10, height: 10 },
  ];
  it('aligns to a reference box', () => {
    expect(alignOffsets(boxes, { x: 0, y: 0, width: 100, height: 30 }, 'right').map((p) => p.x)).toEqual([90, 50, 0]);
    expect(alignOffsets(boxes, { x: 0, y: 0, width: 100, height: 30 }, 'vcenter').map((p) => p.y)).toEqual([10, 5, -10]);
  });
  it('distributes with equal gaps', () => {
    // span 100, sizes 40 → gap 30: middle box goes to x = 40.
    expect(distributeOffsets(boxes, 'x').map((p) => p.x)).toEqual([0, 10, 0]);
  });
});
