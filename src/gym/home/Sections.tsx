import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { docVersion, doc } from '@/state/editor';
import { serializeDocument } from '@/io/serialize';
import { EDITOR_URL, openFileInEditor, pickFile } from '../handoff';
import { Mark, Stretch } from '../Mark';
import { C, type Athlete } from '../art/roster';
import { mode } from '../motion';
import { Figure } from './Figure';
import { lessonFile, lessonName, moving } from './lesson';

export const Gap = () => <div class="gap" data-cross="" />;

// ---------- Take it home ----------

/** The practice drawing, as the file one would download: code on one side, a plain <img> of it on the other. */
export function TakeHome() {
  const [src, setSrc] = useState('');
  const [text, setText] = useState('');
  const [bytes, setBytes] = useState(0);
  const version = docVersion.value;
  const plays = moving();
  const frozen = mode.value === 'still';
  useEffect(() => {
    if (doc.isEmpty) return;
    // Measured on the live drawing, so wait for it to be laid out.
    const frame = requestAnimationFrame(() => {
      const file = lessonFile(false);
      setText(file);
      // What the download weighs, editor notes included.
      setBytes(new Blob([lessonFile()]).size);
      setSrc(`data:image/svg+xml,${encodeURIComponent(frozen ? serializeDocument(doc, { metadata: false }) : file)}`);
    });
    return () => cancelAnimationFrame(frame);
  }, [version, frozen]);

  const lines = useMemo(() => pickLines(text), [text]);
  const size = (bytes / 1024).toFixed(1);
  return (
    <section class="home-file" aria-labelledby="file-title">
      <div class="file-copy">
        <h2 id="file-title" class="h-floor">It leaves on its own two&nbsp;feet.</h2>
        <p class="lead">
          The export is one ordinary SVG. The motion is written inside it, in the format’s own animation tags. No JavaScript, no player, no library to load next to it.
        </p>
        <p>Open it again in the editor and every move is still there to adjust.</p>
      </div>
      <figure class="file-print">
        {src && <img src={src} alt={`${lessonName.value}, playing as a plain image`} />}
        <figcaption>
          <strong>{lessonName.value}</strong>
          <span>{size} KB, shown here with a plain &lt;img&gt; tag</span>
        </figcaption>
      </figure>
      <pre class="file-code" tabIndex={0} aria-label="Code of the exported file">
        {lines.map((l, i) => (
          <span key={i} class={/<animate/.test(l) ? 'is-move' : undefined}>
            {l + '\n'}
          </span>
        ))}
      </pre>
      {!plays && <p class="file-empty">Give a part a move above and its animation tags appear here.</p>}
    </section>
  );
}

/** Show the head of the file and the part around the animation; the rest is just drawing. */
function pickLines(text: string): string[] {
  const all = text.replace(/></g, '>\n<').split('\n').map((l) => l.trim()).filter(Boolean);
  const first = all.findIndex((l) => l.includes('<animate'));
  if (first < 0) return [...all.slice(0, 9), '…'];
  const from = Math.max(1, first - 1);
  return [all[0]!, ...(from > 1 ? ['…'] : []), ...all.slice(from, from + 10), '…', '</svg>'];
}

// ---------- House rules ----------

const RULES: [string, string][] = [
  ['NO ACCOUNT', 'The door is open. Nothing to sign, nothing to remember.'],
  ['NO UPLOAD', 'Your browser reads the file. It is never sent anywhere.'],
  ['NO TIMELINE', 'You choose a move, not keyframes.'],
  ['NO CODE', 'Unless you like reading it. It is there too.'],
  ['NO BILL', 'Free. The coffee jar is in the footer.'],
];

/** Each rule stretches across the floor as it comes into view. */
export function Rules() {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const rows = [...ref.current!.querySelectorAll<HTMLElement>('.rule-big')];
    let full: number[] = [];
    let queued = 0;
    const measure = () => {
      full = rows.map((row) => {
        const text = row.firstElementChild as HTMLElement;
        const room = row.clientWidth;
        row.style.fontSize = '';
        let lo = 50;
        let hi = 150;
        for (let i = 0; i < 8; i++) {
          const mid = (lo + hi) / 2;
          row.style.fontStretch = `${mid}%`;
          if (text.getBoundingClientRect().width > room) hi = mid;
          else lo = mid;
        }
        // Too short to fill the floor even at full stretch: a bigger size does the rest.
        row.style.fontStretch = `${lo}%`;
        const width = text.getBoundingClientRect().width;
        if (width < room * 0.985) row.style.fontSize = `${(parseFloat(getComputedStyle(row).fontSize) * room * 0.995) / width}px`;
        return lo;
      });
      paint();
    };
    const paint = () => {
      queued = 0;
      rows.forEach((row, i) => {
        const r = row.getBoundingClientRect();
        const t = mode.value === 'still' ? 1 : Math.max(0, Math.min(1, (innerHeight * 0.98 - r.top) / (innerHeight * 0.42)));
        const eased = 1 - (1 - t) ** 3;
        row.style.fontStretch = `${50 + ((full[i] ?? 100) - 50) * eased}%`;
      });
    };
    const onScroll = () => {
      const r = ref.current!.getBoundingClientRect();
      if (r.top < innerHeight && r.bottom > 0) queued ||= requestAnimationFrame(paint);
    };
    void document.fonts.load('900 100px "Anybody Caps"').then(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(ref.current!);
    addEventListener('scroll', onScroll, { passive: true });
    return () => {
      ro.disconnect();
      removeEventListener('scroll', onScroll);
      cancelAnimationFrame(queued);
    };
  }, []);
  return (
    <section class="rules" aria-label="House rules">
      <ul ref={ref}>
        {RULES.map(([big, small]) => (
          <li key={big}>
            <strong class="rule-big"><span>{big}</span></strong>
            <span class="rule-small">{small}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- Story ----------

/** One dancer, built from the same few shapes in each pose, on a 200-unit scene. */
const dancer = (color: string, limbs: string) =>
  `<g transform="translate(100 124)" color="${color}"><path d="${limbs}" fill="none" stroke="currentColor" stroke-width="15" stroke-linejoin="round" stroke-linecap="round"/><path d="M-19 -60H19L11 6H-11Z" fill="currentColor"/><circle cy="-85" r="17" fill="currentColor"/></g>`;

const PHOTO = dancer('#1a1f3d', 'M0 0L-18 32L-32 62M0 0L18 32L22 64M-10 -52L-32 -30L-44 -54M10 -52L32 -30L40 -4');
const DANCE: Athlete[] = [
  { type: 'bounce-alt', name: 'Hopping', params: { height: 34 }, duration: 0.9, move: dancer(C.red, 'M0 0L-34 14L-26 50M0 0L12 34L8 66M-10 -52L-36 -62L-50 -94M10 -52L36 -62L52 -94') },
  { type: 'metronome', name: 'Swinging', params: { angle: 14 }, duration: 1.8, anchor: { x: 0.5, y: 1 }, move: dancer(C.blue, 'M0 0L-12 34L-8 66M0 0L38 -2L58 26M-10 -52L-40 -44L-66 -62M10 -52L30 -80L24 -112') },
  { type: 'bounce', name: 'Jumping', params: { height: 44, squash: 0.2 }, duration: 1.1, move: dancer(C.green, 'M0 0L-40 6L-66 -14M0 0L38 8L62 -14M-10 -52L-36 -74L-38 -108M10 -52L36 -74L40 -108') },
  { type: 'skew', name: 'Shimmying', params: { skewAmount: 10, axis: 'x' }, duration: 0.9, move: dancer(C.ink, 'M0 0L-24 28L-10 64M0 0L24 28L12 64M-10 -52L-38 -32L-16 -14M10 -52L38 -32L16 -14') },
];

export function Story() {
  const ref = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(0);
  useEffect(() => {
    let timer = 0;
    // The dance starts one dancer at a time, and stops when out of sight.
    const io = new IntersectionObserver(
      ([e]) => {
        clearInterval(timer);
        if (e?.isIntersecting) timer = window.setInterval(() => setUp((n) => Math.min(DANCE.length, n + 1)), 420);
        else setUp(0);
      },
      { threshold: 0.35 },
    );
    io.observe(ref.current!);
    return () => {
      clearInterval(timer);
      io.disconnect();
    };
  }, []);
  return (
    <section class="story" aria-labelledby="story-title">
      <h2 id="story-title" class="sr">Where it comes from</h2>
      <blockquote>
        <p>It’s like trying to teach someone to dance by showing them a photo of a dance move.</p>
      </blockquote>
      <div ref={ref} class="dance" role="img" aria-label="A dancer frozen in a photo, next to four who are really dancing">
        <svg class="photo" viewBox="0 0 200 200" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<path d="M8 -6H192V214H8Z" fill="#fff9ee"/><path d="M20 6H180V190H20Z" fill="#9accff"/>${PHOTO}` }} />
        {DANCE.map((d, i) => (
          <Figure key={d.type} athlete={d} active={up > i && mode.value !== 'still'} label={false} />
        ))}
      </div>
      <p class="story-text">
        That was the problem with static diagrams, for a graphic designer who builds online courses at a university. Ninety percent of the SVG work was adding a small bounce or a gentle pulse so students would look at the right thing, typed by hand at 2&nbsp;a.m. This tool replaced the typing.
      </p>
      <a class="floor-link" href="/origin-story.html"><Stretch>Read the origin story</Stretch></a>
    </section>
  );
}

// ---------- The hoop ----------

/** Seen from above: the rim is the drop zone. */
export function Hoop({ onError }: { onError: (m: string) => void }) {
  const open = (files: Iterable<File>) => void openFileInEditor(files).then((e) => e && onError(e));
  return (
    <section class="hoop-zone" aria-labelledby="hoop-title">
      <div class="hoop-copy">
        <h2 id="hoop-title" class="h-zone">Your drawing is&nbsp;up.</h2>
        <p class="lead">Drop an SVG in the hoop, or anywhere on this page. It opens in the editor, ready to move.</p>
        <div class="actions">
          <a class="paint-btn is-light" href={EDITOR_URL}><Stretch>Start with a blank floor</Stretch></a>
        </div>
      </div>
      <button class="hoop" data-hoop="" onClick={() => pickFile(open)}>
        <HoopArt />
        <span class="hoop-label"><Stretch>Choose an SVG</Stretch></span>
      </button>
    </section>
  );
}

export const HoopArt = () => (
  <svg viewBox="-150 -150 300 300" aria-hidden="true">
    <circle r="112" fill="#141831" />
    <g class="net" fill="none" stroke="#fff9ee" stroke-width="3">
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d="M0 -108Q34 -78 26 -44M0 -108Q-34 -78 -26 -44" transform={`rotate(${i * 30})`} />
      ))}
      <circle r="50" />
    </g>
    <circle class="rim" r="116" fill="none" stroke="#ff7a3d" stroke-width="16" />
  </svg>
);

// ---------- Footer ----------

export function Footer() {
  return (
    <footer class="foot">
      <div class="foot-brand">
        <Mark size={52} />
        <p>SVG Animator</p>
      </div>
      <nav aria-label="Site">
        <a href={EDITOR_URL}>Editor</a>
        <a href="/documentation.html">Documentation</a>
        <a href="/tools.html">Tools and resources</a>
        <a href="/articles.html">Articles</a>
        <a href="/origin-story.html">Origin story</a>
      </nav>
      <nav aria-label="Contact and legal">
        <a href="mailto:contact@svg-animator.com">Contact</a>
        <a href="https://buymeacoffee.com/cwz3xh98n" target="_blank" rel="noopener noreferrer">Buy me a coffee</a>
        <a href="/privacy-policy.html">Privacy policy</a>
        <a href="/terms-of-service.html">Terms of service</a>
        <a href="/editor.html">Previous editor (v1)</a>
      </nav>
    </footer>
  );
}
