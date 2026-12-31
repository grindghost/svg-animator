import { render } from 'preact';
import { useState } from 'preact/hooks';
import '../tokens.css';
import '../home/home.css';
import './pages.css';
import { ATHLETES } from '../art/roster';
import { Figure } from '../home/Figure';
import { CONTACT, Page } from './Shell';

interface Read { title: string; by: string; url: string; note: string; who: string }

const CLASSES: { title: string; team: string; reads: Read[] }[] = [
  {
    title: 'Warm-up',
    team: 'red',
    reads: [
      { title: 'Interactive SVGs in Online Learning', by: 'Madelayne DeGrace, LinkedIn', url: 'https://linkedin.com/pulse/interactive-svgs-online-learning-madelayne-degrace/', note: 'Why a drawing that responds helps connect ideas in an online course. The closest to where this tool comes from.', who: 'beating' },
      { title: 'A Friendly Introduction to SVG', by: 'Josh W. Comeau', url: 'https://www.joshwcomeau.com/svg/friendly-introduction-to-svg/', note: 'If you only ever exported SVG files and never looked inside, begin here. You can play with every example.', who: 'squeeze' },
      { title: 'Animation for Attention and Comprehension', by: 'Nielsen Norman Group', url: 'https://www.nngroup.com/articles/animation-usability/', note: 'When movement helps people understand, and when it only gets in their way.', who: 'pulse' },
    ],
  },
  {
    title: 'Main set',
    team: 'blue',
    reads: [
      { title: 'A Guide to SVG Animations (SMIL)', by: 'Sara Soueidan, CSS-Tricks', url: 'https://css-tricks.com/guide-svg-animations-smil/', note: 'The long and complete one, about the language our files are written in. Keep it open beside the playbook’s “Inside the file”.', who: 'bounce' },
      { title: 'An Interactive Guide to SVG Paths', by: 'Josh W. Comeau', url: 'https://www.joshwcomeau.com/svg/interactive-guide-to-paths/', note: 'What M, C and A mean. After this one, path data stops looking like noise.', who: 'offset-path' },
      { title: 'Animated line drawing in SVG', by: 'Jake Archibald', url: 'https://jakearchibald.com/2013/animated-line-drawing-svg/', note: 'The dash trick that makes a line draw itself, explained by the person who made it known.', who: 'yoyo' },
    ],
  },
  {
    title: 'Cool-down',
    team: 'green',
    reads: [
      { title: 'Designing Safer Web Animation for Motion Sensitivity', by: 'Val Head, A List Apart', url: 'https://alistapart.com/article/designing-safer-web-animation-for-motion-sensitivity/', note: 'Which movements make people ill, and what to do instead. Changes how you design.', who: 'fade' },
      { title: 'prefers-reduced-motion: Sometimes less movement is more', by: 'web.dev', url: 'https://web.dev/articles/prefers-reduced-motion', note: 'How a page can ask visitors’ devices if they want movement at all.', who: 'blink' },
      { title: 'Accessible SVGs: Perfect Patterns for Screen Reader Users', by: 'Carie Fisher, Smashing Magazine', url: 'https://www.smashingmagazine.com/2021/05/accessible-svg-patterns-comparison/', note: 'The ways to describe an SVG, tested one by one with real screen readers.', who: 'blur' },
      { title: 'Accessible SVGs', by: 'Heather Migliorisi, CSS-Tricks', url: 'https://css-tricks.com/accessible-svgs/', note: 'The wider view: titles, roles, focus and links inside a drawing.', who: 'boiled' },
    ],
  },
];

/** Without a pointer to invite them, the figures simply move. */
const noHover = matchMedia('(hover: none)').matches;

function Row({ read }: { read: Read }) {
  const [on, setOn] = useState(false);
  return (
    <li>
      <a class="read" href={read.url} target="_blank" rel="noopener noreferrer"
        onPointerEnter={() => setOn(true)} onPointerLeave={() => setOn(false)} onFocus={() => setOn(true)} onBlur={() => setOn(false)}>
        <span class="read-fig"><Figure athlete={ATHLETES[read.who]!} active={on || noHover} label={false} /></span>
        <span class="read-title">{read.title}<span class="sr"> (opens in a new tab)</span></span>
        <span class="read-note"><strong>{read.by}</strong>{read.note}</span>
      </a>
    </li>
  );
}

function Articles() {
  return (
    <Page>
      <section class="page-head">
        <h1>Theory class</h1>
        <p class="lead">Ten good reads by other people, in the order we would take them, with the reason each one is here.</p>
      </section>
      {CLASSES.map((c) => (
        <section key={c.title} class={`class-row is-${c.team}`} aria-label={c.title}>
          <h2>{c.title}</h2>
          <ul>{c.reads.map((r) => <Row key={r.url} read={r} />)}</ul>
        </section>
      ))}
      <p class="room-end">Read something that belongs here? <a href={`mailto:${CONTACT}`}>Send it to us</a>.</p>
    </Page>
  );
}

render(<Articles />, document.getElementById('gym')!);
