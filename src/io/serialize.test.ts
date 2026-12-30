import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SvgDocument } from '@/core/model';
import { importText } from './import';
import { serializeDocument } from './serialize';

const fixture = (name: string) => readFileSync(resolve(import.meta.dirname, '__fixtures__', name), 'utf8');

function load(text: string, name = 'x.svg') {
  const doc = new SvgDocument();
  doc.load(importText(text, name).subtree);
  return doc;
}

/** Structural view of a document, independent of internal node ids. */
function shape(doc: SvgDocument) {
  const nodes = [...doc.walk()].map((n) => (n.kind === 'text' ? { text: n.text } : { tag: n.tag, attrs: n.attrs }));
  const animations = doc
    .animatedNodes()
    .map((id) => doc.animationsOf(id).map((a) => `${a.type}:${a.duration}:${JSON.stringify(a.params)}`))
    .sort();
  const destinations = doc.destinations.map((d) => d.name).sort();
  return { nodes, animations, destinations };
}

describe('serializeDocument', () => {
  it('writes namespaces, escapes values and keeps text', () => {
    const doc = load(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">
        <text data-x="a&quot;b">1 &lt; 2 &amp; 3</text><use xlink:href="#t"/></svg>`,
    );
    const out = serializeDocument(doc, { metadata: false });
    expect(out).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">' +
        '<text data-x="a&quot;b">1 &lt; 2 &amp; 3</text><use xlink:href="#t"/></svg>',
    );
  });

  it('produces a file the browser parses', () => {
    const out = serializeDocument(load(fixture('v1-animated.svg')), { pretty: true });
    const parsed = new DOMParser().parseFromString(out, 'image/svg+xml');
    expect(parsed.querySelector('parsererror')).toBeNull();
  });

  it('round-trips a migrated v1 file through v2 without losing anything', () => {
    const first = load(fixture('v1-animated.svg'));
    const out = serializeDocument(first);
    const second = load(out, 'again.svg');

    expect(importText(out, 'again.svg').format).toBe('v2');
    expect(shape(second)).toEqual(shape(first));
    expect(shape(second).animations).toHaveLength(3);
    expect(shape(second).destinations).toEqual(['box (beating)', 'grp (boiled)', 'id-p0sz00ref (tremble)']);
  });

  it('assigns ids to animated elements only in the file, not in the model', () => {
    const doc = load(fixture('v1-animated.svg'));
    const out = serializeDocument(doc);
    expect(out).toMatch(/<circle[^>]* id="sa-1"/);
    const circle = [...doc.walk()].find((n) => n.kind === 'element' && n.tag === 'circle');
    expect(circle?.kind === 'element' && circle.attrs.id).toBeFalsy();
  });

  it('leaves the metadata out on request', () => {
    const out = serializeDocument(load(fixture('v1-animated.svg')), { metadata: false });
    expect(out).not.toContain('<metadata');
  });
});
