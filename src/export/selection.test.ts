import { describe, expect, it } from 'vitest';
import { SvgDocument } from '@/core/model';
import { importText } from '@/io/import';
import { serializeDocument } from '@/io/serialize';
import { onlyElements } from './selection';

function load(body: string): SvgDocument {
  const doc = new SvgDocument();
  doc.load(importText(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${body}</svg>`, 'x.svg').subtree);
  return doc;
}
const byId = (doc: SvgDocument, id: string) => [...doc.walk()].find((n) => n.kind === 'element' && n.attrs.id === id)!.id;
const cut = (doc: SvgDocument, ...ids: string[]) =>
  serializeDocument(onlyElements(doc, ids.map((id) => byId(doc, id)))!, { metadata: false }).replace(/^<svg[^>]*>|<\/svg>$/g, '');

describe('onlyElements', () => {
  it('keeps the groups around an element, with what it inherits from them', () => {
    const doc = load('<g fill="red" transform="translate(1 2)"><rect id="a"/><rect id="b"/></g><circle id="c"/>');
    expect(cut(doc, 'a')).toBe('<g fill="red" transform="translate(1 2)"><rect id="a"/></g>');
    expect(cut(doc, 'b', 'c')).toBe('<g fill="red" transform="translate(1 2)"><rect id="b"/></g><circle id="c"/>');
  });

  it('keeps style sheets and only the definitions in use, followed transitively', () => {
    const doc = load(
      '<style>.x{fill:url(#g1)}</style><defs><linearGradient id="g0"/><linearGradient id="g1" href="#g0"/><linearGradient id="g2"/></defs><rect id="a" class="x"/><rect id="b" fill="url(#g2)"/>',
    );
    expect(cut(doc, 'a')).toBe('<style>.x{fill:url(#g1)}</style><defs><linearGradient id="g0"/><linearGradient id="g1" href="#g0"/></defs><rect id="a" class="x"/>');
  });

  it('keeps a drawn element that is only referenced, as a definition', () => {
    const doc = load('<g id="h"><rect id="a"/><rect id="z"/></g><use id="u" href="#a"/>');
    expect(cut(doc, 'u')).toBe('<defs><rect id="a"/></defs><use id="u" href="#a"/>');
  });

  it('keeps animations of the element and of its groups, and leaves the source alone', () => {
    const doc = load('<g id="h"><rect id="a"/><rect id="b"/></g>');
    const spec = { id: 's', type: 'spin', duration: 1, params: {} };
    for (const id of ['h', 'a', 'b']) doc.setAnimations(byId(doc, id), [spec]);
    const before = serializeDocument(doc);
    const out = onlyElements(doc, [byId(doc, 'a')])!;
    expect(out.animatedNodes().sort()).toEqual([byId(doc, 'h'), byId(doc, 'a')].sort());
    expect(serializeDocument(doc)).toBe(before);
  });
});
