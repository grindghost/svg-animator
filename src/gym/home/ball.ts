/**
 * The one ball of the page. In the hero it hops from letter to letter, like
 * the bouncing ball of old singalong films; past the hero it rolls on the
 * painted line at the pace of the scroll, down to the hoop.
 */
import { mode } from '../motion';

export interface Point {
  x: number;
  y: number;
}

interface Hop {
  from: Point;
  to: () => Point;
  start: number;
  ms: number;
  height: number;
  land?: () => void;
}

export const RADIUS = () => (innerWidth < 760 ? 11 : 17);

class Ball {
  private el: HTMLElement | null = null;
  private hopping: Hop | null = null;
  private frame = 0;
  private turn = 0;
  pos: Point = { x: -60, y: 0 };
  place: 'title' | 'rail' = 'title';
  /** Where the ball sits on the line for the current scroll. */
  railPoint: () => Point = () => this.pos;

  attach(el: HTMLElement | null): void {
    this.el = el;
  }

  get busy(): boolean {
    return this.hopping !== null;
  }

  set(p: Point, scale = 1): void {
    this.turn += (p.x - this.pos.x + (p.y - this.pos.y)) * 1.6;
    this.pos = p;
    if (this.el) this.el.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${this.turn}deg) scale(${scale})`;
  }

  /** One arc to a (possibly moving) target. */
  hop(to: () => Point, opts: { ms?: number; height?: number; land?: () => void } = {}): void {
    if (mode.value === 'still') {
      this.hopping = null;
      this.set(to());
      return;
    }
    const end = to();
    const dist = Math.hypot(end.x - this.pos.x, end.y - this.pos.y);
    this.hopping = {
      from: { ...this.pos },
      to,
      start: performance.now(),
      ms: opts.ms ?? Math.min(720, 260 + dist * 0.45),
      height: opts.height ?? Math.min(150, 34 + dist * 0.28),
      land: opts.land,
    };
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.step);
  }

  stop(): void {
    this.hopping = null;
    cancelAnimationFrame(this.frame);
  }

  private step = (now: number): void => {
    const h = this.hopping;
    if (!h) return;
    const t = Math.min(1, Math.max(0, (now - h.start) / h.ms));
    const to = h.to();
    this.set({
      x: h.from.x + (to.x - h.from.x) * t,
      y: h.from.y + (to.y - h.from.y) * t - 4 * h.height * t * (1 - t),
    });
    if (t < 1) {
      this.frame = requestAnimationFrame(this.step);
      return;
    }
    this.hopping = null;
    h.land?.();
  };
}

export const ball = new Ball();
