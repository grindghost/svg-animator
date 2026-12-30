/** User-level operations shared by buttons, shortcuts and drag & drop. */
import { InsertCommand } from '@/core/commands';
import { reidentify, type ElementNode, type Subtree } from '@/core/model';
import { dedupeIds, idsIn } from '@/io/ids';
import { importFile, type ImportResult } from '@/io/import';
import { serializeDocument } from '@/io/serialize';
import { dirty, doc, fileName, history, notify } from '@/state/editor';

const IMPORTABLE = /\.(svg|svganim)$/i;

const FORMAT_NOTE: Partial<Record<ImportResult['format'], string>> = {
  'v1-svg': 'Opened a file from the previous version; its animations were kept.',
  'v1-project': 'Opened a project from the previous version; its animations were kept.',
};

/**
 * Open files. The first one becomes the document if none is open; the
 * others are added into it as nested <svg> elements (undoable).
 */
export async function importFiles(files: Iterable<File>): Promise<void> {
  const list = [...files].filter((f) => IMPORTABLE.test(f.name) || f.type === 'image/svg+xml');
  if (!list.length) {
    notify('Only .svg and .svganim files can be opened.', 'warning');
    return;
  }

  for (const file of list) {
    let result: ImportResult;
    try {
      result = await importFile(file);
    } catch (error) {
      notify(`${file.name}: ${error instanceof Error ? error.message : 'could not be read.'}`, 'error', 6000);
      continue;
    }

    if (doc.isEmpty) {
      doc.load(result.subtree);
      history.clear();
      fileName.value = file.name;
      dirty.value = false;
      notify(FORMAT_NOTE[result.format] ?? `Opened ${file.name}`, 'success');
    } else {
      addIntoDocument(result.subtree, file.name);
      notify(`Added ${file.name}`, 'success');
    }
    if (result.warnings.length) notify(`${file.name}: ${result.warnings.join('; ')}.`, 'warning', 7000);
  }
}

function addIntoDocument(subtree: Subtree, name: string): void {
  const fresh = reidentify(subtree, () => doc.newId());
  dedupeIds(fresh, idsIn(doc.walk()));

  // The file's root becomes a nested <svg>; give it a size so it shows up.
  const root = fresh.nodes.find((n) => n.id === fresh.rootId) as ElementNode;
  const [, , w, h] = (root.attrs.viewBox ?? '').split(/[\s,]+/).map(Number);
  if (!root.attrs.width && w) root.attrs.width = String(w);
  if (!root.attrs.height && h) root.attrs.height = String(h);
  root.attrs.x ??= '0';
  root.attrs.y ??= '0';

  // Nested <svg> can't take a transform everywhere; a group around it can be moved and scaled.
  const group: ElementNode = { kind: 'element', id: doc.newId(), tag: 'g', attrs: {}, children: [root.id], parent: null };
  root.parent = group.id;
  const wrapped: Subtree = { ...fresh, rootId: group.id, nodes: [group, ...fresh.nodes] };

  const parentId = doc.rootId!;
  history.execute(new InsertCommand(doc, wrapped, parentId, doc.element(parentId).children.length, `Import ${name}`));
}

export function exportSvg(): void {
  if (doc.isEmpty) return;
  const text = serializeDocument(doc, { pretty: true });
  const base = (fileName.value ?? 'animation.svg').replace(/\.(svg|svganim)$/i, '');
  download(new Blob([text], { type: 'image/svg+xml' }), `${base}.svg`);
  dirty.value = false;
  notify(`Saved ${base}.svg. Open it again here to keep editing.`, 'success');
}

export function closeDocument(): void {
  if (doc.isEmpty) return;
  if (dirty.value && !confirm('Close this document? Changes since your last export will be lost.')) return;
  doc.load(null);
  history.clear();
  fileName.value = null;
  dirty.value = false;
}

export function pickFiles(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = '.svg,.svganim,image/svg+xml';
  input.onchange = () => input.files && importFiles(input.files);
  input.click();
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
