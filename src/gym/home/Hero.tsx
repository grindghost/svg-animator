import { useEffect, useRef, useState } from 'preact/hooks';
import { ATHLETES, MOVE_COUNT } from '../art/roster';
import { EDITOR_URL, openFileInEditor, pickFile } from '../handoff';
import { isTouch, mode, perform } from '../motion';
import { Stretch } from '../Mark';
import { ball, RADIUS, type Point } from './ball';
import { Figure } from './Figure';

const WIDE = ['GYM CLASS', 'FOR DRAWINGS'];
const NARROW = ['GYM', 'CLASS', 'FOR', 'DRAWINGS'];

const LINEUP: { type: string; spot: string }[] = [
  { type: 'metronome', spot: 'red' },
  { type: 'bounce-alt', spot: 'blue' },
  { type: 'swim', spot: 'red' },
  { type: 'fade', spot: 'green' },
];

/** What a letter does when the ball lands on it, or when it is pressed. */
const TRICKS = ['tremble', 'skew', 'metronome', 'flip-horizontal', 'squeeze', 'beating', 'spin', 'bounce-alt'] as const;

export function Hero({ onError }: { onError: (m: string) => void }) {
  const narrow = useNarrow();
  const lines = narrow ? NARROW : WIDE;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [up, setUp] = useState(-1);

  // Give every line the same cap height and let the width axis fill the floor.
  useEffect(() => {
    const title = titleRef.current!;
    const rows = [...title.querySelectorAll<HTMLElement>('.hero-line')];
    const fit = () => {
      const room = title.clientWidth;
      const widths = (stretch: number) => rows.map((r) => ((r.style.fontStretch = `${stretch}%`), r.firstElementChild!.getBoundingClientRect().width));
      title.style.fontSize = '100px';
      const tight = Math.max(...widths(narrow ? 62 : 78));
      const size = Math.min((100 * room) / tight, innerHeight * (narrow ? 0.17 : 0.3));
      title.style.fontSize = `${size}px`;
      for (const row of rows) {
        let lo = 50;
        let hi = 150;
        for (let i = 0; i < 9; i++) {
          const mid = (lo + hi) / 2;
          row.style.fontStretch = `${mid}%`;
          if (row.firstElementChild!.getBoundingClientRect().width > room) hi = mid;
          else lo = mid;
        }
        row.style.fontStretch = `${lo}%`;
      }
    };
    fit();
    let width = innerWidth;
    const onResize = () => {
      if (innerWidth === width) return;
      width = innerWidth;
      fit();
    };
    void document.fonts.load('900 100px "Anybody Caps"').then(fit);
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, [lines]);

  // The bouncing ball: one read-through of the title, then it waits for you.
  useEffect(() => {
    const title = titleRef.current!;
    const main = title.closest('main')!;
    const letters = [...title.querySelectorAll<HTMLElement>('.letter')];
    let cancelled = false;
    let resting = letters.length - 1;

    const top = (el: HTMLElement): Point => {
      const box = main.getBoundingClientRect();
      const r = el.parentElement!.getBoundingClientRect();
      return { x: r.left - box.left + r.width / 2, y: r.top - box.top - RADIUS() };
    };
    const squash = (el: HTMLElement) => {
      if (mode.value === 'still') return;
      el.style.transformOrigin = '50% 100%';
      el.animate(
        [
          { transform: 'scale(1, 1)' },
          { transform: 'scale(1.1, 0.66)', offset: 0.22, easing: 'cubic-bezier(.2,.8,.3,1)' },
          { transform: 'scale(0.96, 1.08)', offset: 0.55 },
          { transform: 'scale(1, 1)' },
        ],
        { duration: 420, easing: 'ease-out' },
      );
    };
    const jump = (i: number, then?: () => void, ms?: number) => {
      resting = i;
      const el = letters[i]!;
      ball.hop(() => top(el), {
        ms,
        height: ms ? 46 : undefined,
        land: () => {
          squash(el);
          then?.();
        },
      });
    };

    const read = (i: number) => {
      if (cancelled || ball.place !== 'title') return;
      if (i >= letters.length) return;
      const firstOfLine = i > 0 && letters[i]!.closest('.hero-line') !== letters[i - 1]!.closest('.hero-line');
      jump(i, () => read(i + 1), firstOfLine ? 520 : 235);
    };
    const start = () => {
      if (cancelled) return;
      if (scrollY > 90) return;
      if (mode.value === 'still') {
        ball.set(top(letters[resting]!));
        return;
      }
      const first = top(letters[0]!);
      ball.set({ x: first.x - 90, y: first.y - 220 });
      read(0);
    };
    void document.fonts.load('900 100px "Anybody Caps"').then(() => setTimeout(start, 350));

    const home = () => jump(resting);
    main.addEventListener('gym:ball-home', home);

    const cleanups = letters.map((el, i) => {
      const slot = el.parentElement!;
      const enter = () => {
        if (ball.place === 'title' && mode.value !== 'still') jump(i);
      };
      const press = () => perform(el, TRICKS[i % TRICKS.length]!, { intensity: 5 }, undefined, 1);
      slot.addEventListener('pointerenter', enter);
      slot.addEventListener('click', press);
      return () => {
        slot.removeEventListener('pointerenter', enter);
        slot.removeEventListener('click', press);
      };
    });
    const onResize = () => ball.place === 'title' && !ball.busy && ball.set(top(letters[resting]!));
    addEventListener('resize', onResize);
    return () => {
      cancelled = true;
      cleanups.forEach((f) => f());
      main.removeEventListener('gym:ball-home', home);
      removeEventListener('resize', onResize);
    };
  }, [lines]);

  // Roll call: each one in line does one repetition, in turn.
  useEffect(() => {
    if (mode.value === 'still') return;
    const timers = LINEUP.map((_, i) => setTimeout(() => setUp(i), 3600 + i * 1300));
    timers.push(setTimeout(() => setUp(-1), 3600 + LINEUP.length * 1300));
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <section class="hero" aria-labelledby="hero-title">
      <CourtLines narrow={narrow} />
      <h1 id="hero-title" ref={titleRef} class="hero-title" aria-label="Gym class for drawings">
        {lines.map((line) => (
          <span class="hero-line" key={line} aria-hidden="true">
            <span class="hero-fit">
              {[...line].map((ch, i) =>
                ch === ' ' ? (
                  <span class="letter-space" key={i} />
                ) : (
                  <span class="letter-slot" key={i}>
                    <span class="letter">{ch}</span>
                  </span>
                ),
              )}
            </span>
          </span>
        ))}
      </h1>
      <div class="hero-foot">
        <div class="hero-copy">
          <p class="lead">
            Open an SVG, click any part of it, pick one of {MOVE_COUNT} moves. You leave with one file that animates by itself.
          </p>
          <div class="actions">
            <a class="paint-btn is-ink" href={EDITOR_URL}>
              <Stretch>Open the editor</Stretch>
            </a>
            <button class="paint-btn" onClick={() => pickFile((files) => void openFileInEditor(files).then((e) => e && onError(e)))}>
              <Stretch>Bring an SVG</Stretch>
            </button>
          </div>
          <p class="hero-note">Free, no account, and your file never leaves your browser.</p>
        </div>
        <ul class="lineup" aria-label="Some of the class">
          {LINEUP.map(({ type, spot }, i) => (
            <li
              key={type}
              class={`spot is-${spot}`}
              onPointerEnter={(e) => e.pointerType !== 'touch' && setUp(i)}
              onPointerLeave={(e) => e.pointerType !== 'touch' && setUp((n) => (n === i ? -1 : n))}
              onClick={(e) => isTouch(e) && setUp((n) => (n === i ? -1 : i))}
            >
              <Figure athlete={ATHLETES[type]!} active={mode.value === 'all' || (mode.value === 'free' && up === i)} />
            </li>
          ))}
        </ul>
      </div>
      <div class="hero-baseline" data-cross="" />
    </section>
  );
}

/** Lines of other sports, painted over one another as in any school gym. */
const CourtLines = ({ narrow }: { narrow: boolean }) =>
  narrow ? (
    // On a phone the text takes the whole width: keep the paint behind the title only.
    <svg class="court-lines" viewBox="0 0 375 420" aria-hidden="true" fill="none">
      <circle cx="262" cy="254" r="146" stroke="#1f40cc" stroke-width="6" />
      <path d="M-10 132H90A122 122 0 0 1 90 376H-10" stroke="#0b6e4f" stroke-width="6" />
    </svg>
  ) : (
    <svg class="court-lines" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMin slice" aria-hidden="true" fill="none">
      <circle cx="1010" cy="470" r="330" stroke="#1f40cc" stroke-width="9" />
      <path d="M1010 140V800" stroke="#1f40cc" stroke-width="9" />
      <path d="M-700 210H420A290 290 0 0 1 420 790H-700" stroke="#0b6e4f" stroke-width="9" />
    </svg>
  );

function useNarrow(): boolean {
  const [narrow, set] = useState(() => innerWidth < 760);
  useEffect(() => {
    const q = matchMedia('(max-width: 759px)');
    const on = () => set(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return narrow;
}
