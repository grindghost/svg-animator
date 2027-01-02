/** Numbers behind a video export: how long a clean loop lasts, and how many pixels to draw. */
import type { SvgDocument } from '@/core/model';
import type { Rect } from '@/core/geometry';

/** Longest video offered, in seconds. */
export const MAX_SECONDS = 120;
const MAX_SIDE = 3840;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * Seconds after which every animation is back at its start together, so the
 * video loops without a jump. Null when that never happens (a delay, a
 * limited number of cycles), takes longer than MAX_SECONDS, or can't be
 * told (animations the file brought with it).
 */
export function loopSeconds(doc: SvgDocument): number | null {
  let ms = 0;
  for (const node of doc.walk()) {
    if (node.kind === 'text') {
      if (/@keyframes/i.test(node.text)) return null;
      continue;
    }
    if (/^(animate|set)/i.test(node.tag)) return null;
    for (const a of doc.animationsOf(node.id)) {
      if (a.muted) continue;
      if ((a.delay ?? 0) > 0 || (a.repeat ?? 0) > 0) return null;
      const d = Math.max(10, Math.round(a.duration * 1000));
      ms = ms ? (ms / gcd(ms, d)) * d : d;
      if (ms > MAX_SECONDS * 1000) return null;
    }
  }
  return ms ? ms / 1000 : null;
}

/** Seconds to watch to see everything the animations do, for measuring. */
export function motionSeconds(doc: SvgDocument): number {
  const loop = loopSeconds(doc);
  if (loop && loop <= 20) return loop;
  let longest = 0;
  for (const id of doc.animatedNodes()) for (const a of doc.animationsOf(id)) if (!a.muted) longest = Math.max(longest, (a.delay ?? 0) + a.duration);
  const own = [...doc.walk()].some((n) => (n.kind === 'text' ? /@keyframes/i.test(n.text) : /^(animate|set)/i.test(n.tag)));
  return Math.min(20, Math.max(longest * 3, own ? 10 : 0));
}

/** Pixel size whose short side is `short`, in the box's proportions. Even numbers: H.264 needs them. */
export function videoSize(box: Pick<Rect, 'width' | 'height'>, short: number): { width: number; height: number } {
  const k = Math.min(short / Math.min(box.width, box.height), MAX_SIDE / Math.max(box.width, box.height));
  const even = (v: number) => Math.max(2, Math.round((v * k) / 2) * 2);
  return { width: even(box.width), height: even(box.height) };
}

export const frameCount = (seconds: number, fps: number) => Math.max(1, Math.round(seconds * fps));
