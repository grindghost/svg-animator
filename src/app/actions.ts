/** User-level operations shared by buttons, shortcuts and drag & drop. */
import { InsertCommand } from '@/core/commands';
import { reidentify, type ElementNode, type Subtree } from '@/core/model';
import { dedupeIds, idsIn } from '@/io/ids';
import { importFile, type ImportResult } from '@/io/import';
import { animatedSvg } from './animation';
import { addFontCss } from '@/text/fonts';
import { finishEditing } from '@/text/session';
import { fmt } from '@/canvas/draw';
import { artboardBox } from '@/state/view';
import { select } from '@/state/selection';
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
  const all = [...files];
  const images = all.filter(isRasterImage);
  const list = all.filter((f) => IMPORTABLE.test(f.name) || f.type === 'image/svg+xml');
  if (!list.length && !images.length) {
    notify('Open .svg or .svganim files, or add PNG, JPEG, GIF or WebP images.', 'warning');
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

    if (result.fonts) addFontCss(result.fonts);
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
  if (images.length) await placeImages(images);
}

// ---------- New document and images ----------

/** Start from a blank artboard. */
export function newDocument(width = 800, height = 600): void {
  if (!doc.isEmpty && dirty.value && !confirm('Start a new document? Changes since your last export will be lost.')) return;
  const root: ElementNode = {
    kind: 'element',
    id: doc.newId(),
    tag: 'svg',
    attrs: { viewBox: `0 0 ${width} ${height}`, width: String(width), height: String(height) },
    children: [],
    parent: null,
  };
  doc.load({ rootId: root.id, nodes: [root], animations: {}, destinations: [] });
  history.clear();
  fileName.value = 'Untitled.svg';
  dirty.value = false;
}

const RASTER = /^image\/(png|jpe?g|gif|webp|avif)$/i;
const isRasterImage = (f: File) => RASTER.test(f.type) || /\.(png|jpe?g|gif|webp|avif)$/i.test(f.name);
const HEAVY_IMAGE = 3 * 1024 * 1024;

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function naturalSize(url: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 100, h: img.naturalHeight || 100 });
    img.onerror = () => reject(new Error('not a readable image'));
    img.src = url;
  });
}

/**
 * Embed raster images (as data URLs: the SVG stays one self-contained file).
 * With no document open, the first image sets the artboard size.
 */
export async function placeImages(files: File[]): Promise<void> {
  for (const file of files) {
    let url: string;
    let size: { w: number; h: number };
    try {
      url = await readDataUrl(file);
      if (!/^data:image\/(png|jpe?g|gif|webp|avif);/i.test(url)) throw new Error('unsupported image type');
      size = await naturalSize(url);
    } catch (error) {
      notify(`${file.name}: ${error instanceof Error ? error.message : 'could not be read.'}`, 'error');
      continue;
    }
    if (doc.isEmpty) {
      newDocument(size.w, size.h);
      fileName.value = file.name.replace(/\.[^.]+$/, '') + '.svg';
    }
    const root = artboardBox();
    // A first image fills its new artboard; later ones fit inside 60% of it, centered.
    const fresh = doc.root!.children.length === 0;
    const k = fresh ? 1 : Math.min(1, (root.width * 0.6) / size.w, (root.height * 0.6) / size.h);
    const w = size.w * k;
    const h = size.h * k;
    const container = doc.rootId!;
    const image: ElementNode = {
      kind: 'element',
      id: doc.newId(),
      tag: 'image',
      attrs: {
        x: fmt(root.x + (root.width - w) / 2),
        y: fmt(root.y + (root.height - h) / 2),
        width: fmt(w),
        height: fmt(h),
        href: url,
        preserveAspectRatio: 'xMidYMid meet',
      },
      children: [],
      parent: null,
    };
    history.execute(new InsertCommand(doc, { rootId: image.id, nodes: [image], animations: {}, destinations: [] }, container, Infinity, `Add ${file.name}`));
    select([image.id]);
    if (file.size > HEAVY_IMAGE) {
      notify(`${file.name} is large (${(file.size / 1048576).toFixed(1)} MB): it is embedded, so the exported SVG will be heavy too.`, 'warning', 7000);
    }
  }
}

export function pickImages(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = 'image/png,image/jpeg,image/gif,image/webp,image/avif,.svg,image/svg+xml';
  input.onchange = () => input.files && importFiles(input.files);
  input.click();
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

/** Name of the open file, without its extension. */
export const exportName = () => (fileName.value ?? 'animation.svg').replace(/\.(svg|svganim)$/i, '');

export function exportSvg(): void {
  if (doc.isEmpty) return;
  finishEditing();
  const text = animatedSvg({ pretty: true, fonts: true });
  const base = exportName();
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
  input.accept = '.svg,.svganim,image/svg+xml,image/png,image/jpeg,image/gif,image/webp,image/avif';
  input.onchange = () => input.files && importFiles(input.files);
  input.click();
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
