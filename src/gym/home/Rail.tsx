import { useEffect, useRef } from 'preact/hooks';
import { mode } from '../motion';
import { ball, RADIUS, type Point } from './ball';

/**
 * The painted line. It starts under the hero, runs along the margins,
 * crosses in every `[data-cross]` gap (looping once around the whistle) and
 * ends in the hoop. Scrolling rolls the ball along it.
 */
export function Rail() {
  const svgRef = useRef<SVGSVGElement>(null);
  const baseRef = useRef<SVGPathElement>(null);
  const trailRef = useRef<SVGPathElement>(null);
  const ballRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const svg = svgRef.current!;
    const base = baseRef.current!;
    const trail = trailRef.current!;
    const main = svg.parentElement!;
    ball.attach(ballRef.current);
    let total = 0;
    let keys: [scroll: number, length: number][] = [];

    const lengthAt = (scroll: number) => {
      for (let i = 1; i < keys.length; i++) {
        const [s0, l0] = keys[i - 1]!;
        const [s1, l1] = keys[i]!;
        if (scroll <= s1) return l0 + (l1 - l0) * Math.max(0, (scroll - s0) / Math.max(1, s1 - s0));
      }
      return total;
    };

    const layout = () => {
      const box = main.getBoundingClientRect();
      const rel = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height };
      };
      const W = box.width;
      const vh = innerHeight;
      const m = Math.max(13, Math.min(42, W * 0.026));
      const R = W < 760 ? 13 : 46;
      svg.setAttribute('width', String(W));
      svg.setAttribute('height', String(box.height));

      let d = '';
      const mark = (): number => {
        base.setAttribute('d', d);
        return base.getTotalLength();
      };
      const next: typeof keys = [];
      let side: 'l' | 'r' = 'l';
      const crosses = [...main.querySelectorAll<HTMLElement>('[data-cross]')];
      crosses.forEach((el, i) => {
        const r = rel(el);
        const loop = el.dataset.cross === 'loop';
        const y = loop ? r.y + 60 : r.y + r.h / 2;
        const dir = side === 'l' ? 1 : -1;
        const x0 = side === 'l' ? m : W - m;
        const x1 = side === 'l' ? W - m : m;
        let from: number;
        if (i === 0) {
          d = `M-40 ${y}`;
          from = 0;
        } else {
          d += `L${x0} ${y - R}`;
          from = mark();
          d += `A${R} ${R} 0 0 ${dir > 0 ? 0 : 1} ${x0 + dir * R} ${y}`;
        }
        if (loop) {
          const c = rel(el.querySelector('[data-loop]')!);
          const cx = c.x + c.w / 2;
          const rad = (c.y + c.h / 2 - y);
          d += `L${cx} ${y}A${rad} ${rad} 0 0 ${dir > 0 ? 1 : 0} ${cx} ${y + rad * 2}A${rad} ${rad} 0 0 ${dir > 0 ? 1 : 0} ${cx} ${y}`;
        }
        d += `L${x1 - dir * R} ${y}A${R} ${R} 0 0 ${dir > 0 ? 1 : 0} ${x1} ${y + R}`;
        const to = mark();
        const extra = loop ? 0.12 : 0;
        next.push([i === 0 ? 0 : y - vh * 0.82, from], [i === 0 ? Math.max(180, y - vh * 0.4) : y - vh * (0.3 - extra), to]);
        side = side === 'l' ? 'r' : 'l';
      });

      const hoop = main.querySelector('[data-hoop]');
      if (hoop) {
        const h = rel(hoop);
        const cx = h.x + h.w / 2;
        const cy = h.y + h.h / 2;
        const dir = side === 'l' ? 1 : -1;
        const x0 = side === 'l' ? m : W - m;
        d += `L${x0} ${cy - R}`;
        const from = mark();
        d += `A${R} ${R} 0 0 ${dir > 0 ? 0 : 1} ${x0 + dir * R} ${cy}L${cx} ${cy}`;
        const end = Math.min(document.documentElement.scrollHeight - vh - 4, cy - vh * 0.42);
        next.push([end - vh * 0.34, from], [end, mark()]);
      }
      base.setAttribute('d', d);
      trail.setAttribute('d', d);
      total = base.getTotalLength();
      trail.style.strokeDasharray = `${total}`;
      // Scroll positions must only grow, whatever the section heights.
      for (let i = 1; i < next.length; i++) next[i]![0] = Math.max(next[i]![0], next[i - 1]![0] + 1);
      keys = next;
      update();
    };

    let queued = 0;
    const update = () => {
      queued = 0;
      const len = lengthAt(scrollY);
      trail.style.strokeDashoffset = `${total - len}`;
      const p = base.getPointAtLength(len);
      const point: Point = { x: p.x, y: p.y };
      ball.railPoint = () => point;
      const inHoop = total > 0 && len >= total - 2;
      main.classList.toggle('is-scored', inHoop);
      if (scrollY > 90 && ball.place === 'title') {
        ball.place = 'rail';
        // The target keeps moving while the ball is in the air.
        ball.hop(() => ball.railPoint(), { ms: 420, height: 90 });
      } else if (scrollY <= 90 && ball.place === 'rail') {
        ball.place = 'title';
        main.dispatchEvent(new CustomEvent('gym:ball-home'));
      }
      if (ball.place === 'rail' && !ball.busy) ball.set(point, inHoop ? 0.72 : 1);
    };
    const onScroll = () => {
      queued ||= requestAnimationFrame(update);
    };

    const observer = new ResizeObserver(layout);
    observer.observe(main);
    addEventListener('scroll', onScroll, { passive: true });
    void document.fonts.ready.then(layout);
    return () => {
      observer.disconnect();
      removeEventListener('scroll', onScroll);
      cancelAnimationFrame(queued);
      ball.stop();
      ball.attach(null);
    };
  }, []);

  mode.value; // re-render keeps the ball's class in step with the freeze button
  return (
    <>
      <svg ref={svgRef} class="rail" aria-hidden="true">
        <path ref={baseRef} class="rail-line" />
        <path ref={trailRef} class="rail-trail" />
      </svg>
      <div ref={ballRef} class="ball" aria-hidden="true" style={{ '--r': `${RADIUS()}px` }}>
        <svg viewBox="-10 -10 20 20">
          <circle r="10" fill="#e5402a" />
          <circle cx="3.800" cy="-3.800" r="2.800" fill="#fff9ee" />
        </svg>
      </div>
    </>
  );
}
