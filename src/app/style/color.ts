/** Color helpers shared by the style editors. */
let probe: CanvasRenderingContext2D | null = null;

/** Any CSS color → #rrggbb, or null if it isn't a plain color. */
export function toHex(color: string): string | null {
  const c = color.trim();
  if (!c || c === 'none' || c === 'transparent' || c.startsWith('url(') || c === 'currentColor' || c.startsWith('context-')) return null;
  probe ??= typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  if (!probe) return /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null;
  probe.fillStyle = '#000';
  probe.fillStyle = c;
  const v = String(probe.fillStyle);
  if (v.startsWith('#')) return v;
  const m = v.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
  return m ? `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : null;
}

/** Mix two #rrggbb colors; t = 0 gives a, 1 gives b. */
export function mixHex(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
