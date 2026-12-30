/**
 * Fonts: system fonts, and Google Fonts downloaded on demand. A Google font
 * is fetched only when the user picks it (Google sees that request), then
 * embedded in the document as base64 @font-face rules inside a managed
 * <style>, so exports work offline and never call Google.
 */
import { signal } from '@preact/signals';

export type FontCategory = 'sans-serif' | 'serif' | 'display' | 'handwriting' | 'monospace';

export interface FontEntry {
  family: string;
  category: FontCategory;
  google: boolean;
}

const SYSTEM: FontEntry[] = [
  { family: 'system-ui', category: 'sans-serif', google: false },
  { family: 'Arial', category: 'sans-serif', google: false },
  { family: 'Helvetica', category: 'sans-serif', google: false },
  { family: 'Verdana', category: 'sans-serif', google: false },
  { family: 'Georgia', category: 'serif', google: false },
  { family: 'Times New Roman', category: 'serif', google: false },
  { family: 'Courier New', category: 'monospace', google: false },
];

const G = (family: string, category: FontCategory): FontEntry => ({ family, category, google: true });

/** Popular Google Fonts families. */
const GOOGLE: FontEntry[] = [
  G('Inter', 'sans-serif'), G('Roboto', 'sans-serif'), G('Open Sans', 'sans-serif'), G('Lato', 'sans-serif'),
  G('Montserrat', 'sans-serif'), G('Poppins', 'sans-serif'), G('Source Sans 3', 'sans-serif'), G('Nunito', 'sans-serif'),
  G('Raleway', 'sans-serif'), G('Work Sans', 'sans-serif'), G('Rubik', 'sans-serif'), G('Noto Sans', 'sans-serif'),
  G('DM Sans', 'sans-serif'), G('Manrope', 'sans-serif'), G('Mulish', 'sans-serif'), G('Outfit', 'sans-serif'),
  G('Plus Jakarta Sans', 'sans-serif'), G('Figtree', 'sans-serif'), G('IBM Plex Sans', 'sans-serif'), G('Barlow', 'sans-serif'),
  G('Oswald', 'sans-serif'), G('Archivo', 'sans-serif'), G('Kanit', 'sans-serif'), G('Quicksand', 'sans-serif'),
  G('Merriweather', 'serif'), G('Playfair Display', 'serif'), G('Lora', 'serif'), G('PT Serif', 'serif'),
  G('Libre Baskerville', 'serif'), G('EB Garamond', 'serif'), G('Crimson Text', 'serif'), G('Noto Serif', 'serif'),
  G('Source Serif 4', 'serif'), G('DM Serif Display', 'serif'), G('Cormorant Garamond', 'serif'), G('Bitter', 'serif'),
  G('Bebas Neue', 'display'), G('Anton', 'display'), G('Abril Fatface', 'display'), G('Righteous', 'display'),
  G('Lobster', 'display'), G('Alfa Slab One', 'display'), G('Bungee', 'display'), G('Fredoka', 'display'),
  G('Pacifico', 'handwriting'), G('Dancing Script', 'handwriting'), G('Caveat', 'handwriting'), G('Satisfy', 'handwriting'),
  G('Great Vibes', 'handwriting'), G('Shadows Into Light', 'handwriting'), G('Permanent Marker', 'handwriting'), G('Indie Flower', 'handwriting'),
  G('Roboto Mono', 'monospace'), G('JetBrains Mono', 'monospace'), G('Fira Code', 'monospace'), G('Source Code Pro', 'monospace'),
  G('IBM Plex Mono', 'monospace'), G('Space Mono', 'monospace'),
];

export const FONTS: readonly FontEntry[] = [...SYSTEM, ...GOOGLE];

export const fontEntry = (family: string) => FONTS.find((f) => f.family === family);

/** CSS font-family value with a fallback of the same kind. */
export function fontStack(family: string): string {
  if (family === 'system-ui') return "system-ui, -apple-system, 'Segoe UI', sans-serif";
  const entry = fontEntry(family);
  const generic = entry ? (entry.category === 'display' || entry.category === 'handwriting' ? 'sans-serif' : entry.category) : 'sans-serif';
  return `'${family.replace(/'/g, '')}', ${generic}`;
}

/** First family of a CSS font-family list, unquoted. */
export function primaryFamily(value: string | undefined | null): string {
  const first = (value ?? '').split(',')[0]?.trim() ?? '';
  return first.replace(/^['"]|['"]$/g, '') || 'system-ui';
}

// ---------- Embedded faces ----------

export interface FontFaceRule {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  unicodeRange?: string;
  /** data: URL of the font file. */
  src: string;
}

const key = (r: Pick<FontFaceRule, 'family' | 'weight' | 'style'>) => `${r.family}|${r.weight}|${r.style}`;

/** Parse the @font-face rules the editor writes (data: URLs only). */
export function parseFontCss(css: string): FontFaceRule[] {
  const rules: FontFaceRule[] = [];
  for (const block of css.match(/@font-face\s*{[^}]*}/g) ?? []) {
    const prop = (name: string) => block.match(new RegExp(`${name}\\s*:\\s*([^;}]+)`))?.[1]?.trim();
    const src = block.match(/url\(\s*['"]?(data:font\/[a-z0-9+.-]+;base64,[A-Za-z0-9+/=]+)['"]?\s*\)/i)?.[1];
    const family = prop('font-family')?.replace(/^['"]|['"]$/g, '');
    if (!src || !family) continue;
    rules.push({
      family,
      weight: parseInt(prop('font-weight') ?? '400', 10) || 400,
      style: prop('font-style') === 'italic' ? 'italic' : 'normal',
      unicodeRange: prop('unicode-range'),
      src,
    });
  }
  return rules;
}

export function fontCss(rules: readonly FontFaceRule[]): string {
  return rules
    .map(
      (r) =>
        `@font-face{font-family:'${r.family}';font-style:${r.style};font-weight:${r.weight};font-display:swap;src:url(${r.src}) format('woff2')${r.unicodeRange ? `;unicode-range:${r.unicodeRange}` : ''}}`,
    )
    .join('\n');
}

/** Bumped whenever a font finishes loading: text boxes lay themselves out again. */
export const fontsVersion = signal(0);

const registered = new Set<string>();

function dataUrlToBuffer(url: string): ArrayBuffer {
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** Make embedded faces usable on the page (the stage's shadow DOM can't load @font-face itself). */
export async function registerFaces(rules: readonly FontFaceRule[]): Promise<void> {
  const fresh = rules.filter((r) => !registered.has(`${key(r)}|${r.unicodeRange ?? ''}`));
  if (!fresh.length || typeof FontFace === 'undefined') return;
  await Promise.all(
    fresh.map(async (r) => {
      registered.add(`${key(r)}|${r.unicodeRange ?? ''}`);
      try {
        const face = new FontFace(r.family, dataUrlToBuffer(r.src), { weight: String(r.weight), style: r.style, unicodeRange: r.unicodeRange });
        await face.load();
        document.fonts.add(face);
      } catch {
        registered.delete(`${key(r)}|${r.unicodeRange ?? ''}`);
      }
    }),
  );
  fontsVersion.value++;
}

// ---------- Google Fonts ----------

/** Subsets kept: enough for French, English and most Latin-script languages. */
const SUBSETS = new Set(['latin', 'latin-ext']);

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const pending = new Map<string, Promise<FontFaceRule[]>>();

/**
 * Download one style of a Google font (latin + latin-ext files). Resolves to
 * the rules to embed; [] if Google has no such style (the browser then
 * synthesizes bold or italic).
 */
export function fetchGoogleFace(family: string, weight: number, italic: boolean): Promise<FontFaceRule[]> {
  const style = italic ? 'italic' : 'normal';
  const k = key({ family, weight, style });
  const existing = pending.get(k);
  if (existing) return existing;
  const job = (async () => {
    const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:ital,wght@${italic ? 1 : 0},${weight}&display=swap`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const css = await res.text();
    const rules: FontFaceRule[] = [];
    for (const m of css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*{[^}]*})/g)) {
      if (!SUBSETS.has(m[1]!)) continue;
      const block = m[2]!;
      const file = block.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1];
      if (!file) continue;
      const font = await fetch(file);
      if (!font.ok) continue;
      rules.push({
        family,
        weight,
        style,
        unicodeRange: block.match(/unicode-range:\s*([^;}]+)/)?.[1]?.trim(),
        src: `data:font/woff2;base64,${toBase64(await font.arrayBuffer())}`,
      });
    }
    return rules;
  })().catch(() => {
    pending.delete(k);
    return [];
  });
  pending.set(k, job);
  return job;
}

/** Nearest standard weight Google is likely to have. */
export function snapWeight(w: number): number {
  return Math.min(900, Math.max(100, Math.round(w / 100) * 100));
}

export const faceKey = key;

// ---------- Faces this session knows (picked, or read from opened files) ----------

const cache = new Map<string, FontFaceRule[]>();

/** Faces from an opened file's embedded font CSS. */
export function addFontCss(css: string): void {
  const rules = parseFontCss(css);
  const byKey = new Map<string, FontFaceRule[]>();
  for (const r of rules) byKey.set(key(r), [...(byKey.get(key(r)) ?? []), r]);
  for (const [k, list] of byKey) if (!cache.has(k)) cache.set(k, list);
  void registerFaces(rules);
}

export const hasFace = (family: string, weight: number, italic: boolean) => cache.has(key({ family, weight, style: italic ? 'italic' : 'normal' }));

/** Make sure a style of a font is available (downloads Google fonts once). Resolves false if it couldn't be. */
export async function ensureFace(family: string, weight: number, italic: boolean): Promise<boolean> {
  const entry = fontEntry(family);
  if (!entry?.google) return true;
  const w = snapWeight(weight);
  const k = key({ family, weight: w, style: italic ? 'italic' : 'normal' });
  if (cache.has(k)) return true;
  const rules = await fetchGoogleFace(family, w, italic);
  if (!rules.length) return false;
  cache.set(k, rules);
  await registerFaces(rules);
  return true;
}

/** The @font-face CSS for the families a document uses (embedded on export). */
export function usedFontCss(families: ReadonlySet<string>): string {
  const rules: FontFaceRule[] = [];
  for (const list of cache.values()) for (const r of list) if (families.has(r.family)) rules.push(r);
  return fontCss(rules);
}
