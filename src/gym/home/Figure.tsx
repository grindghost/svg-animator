import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Athlete } from '../art/roster';
import { athleteMarkup, mode, traceOf } from '../motion';

/**
 * An athlete. At rest it is frozen on the first frame with the trace of its
 * move around it; invited (`active`), it moves; dismissed, it finishes its
 * repetition before standing still again.
 */
export function Figure({ athlete, active, label = true }: { athlete: Athlete; active: boolean; label?: boolean }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const probeRef = useRef<SVGGElement>(null);
  const [html, setHtml] = useState<{ back: string; body: string; trace: string[] } | null>(null);
  const [visible, setVisible] = useState(false);
  const [moving, setMoving] = useState(false);
  const w = athlete.w ?? 200;

  useLayoutEffect(() => {
    // The probe is only there until the first measure.
    if (!probeRef.current) return;
    const b = probeRef.current.getBBox();
    const box = { x: b.x, y: b.y, width: b.width, height: b.height };
    setHtml({ ...athleteMarkup(athlete, box), trace: traceOf(athlete, box) });
  }, [athlete]);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { rootMargin: '60px' });
    io.observe(svgRef.current!);
    return () => io.disconnect();
  }, []);

  const run = active && visible;
  const still = mode.value === 'still';
  useEffect(() => {
    const svg = svgRef.current!;
    if (!html) return;
    if (run) {
      svg.unpauseAnimations();
      setMoving(true);
      return;
    }
    const cycle = athlete.duration ?? 1;
    const at = svg.getCurrentTime();
    const rest = () => {
      svg.pauseAnimations();
      svg.setCurrentTime(0);
      setMoving(false);
    };
    if (still || !visible || at === 0) return rest();
    const left = cycle - (at % cycle);
    const timer = setTimeout(rest, left * 1000);
    return () => clearTimeout(timer);
  }, [run, still, visible, html]);

  return (
    <svg
      ref={svgRef}
      class={`figure${moving ? ' is-moving' : ''}`}
      viewBox={`0 0 ${w} 200`}
      role={label ? 'img' : undefined}
      aria-label={label ? athlete.name : undefined}
      aria-hidden={label ? undefined : 'true'}
    >
      {!html && <g ref={probeRef} style={{ visibility: 'hidden' }} dangerouslySetInnerHTML={{ __html: athlete.move }} />}
      {html && (
        <>
          <g dangerouslySetInnerHTML={{ __html: html.back }} />
          <g class="trace" dangerouslySetInnerHTML={{ __html: html.trace.map((t) => `<g transform="${t}">${athlete.move}</g>`).join('') }} />
          <g dangerouslySetInnerHTML={{ __html: html.body }} />
        </>
      )}
    </svg>
  );
}
