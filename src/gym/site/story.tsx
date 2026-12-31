/** The author's story, told as a match in four quarters. */
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import '../tokens.css';
import '../home/home.css';
import './pages.css';
import { EDITOR_URL } from '../handoff';
import { Stretch } from '../Mark';
import { mode } from '../motion';
import { CONTACT, Page, URLS } from './Shell';

const PERIODS = [
  ['First quarter', 0, 1],
  ['Second quarter', 0, 14],
  ['Third quarter', 9, 14],
  ['Fourth quarter', 15, 14],
  ['Overtime', 21, 14],
] as const;

/** The typo that cost three hours, for the reader to find. */
const GOOD = ['0.87', '0.5', '-0.5', '0.87', '100', '100'];
const BAD = 2;

function Typo() {
  const [state, setState] = useState<'broken' | 'missed' | 'fixed'>('broken');
  const [took, setTook] = useState(0);
  const start = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting && !start.current) start.current = performance.now();
    }, { threshold: 0.6 });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  const fixed = state === 'fixed';
  const numbers = GOOD.map((n, i) => (i === BAD && !fixed ? '-0.05' : n));
  return (
    <div class="typo" ref={ref}>
      <svg viewBox="0 0 200 200" role="img" aria-label={fixed ? 'A gear, round again' : 'A gear, badly bent'}>
        <g transform={`matrix(${numbers.join(' ')})`}>
          <g>
            <path fill="#ffd23f" d="M-13 -78H13L17 -56L31 -50L49 -63L67 -45L53 -28L58 -14L79 -11V13L57 17L51 31L64 49L46 67L29 54L15 59L12 79H-12L-16 58L-30 52L-48 65L-66 47L-53 30L-59 16L-79 13V-11L-58 -15L-52 -29L-65 -47L-47 -65L-30 -52L-16 -58Z" />
            <circle r="22" fill="#1a1f3d" />
            {fixed && mode.value !== 'still' && <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="4s" repeatCount="indefinite" />}
          </g>
        </g>
      </svg>
      <div>
        <p class="typo-ask" aria-live="polite">
          {fixed ? `Fixed in ${took} seconds. It took me three hours.` : state === 'missed' ? 'Not that one. A clean rotation has a pair of twins and a pair of opposites.' : 'One of these numbers is wrong. Which one?'}
        </p>
        <p class="typo-code">
          matrix(
          {numbers.map((n, i) => (
            <button key={i} disabled={fixed} onClick={() => {
              if (i === BAD) {
                setTook(Math.max(1, Math.round((performance.now() - start.current) / 1000)));
                setState('fixed');
              } else setState('missed');
            }}>{n}</button>
          ))}
          )
        </p>
      </div>
    </div>
  );
}

function Story() {
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = () => {
      let n = 0;
      root.current!.querySelectorAll('.period').forEach((el, i) => {
        if (el.getBoundingClientRect().top < innerHeight * 0.55) n = i;
      });
      setAt(n);
    };
    on();
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);
  const [name, us, them] = PERIODS[at]!;
  return (
    <Page skip="Skip to the story">
      <section class="page-head">
        <h1>Designer vs. Code</h1>
        <p class="lead">The origin story of this project. It is far from perfect, but it works.</p>
      </section>
      <div class="match" ref={root}>
        <aside class="score" aria-hidden="true">
          <p class="score-period">{name}</p>
          <div><span>Designer</span><b key={`d${us}`}>{us}</b></div>
          <div><span>Code</span><b key={`c${them}`}>{them}</b></div>
        </aside>

        <div class="periods prose">
          <section class="period">
            <h2 class="h-floor">First quarter</h2>
            <p>I am a graphic designer at a big university. I help professors and experts build online courses, the kind where complex science is supposed to look, well, not boring.</p>
            <p>There is nothing quite like explaining quantum physics with static diagrams. It’s like trying to teach someone to dance by showing them a photo of a dance move.</p>
            <p>I did not need a film studio. I needed emphasis: the small movement that draws the eye to the right element and makes it feel alive. Timeline tools exist, sure. But try explaining the Krebs cycle with a timeline.</p>
          </section>

          <section class="period">
            <h2 class="h-floor">Second quarter</h2>
            <p>So I did what any reasonable person would do. I edited the SVG code by hand. Matrices, Bézier curves, keyframes. A little bounce here, a gentle pulse there, typed number by number.</p>
            <p class="two-am">2:00 <small>a.m.</small></p>
            <p>Picture it: knee-deep in code, trying to make a mitochondrion look like it is doing something interesting, and questioning every choice that led to this moment. Ninety percent of my SVG work was adding simple emphasis so that students would look at the right thing. By hand, it was maddening.</p>
            <p>One day I spent three hours on a rotation that would not work. It was a typo in the matrix. You can have a go:</p>
            <Typo />
            <p>“I’m a designer, not a mathematician,” I thought. “Why am I calculating matrices when I should be making things look good?”</p>
          </section>

          <section class="period">
            <h2 class="h-floor">Third quarter</h2>
            <p>I decided to build my own tool. The first version did everything: open an SVG, add animations, export. It also looked like this.</p>
            <figure>
              <img src="/assets/img/ugly-interface.png" alt="The first interface: plain HTML form fields and unstyled buttons around a drawing" loading="lazy" />
              <figcaption>The original interface. It worked. I was too embarrassed to show it to anyone.</figcaption>
            </figure>
            <p>So it sat on a shelf, until AI coding tools came along. I will be honest: I used a lot of AI to build this. I can make a logo look great, but ask me to invert a 3×3 matrix and I will probably cry. With Cursor and ChatGPT I had a real interface surprisingly fast, with no framework, only HTML, CSS and JavaScript, partly to see how far it could go.</p>
            <p>There was repetition and dead code in there. But I could show it to people without cringing.</p>
          </section>

          <section class="period">
            <h2 class="h-floor">Fourth quarter</h2>
            <p>Colleagues began to ask. “How did you make that so smooth?” “Can you teach me?” “Wait, you’re not coding SVGs by hand anymore?”</p>
            <p>That is when it stopped being only about my own evenings. Plenty of designers and teachers have brilliant ideas and no wish to write code for them. They all wanted the same thing: simple movement, in the right place.</p>
            <p>Along the way I also found tools that saved me hours, and wished I had known them years earlier. They are now in the <a href={URLS.tools}>equipment room</a>, so you can skip the three-hours-on-a-typo part.</p>
          </section>

          <section class="period">
            <h2 class="h-floor">Overtime</h2>
            <p>I always said I would come back one day and rewrite the whole thing properly. That is the version you are using. New engine, new editor, same idea: click a part, pick a move, done.</p>
            <p>It is still not the ultimate solution or the industry standard. There are bugs I have not met yet and features I have not thought of. It is a tool made by someone who was tired of doing things the hard way, and it gets better each time somebody tells me what is missing.</p>
            <p>I am always happy to hear about creative web projects, educational content that needs to move, and collaborations that sound like fun. I promise I am better company than my 2 a.m. coding sessions suggest.</p>
            <p>Thank you for reading this far. And if you are still typing SVG by hand in the middle of the night, please stop. Your eyes will thank you.</p>
            <div class="actions">
              <a class="paint-btn is-ink" href={EDITOR_URL}><Stretch>Open the editor</Stretch></a>
              <a class="paint-btn" href={`mailto:${CONTACT}`}><Stretch>Write to me</Stretch></a>
              <a class="paint-btn" href={URLS.coffee} target="_blank" rel="noopener noreferrer"><Stretch>Buy me a coffee</Stretch></a>
            </div>
          </section>
        </div>
      </div>
    </Page>
  );
}

render(<Story />, document.getElementById('gym')!);
