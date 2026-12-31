/**
 * Color math without the DOM: parse and format CSS colors, and move between
 * sRGB and OKLab/OKLCH, the perceptual space every palette adjustment works
 * in (equal steps look equal, hue turns keep lightness).
 */

/** 0…255 channels, alpha 0…1. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** OKLCH: L 0…1, C ≥ 0 (≈0.37 max in sRGB), h in degrees. */
export interface Lch {
  l: number;
  c: number;
  h: number;
}

// ---------- Named colors (CSS Color 4) ----------

const NAMED_SRC =
  'aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 ' +
  'blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 ' +
  'chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b ' +
  'darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b ' +
  'darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a ' +
  'darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 ' +
  'darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff ' +
  'firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 ' +
  'goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 ' +
  'indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 ' +
  'lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 ' +
  'lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa ' +
  'lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 ' +
  'linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 ' +
  'mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc ' +
  'mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead ' +
  'navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 ' +
  'palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 ' +
  'peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f ' +
  'royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d ' +
  'silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f ' +
  'steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 ' +
  'white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32';

export const NAMED_COLORS: ReadonlyMap<string, string> = new Map(
  NAMED_SRC.split(' ').map((pair) => {
    const [name, hex] = pair.split(':') as [string, string];
    return [name, `#${hex}`];
  }),
);

// ---------- Parsing ----------

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function channel(token: string, scale: number): number {
  const t = token.trim();
  const n = parseFloat(t);
  if (!Number.isFinite(n)) return NaN;
  return t.endsWith('%') ? (n / 100) * scale : n;
}

function alphaOf(token: string | undefined): number {
  if (token === undefined) return 1;
  const a = channel(token, 1);
  return Number.isFinite(a) ? clamp(a, 0, 1) : NaN;
}

function hueOf(token: string): number {
  const t = token.trim().toLowerCase();
  const n = parseFloat(t);
  if (t.endsWith('turn')) return n * 360;
  if (t.endsWith('grad')) return n * 0.9;
  if (t.endsWith('rad')) return (n * 180) / Math.PI;
  return n;
}

/** Arguments of `fn(a b c / d)` or `fn(a, b, c, d)`. */
function args(inner: string): string[] {
  const [main, slashAlpha] = inner.split('/');
  const parts = main!.trim().split(/[\s,]+/).filter(Boolean);
  if (slashAlpha !== undefined) parts.push(slashAlpha.trim());
  return parts;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/**
 * A plain CSS color → channels, or null for anything that isn't one
 * (`none`, `url(#…)`, `currentColor`, `transparent`, `inherit`…).
 */
export function parseColor(input: string): Rgba | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (!/^[0-9a-f]+$/.test(hex)) return null;
    if (hex.length === 3 || hex.length === 4) {
      const [r, g, b, a] = [...hex].map((c) => parseInt(c + c, 16));
      return { r: r!, g: g!, b: b!, a: a === undefined ? 1 : a / 255 };
    }
    if (hex.length === 6 || hex.length === 8) {
      const v = [0, 2, 4, 6].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return { r: v[0]!, g: v[1]!, b: v[2]!, a: hex.length === 8 ? v[3]! / 255 : 1 };
    }
    return null;
  }
  const fn = s.match(/^(rgba?|hsla?)\(([^()]*)\)$/);
  if (fn) {
    const parts = args(fn[2]!);
    if (parts.length !== 3 && parts.length !== 4) return null;
    const a = alphaOf(parts[3]);
    let rgb: [number, number, number];
    if (fn[1]!.startsWith('rgb')) rgb = [channel(parts[0]!, 255), channel(parts[1]!, 255), channel(parts[2]!, 255)];
    else rgb = hslToRgb(hueOf(parts[0]!), channel(parts[1]!, 1) / (parts[1]!.endsWith('%') ? 1 : 100), channel(parts[2]!, 1) / (parts[2]!.endsWith('%') ? 1 : 100));
    if (![...rgb, a].every(Number.isFinite)) return null;
    return { r: clamp(Math.round(rgb[0]), 0, 255), g: clamp(Math.round(rgb[1]), 0, 255), b: clamp(Math.round(rgb[2]), 0, 255), a };
  }
  const named = NAMED_COLORS.get(s);
  return named ? parseColor(named) : null;
}

// ---------- Formatting ----------

const hex2 = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');

/** `#rrggbb`, ignoring alpha. Also the palette's key for a color. */
export const rgbHex = (c: Rgba): string => `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;

/**
 * Write a color in the spirit of the token it replaces: hex stays hex
 * (8 digits when translucent), functions become rgba() when translucent.
 */
export function formatColor(c: Rgba, like = ''): string {
  const a = Math.round(clamp(c.a, 0, 1) * 1000) / 1000;
  if (a >= 1) return rgbHex(c);
  if (like.trim().startsWith('#')) return `${rgbHex(c)}${hex2(a * 255)}`;
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${a})`;
}

export const sameRgb = (a: Rgba, b: Rgba) => rgbHex(a) === rgbHex(b);

// ---------- OKLab / OKLCH ----------

const toLinear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export function rgbToOklab(c: Rgba): [number, number, number] {
  const r = toLinear(c.r);
  const g = toLinear(c.g);
  const b = toLinear(c.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab → linear sRGB (may be out of 0…1). */
function oklabToLinear(L: number, A: number, B: number): [number, number, number] {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function rgbToLch(c: Rgba): Lch {
  const [l, a, b] = rgbToOklab(c);
  const chroma = Math.hypot(a, b);
  const h = chroma < 1e-6 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return { l, c: chroma, h };
}

const EPS = 1e-6;
const inGamut = (rgb: [number, number, number]) => rgb.every((v) => v >= -EPS && v <= 1 + EPS);

function lchToLinear({ l, c, h }: Lch): [number, number, number] {
  const rad = (h * Math.PI) / 180;
  return oklabToLinear(l, c * Math.cos(rad), c * Math.sin(rad));
}

/**
 * OKLCH → sRGB. Colors outside sRGB keep their lightness and hue and lose
 * chroma until they fit (CSS Color 4 gamut mapping, simplified).
 */
export function lchToRgb(lch: Lch, alpha = 1): Rgba {
  const l = clamp(lch.l, 0, 1);
  let c = Math.max(0, lch.c);
  let rgb = lchToLinear({ l, c, h: lch.h });
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(lchToLinear({ l, c: mid, h: lch.h }))) lo = mid;
      else hi = mid;
    }
    c = lo;
    rgb = lchToLinear({ l, c, h: lch.h });
  }
  const out = rgb.map((v) => clamp(Math.round(encode(clamp(v, 0, 1))), 0, 255)) as [number, number, number];
  return { r: out[0], g: out[1], b: out[2], a: alpha };
}

const encode = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** Perceptual distance (OKLab ΔE); 0.02 is barely visible, 0.1 is clearly different. */
export function distance(a: Rgba, b: Rgba): number {
  const p = rgbToOklab(a);
  const q = rgbToOklab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** WCAG relative luminance, 0…1. */
export function luminance(c: Rgba): number {
  return 0.2126 * toLinear(c.r) + 0.7152 * toLinear(c.g) + 0.0722 * toLinear(c.b);
}

// ---------- Adjustments ----------

/** Global adjustments, all neutral at 0. */
export interface Adjust {
  /** Hue turn in degrees, −180…180. */
  hue: number;
  /** −100 (gray) … 100 (twice the chroma). */
  saturation: number;
  /** −100 (black) … 100 (white). */
  lightness: number;
  /** −100 (flat) … 100 (twice the spread around mid-gray). */
  contrast: number;
}

export const NEUTRAL: Adjust = { hue: 0, saturation: 0, lightness: 0, contrast: 0 };

export const isNeutral = (a: Adjust) => !a.hue && !a.saturation && !a.lightness && !a.contrast;

/** Apply global adjustments to one color, in OKLCH. Alpha is kept. */
export function adjustColor(color: Rgba, adj: Adjust): Rgba {
  if (isNeutral(adj)) return color;
  const lch = rgbToLch(color);
  let l = lch.l;
  if (adj.contrast) l = 0.5 + (l - 0.5) * (1 + adj.contrast / 100);
  l = clamp(l, 0, 1);
  const t = adj.lightness / 100;
  if (t > 0) l += (1 - l) * t;
  else if (t < 0) l *= 1 + t;
  const c = lch.c * Math.max(0, 1 + adj.saturation / 100);
  const h = lch.h + adj.hue;
  return lchToRgb({ l, c, h }, color.a);
}

/** Same hue and chroma, mirrored lightness: a light design becomes a dark one. */
export function invertLightness(color: Rgba): Rgba {
  const lch = rgbToLch(color);
  return lchToRgb({ ...lch, l: 1 - lch.l }, color.a);
}
