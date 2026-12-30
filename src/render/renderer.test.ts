import { beforeEach, describe, expect, it } from 'vitest';
import { History } from '@/core/history';
import { InsertCommand, MoveCommand, RemoveCommand, SetAttrsCommand } from '@/core/commands';
import { reidentify, SvgDocument } from '@/core/model';
import { importText } from '@/io/import';
import { SvgRenderer } from './renderer';

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">
  <g id="g"><rect id="r" width="1"/><circle id="c" r="1"/></g><use xlink:href="#r"/><text>hi</text></svg>`;

describe('SvgRenderer', () => {
  let doc: SvgDocument;
  let host: HTMLElement;
  let history: History;
  const idOf = (svgId: string) => [...doc.walk()].find((n) => n.kind === 'element' && n.attrs.id === svgId)!.id;
  const html = () => host.innerHTML;

  beforeEach(() => {
    doc = new SvgDocument();
    doc.load(importText(SVG).subtree);
    host = document.createElement('div');
    new SvgRenderer(doc, host);
    history = new History();
  });

  it('renders the document with namespaced attributes', () => {
    expect(html()).toBe(
      '<svg viewBox="0 0 10 10"><g id="g"><rect id="r" width="1"></rect><circle id="c" r="1"></circle></g><use xlink:href="#r"></use><text>hi</text></svg>',
    );
    expect(host.querySelector('use')!.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe('#r');
  });

  it('follows attribute changes and their undo', () => {
    history.execute(SetAttrsCommand.one(doc, idOf('r'), { width: '5', fill: 'red' }));
    expect(host.querySelector('rect')!.outerHTML).toBe('<rect id="r" width="5" fill="red"></rect>');
    history.undo();
    expect(host.querySelector('rect')!.outerHTML).toBe('<rect id="r" width="1"></rect>');
  });

  it('follows moves, removals and inserts, reusing DOM nodes', () => {
    const rectDom = host.querySelector('rect');
    history.execute(new MoveCommand(doc, idOf('r'), doc.rootId!, 99));
    expect(host.querySelector('svg > rect')).toBe(rectDom);
    expect(host.querySelector('g')!.children).toHaveLength(1);

    history.execute(new RemoveCommand(doc, [idOf('g')]));
    expect(host.querySelector('circle')).toBeNull();
    history.undo();
    expect(host.querySelector('g > circle')).not.toBeNull();

    const copy = reidentify(doc.extract(idOf('g')), () => doc.newId());
    history.execute(new InsertCommand(doc, copy, doc.rootId!, 0));
    expect(host.querySelectorAll('circle')).toHaveLength(2);
    history.undo();
    history.undo();
    expect(html()).toContain('<g id="g"><rect id="r" width="1"></rect><circle id="c" r="1"></circle></g>');
  });

  it('maps DOM nodes back to model nodes', () => {
    const renderer = new SvgRenderer(doc, document.createElement('div'));
    const circle = renderer.domOf(idOf('c'))!;
    expect(renderer.nodeIdOf(circle)).toBe(idOf('c'));
  });
});
