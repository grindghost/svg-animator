/**
 * The Colors panel's state and operations: one place that lists every color
 * of the document (or of the selection) and recolors them.
 *
 * Global adjustments (hue, saturation, lightness, contrast, the wheel) are
 * relative to a base: the colors as they were when the first adjustment
 * started. Every slider move rewrites from that base, so dragging back to 0
 * gives back the exact original colors. Any other change to the document
 * (an undo, an edit elsewhere) starts a new base and sets the sliders back
 * to 0: they always describe the change from what is on screen.
 */
import { computed, signal } from '@preact/signals';
import { adjustColor, invertLightness, isNeutral, NEUTRAL, parseColor, rgbHex, sameRgb, type Adjust, type Rgba } from '@/core/color';
import type { NodeId } from '@/core/model';
import { buildPalette, changesAnything, collectSources, recolor, RecolorCommand, ROLES, sortPalette, type ColorMap, type ColorRole, type ColorSource, type PaletteSort } from '@/core/palette';
import { doc, docVersion, history, isNarrow, layersOpen } from '@/state/editor';
import { isSelectable, select, selection } from '@/state/selection';

export const colorsOpen = signal(false);

export function toggleColors(): void {
  colorsOpen.value = !colorsOpen.value;
  // On narrow windows the panel takes the layers' place.
  if (colorsOpen.value && isNarrow()) layersOpen.value = false;
}

export type PaletteScope = 'document' | 'selection';
export const paletteScope = signal<PaletteScope>('document');
export const paletteRoles = signal<ReadonlySet<ColorRole>>(new Set(ROLES.map((r) => r.value)));
export const paletteSort = signal<PaletteSort>('usage');
/** Swatches the user picked (#rrggbb). Empty = operations apply to every color. */
export const picked = signal<ReadonlySet<string>>(new Set());
export const adjust = signal<Adjust>(NEUTRAL);
/** Wheel drags turn every color together (true) or move only the dragged one. */
export const wheelLinked = signal(true);

const selectionScope = (): NodeId[] | undefined => {
  if (paletteScope.value !== 'selection') return undefined;
  const ids = selection.value.filter((id) => doc.has(id));
  return ids.length ? ids : undefined;
};

/** Where colors are read and written now. */
export function currentSources(): ColorSource[] {
  return collectSources(doc, selectionScope());
}

/** Swatches shown: scope, role filter and sort applied. */
export const palette = computed(() => {
  docVersion.value;
  return sortPalette(buildPalette(currentSources(), paletteRoles.value), paletteSort.value);
});

/** Picked swatches that still exist in the shown palette. */
export const pickedNow = computed<ReadonlySet<string>>(() => {
  const hexes = new Set(palette.value.map((e) => e.hex));
  return new Set([...picked.value].filter((h) => hexes.has(h)));
});

/** Swatch counts per role, for the filter chips. */
export const roleCounts = computed(() => {
  docVersion.value;
  const counts: Partial<Record<ColorRole, number>> = {};
  for (const e of buildPalette(currentSources())) for (const role of Object.keys(e.roles) as ColorRole[]) counts[role] = (counts[role] ?? 0) + 1;
  return counts;
});

// ---------- Writing ----------

let writing = false;
let base: { sources: ColorSource[]; picked: ReadonlySet<string> } | null = null;
let swatchEdit: { from: Rgba; sources: ColorSource[] } | null = null;

doc.subscribe(() => {
  if (writing) return;
  base = null;
  if (!isNeutral(adjust.value)) adjust.value = NEUTRAL;
});

const roleOk = (role: ColorRole) => paletteRoles.value.has(role);

function write(sources: readonly ColorSource[], fn: ColorMap, label: string): boolean {
  const filtered: ColorMap = (c, role) => (roleOk(role) ? fn(c, role) : c);
  const patches = recolor(sources, filtered);
  if (!history.inTransaction && !changesAnything(doc, patches)) return false;
  writing = true;
  try {
    history.execute(new RecolorCommand(doc, patches, label));
  } finally {
    writing = false;
  }
  return true;
}

/** Reset the adjustment base: what's on screen becomes the new 0. */
function rebase(): void {
  base = null;
  adjust.value = NEUTRAL;
}

/** Set the global adjustments (sliders, linked wheel drags). Applies to picked swatches, or all. */
export function setAdjust(next: Adjust): void {
  if (!doc.root) return;
  base ??= { sources: currentSources(), picked: pickedNow.value };
  const b = base;
  adjust.value = next;
  const applies = (c: Rgba) => b.picked.size === 0 || b.picked.has(rgbHex(c));
  write(b.sources, (c) => (applies(c) ? adjustColor(c, next) : c), 'Adjust colors');
  if (b.picked.size) picked.value = new Set([...b.picked].map((h) => rgbHex(adjustColor(parseColor(h)!, next))));
}

export function resetAdjust(): void {
  if (!base || isNeutral(adjust.value)) return rebase();
  setAdjust(NEUTRAL);
  rebase();
}

// ---------- One color ----------

/** Start changing one swatch (a picker opens, a wheel dot is grabbed). */
export function beginSwatchEdit(hex: string): void {
  const from = parseColor(hex);
  if (!from) return;
  rebase();
  swatchEdit = { from, sources: currentSources() };
}

/** Recolor the swatch being edited; every move rewrites from where the edit began. */
export function editSwatch(to: Rgba | string): void {
  const color = typeof to === 'string' ? parseColor(to) : to;
  if (!color || !swatchEdit) return;
  const { from, sources } = swatchEdit;
  write(sources, (c) => (sameRgb(c, from) ? { ...color, a: c.a } : c), 'Change color');
  picked.value = new Set([rgbHex(color)]);
}

export function endSwatchEdit(): void {
  swatchEdit = null;
  rebase();
}

/** Change one swatch in one step. */
export function setSwatch(hex: string, to: Rgba | string): void {
  beginSwatchEdit(hex);
  editSwatch(to);
  endSwatchEdit();
}

/** Replace several swatches with one color (merge). */
export function replaceColors(hexes: Iterable<string>, to: Rgba, label = 'Replace colors'): void {
  const from = new Set(hexes);
  from.delete(rgbHex(to));
  if (!from.size) return;
  rebase();
  write(currentSources(), (c) => (from.has(rgbHex(c)) ? { ...to, a: c.a } : c), label);
  picked.value = new Set([rgbHex(to)]);
}

/** Move each listed swatch to its own target in one step (merge similar). */
export function remapColors(moves: ReadonlyMap<string, Rgba>, label: string): void {
  if (!moves.size) return;
  rebase();
  write(currentSources(), (c) => {
    const to = moves.get(rgbHex(c));
    return to ? { ...to, a: c.a } : c;
  }, label);
  picked.value = new Set();
}

/** Apply a transformation to the picked swatches, or to all. */
export function transformColors(fn: (c: Rgba) => Rgba, label: string): void {
  rebase();
  const only = pickedNow.value;
  write(currentSources(), (c) => (only.size === 0 || only.has(rgbHex(c)) ? fn(c) : c), label);
  if (only.size) picked.value = new Set([...only].map((h) => rgbHex(fn(parseColor(h)!))));
}

export const invertColors = () => transformColors(invertLightness, 'Invert lightness');
export const grayscaleColors = () => transformColors((c) => adjustColor(c, { ...NEUTRAL, saturation: -100 }), 'Make grayscale');

// ---------- Picking and finding ----------

export function pickSwatch(hex: string, additive: boolean): void {
  const next = new Set(additive ? picked.value : []);
  if (additive && next.has(hex)) next.delete(hex);
  else next.add(hex);
  if (!additive && picked.value.size === 1 && picked.value.has(hex)) next.clear();
  picked.value = next;
}

const DEF_TAGS = new Set(['linearGradient', 'radialGradient', 'filter', 'marker', 'pattern', 'symbol', 'mask']);

/** The drawn elements that show a node's color: itself, its text, or the users of the definition it sits in. */
function shownBy(id: NodeId, out: Set<NodeId>, depth = 0): void {
  if (depth > 8 || !doc.has(id)) return;
  let node = doc.get(id);
  if (node.kind === 'text') {
    if (!node.parent) return;
    node = doc.get(node.parent);
  }
  for (let cur: NodeId | null = node.id; cur; cur = doc.get(cur).parent) {
    const el = doc.element(cur);
    if (el.tag === 'style') {
      // A sheet colors whatever its rules match: the elements with a class.
      for (const n of doc.walk()) if (n.kind === 'element' && n.attrs.class && isSelectable(n.id)) out.add(n.id);
      return;
    }
    if (DEF_TAGS.has(el.tag) && el.attrs.id) {
      const ref = el.attrs.id;
      for (const n of doc.walk()) {
        if (n.kind !== 'element' || doc.contains(cur, n.id)) continue;
        const uses = Object.entries(n.attrs).some(([k, v]) => v.includes(`#${ref})`) || v.includes(`#${ref}')`) || v.includes(`#${ref}")`) || ((k === 'href' || k === 'xlink:href') && v === `#${ref}`));
        if (uses) shownBy(n.id, out, depth + 1);
      }
      return;
    }
    if (isSelectable(cur)) {
      out.add(cur);
      return;
    }
  }
}

/** Select every element that shows one of these swatches. */
export function selectUsers(hexes: Iterable<string>): number {
  const wanted = new Set(hexes);
  const out = new Set<NodeId>();
  for (const e of buildPalette(currentSources(), paletteRoles.value)) if (wanted.has(e.hex)) for (const id of e.nodes) shownBy(id, out);
  select(out);
  return out.size;
}

// Picked swatches belong to a scope: changing it starts over.
paletteScope.subscribe(() => {
  picked.value = new Set();
  rebase();
});
paletteRoles.subscribe(() => rebase());
selection.subscribe(() => {
  if (paletteScope.value === 'selection') rebase();
});
