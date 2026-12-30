import { beforeEach, describe, expect, it } from 'vitest';
import { History } from './history';
import { InsertCommand, MoveCommand, RemoveCommand, SetAnimationsCommand, SetAttrsCommand } from './commands';
import { reidentify, SubtreeBuilder, SvgDocument, type DocChange, type Subtree } from './model';

/** <svg><g id="g"><rect/><circle/></g><path/></svg> */
function sample(): Subtree {
  const b = new SubtreeBuilder();
  const svg = b.element('svg', { viewBox: '0 0 100 100' }, null);
  const g = b.element('g', { id: 'g' }, svg);
  const rect = b.element('rect', { width: '10' }, g);
  b.element('circle', { r: '5' }, g);
  b.element('path', { d: 'M0 0' }, svg);
  return {
    rootId: svg.id,
    nodes: b.nodes,
    animations: { [rect.id]: [{ id: 'a1', type: 'spin', duration: 2, params: { direction: 1 } }] },
    destinations: [{ id: 'd1', nodeId: rect.id, name: 'Rect', createdAt: '2026-01-01' }],
  };
}

function tags(doc: SvgDocument): string {
  const out: string[] = [];
  for (const node of doc.walk()) if (node.kind === 'element') out.push(node.tag);
  return out.join(' ');
}

describe('SvgDocument', () => {
  let doc: SvgDocument;
  let changes: DocChange[];

  beforeEach(() => {
    doc = new SvgDocument();
    doc.load(sample());
    changes = [];
    doc.subscribe((c) => changes.push(c));
  });

  it('loads a subtree and walks in document order', () => {
    expect(tags(doc)).toBe('svg g rect circle path');
    expect(doc.animationsOf('t3')).toHaveLength(1);
    expect(doc.destinations).toHaveLength(1);
  });

  it('removes a subtree with its animations and destinations, and puts it back', () => {
    const { subtree, parentId, index } = doc.remove('t2');
    expect(tags(doc)).toBe('svg path');
    expect(doc.animationsOf('t3')).toHaveLength(0);
    expect(doc.destinations).toHaveLength(0);
    expect(doc.has('t3')).toBe(false);

    doc.insert(subtree, parentId, index);
    expect(tags(doc)).toBe('svg g rect circle path');
    expect(doc.animationsOf('t3')[0]?.type).toBe('spin');
    expect(doc.destinations).toHaveLength(1);
  });

  it('refuses to remove the root or move a node into itself', () => {
    expect(() => doc.remove('t1')).toThrow();
    expect(() => doc.move('t2', 't3', 0)).toThrow();
  });

  it('emits change events', () => {
    doc.setAttrs('t3', { width: '20', height: '5' });
    doc.setAttrs('t3', { width: '20' }); // no-op
    expect(changes).toEqual([{ type: 'attrs', id: 't3', keys: ['width', 'height'] }]);
  });

  it('generates ids that do not collide with loaded ones', () => {
    const d = new SvgDocument();
    const b = new SubtreeBuilder('n');
    const svg = b.element('svg', {}, null);
    b.element('rect', {}, svg);
    d.load({ rootId: svg.id, nodes: b.nodes, animations: {}, destinations: [] });
    expect(['n1', 'n2']).not.toContain(d.newId());
  });

  it('reidentify remaps ids, children and references', () => {
    let n = 0;
    const fresh = reidentify(sample(), () => `x${++n}`);
    expect(fresh.rootId).toBe('x1');
    expect(fresh.nodes.find((node) => node.id === 'x2')).toMatchObject({ parent: 'x1', children: ['x3', 'x4'] });
    expect(Object.keys(fresh.animations)).toEqual(['x3']);
    expect(fresh.destinations[0]?.nodeId).toBe('x3');
  });
});

describe('commands', () => {
  let doc: SvgDocument;
  let history: History;

  beforeEach(() => {
    doc = new SvgDocument();
    doc.load(sample());
    history = new History();
  });

  it('SetAttrs undoes to the previous values, including absent ones', () => {
    history.execute(SetAttrsCommand.one(doc, 't3', { width: '50', fill: 'red' }));
    expect(doc.element('t3').attrs).toEqual({ width: '50', fill: 'red' });
    history.undo();
    expect(doc.element('t3').attrs).toEqual({ width: '10' });
    history.redo();
    expect(doc.element('t3').attrs).toEqual({ width: '50', fill: 'red' });
  });

  it('SetAttrs merges a drag into one step', () => {
    history.transact('Move', () => {
      for (let x = 1; x <= 5; x++) history.execute(SetAttrsCommand.one(doc, 't3', { x: String(x) }));
    });
    expect(doc.element('t3').attrs.x).toBe('5');
    history.undo();
    expect(doc.element('t3').attrs.x).toBeUndefined();
    history.redo();
    expect(doc.element('t3').attrs.x).toBe('5');
  });

  it('Remove of several nodes restores them in place', () => {
    history.execute(new RemoveCommand(doc, ['t4', 't5', 't3']));
    expect(tags(doc)).toBe('svg g');
    history.undo();
    expect(tags(doc)).toBe('svg g rect circle path');
  });

  it('Remove skips nodes whose ancestor is removed too', () => {
    history.execute(new RemoveCommand(doc, ['t3', 't2']));
    expect(tags(doc)).toBe('svg path');
    history.undo();
    expect(tags(doc)).toBe('svg g rect circle path');
  });

  it('Move reorders and reparents, and undoes', () => {
    history.execute(new MoveCommand(doc, 't5', 't2', 0));
    expect(tags(doc)).toBe('svg g path rect circle');
    history.undo();
    expect(tags(doc)).toBe('svg g rect circle path');

    history.execute(new MoveCommand(doc, 't3', 't2', 1)); // rect after circle
    expect(tags(doc)).toBe('svg g circle rect path');
    history.undo();
    expect(tags(doc)).toBe('svg g rect circle path');
  });

  it('Insert of a reidentified copy (paste) and undo', () => {
    const copy = reidentify(doc.extract('t2'), () => doc.newId());
    history.execute(new InsertCommand(doc, copy, 't1', 99));
    expect(tags(doc)).toBe('svg g rect circle path g rect circle');
    expect(doc.animatedNodes()).toHaveLength(2);
    history.undo();
    expect(tags(doc)).toBe('svg g rect circle path');
    expect(doc.animatedNodes()).toHaveLength(1);
  });

  it('SetAnimations undoes to the previous list', () => {
    history.execute(new SetAnimationsCommand(doc, 't3', []));
    expect(doc.animationsOf('t3')).toHaveLength(0);
    history.undo();
    expect(doc.animationsOf('t3')[0]?.type).toBe('spin');
  });
});
