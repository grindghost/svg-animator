/**
 * Inspector section showing the selection as SVG code, ready to copy: a
 * standalone file with the definitions it uses and, on request, its SMIL
 * animations as the export writes them.
 */
import type { JSX } from 'preact';
import { signal } from '@preact/signals';
import type { NodeId } from '@/core/model';
import { doc, notify } from '@/state/editor';
import { selectionSvg } from '../animation';
import { Section, ToggleField } from './Fields';

/** Kept across selections: whether the code includes the animations. */
const withAnimations = signal(true);

const hasAnimations = (ids: readonly NodeId[]) => ids.some((id) => [...doc.walk(id)].some((n) => doc.animationsOf(n.id).length > 0));

/**
 * Copy through a copy event: works in the click itself, even where the
 * async Clipboard API is refused (embedded views, missing permission).
 * Captured first so the editor's own ⌘C handler doesn't replace the text.
 */
function copyViaEvent(text: string): boolean {
  let done = false;
  const onCopy = (e: ClipboardEvent) => {
    if (!e.clipboardData) return;
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
    e.stopImmediatePropagation();
    done = true;
  };
  document.addEventListener('copy', onCopy, { capture: true });
  try {
    document.execCommand('copy');
  } finally {
    document.removeEventListener('copy', onCopy, { capture: true });
  }
  return done;
}

async function copy(text: string): Promise<void> {
  try {
    if (!copyViaEvent(text)) await navigator.clipboard.writeText(text);
    notify('SVG code copied');
  } catch {
    notify('Could not copy: the browser refused clipboard access', 'error');
  }
}

/** Light highlighting: tag names, attribute names and values. */
function highlight(code: string): JSX.Element[] {
  const out: JSX.Element[] = [];
  let k = 0;
  let last = 0;
  for (const m of code.matchAll(/<[^>]*>/g)) {
    if (m.index > last) out.push(<span key={k++}>{code.slice(last, m.index)}</span>);
    const parts = /^(<\/?)([^\s/>]+)([\s\S]*?)(\/?>)$/.exec(m[0]);
    if (!parts) out.push(<span key={k++} class="code-tag">{m[0]}</span>);
    else {
      out.push(<span key={k++} class="code-tag">{parts[1]! + parts[2]!}</span>);
      const attrs = parts[3]!;
      let at = 0;
      for (const a of attrs.matchAll(/([^\s=]+)(="[^"]*")?/g)) {
        if (a.index > at) out.push(<span key={k++}>{attrs.slice(at, a.index)}</span>);
        out.push(<span key={k++} class="code-attr">{a[1]}</span>);
        if (a[2]) out.push(<span key={k++} class="code-value">{a[2]}</span>);
        at = a.index + a[0].length;
      }
      if (at < attrs.length) out.push(<span key={k++}>{attrs.slice(at)}</span>);
      out.push(<span key={k++} class="code-tag">{parts[4]}</span>);
    }
    last = m.index + m[0].length;
  }
  if (last < code.length) out.push(<span key={k++}>{code.slice(last)}</span>);
  return out;
}

function CodeView({ code }: { code: string }) {
  return (
    <pre class="code-view" tabIndex={0} aria-label="SVG code">
      <code>{highlight(code)}</code>
    </pre>
  );
}

/** Only built while the section is open: Section renders its body lazily. */
function CodeBody({ ids, animated }: { ids: readonly NodeId[]; animated: boolean }) {
  const code = selectionSvg(ids, { animations: animated && withAnimations.value });
  return (
    <>
      {animated && <ToggleField label="Include animations" checked={withAnimations.value} onChange={(v) => (withAnimations.value = v)} />}
      <CodeView code={code} />
    </>
  );
}

export function CodeSection({ ids }: { ids: readonly NodeId[] }) {
  const animated = hasAnimations(ids);
  return (
    <Section
      title="Code"
      actions={
        <button class="btn small btn-ghost" title="Copy the SVG code" onClick={() => void copy(selectionSvg(ids, { animations: animated && withAnimations.value }))}>
          Copy
        </button>
      }
    >
      <CodeBody ids={ids} animated={animated} />
    </Section>
  );
}
