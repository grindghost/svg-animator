import type { ComponentChildren } from 'preact';
import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import '../tokens.css';
import '../home/home.css';
import '../site/pages.css';
import './docs.css';
import { ANIMATIONS } from '@/anim/catalog';
import { EDITOR_URL } from '../handoff';
import { Stretch } from '../Mark';
import { CONTACT, Page } from '../site/Shell';
import { CHAPTERS, FIXES, MOVES, SHORTCUTS, type ChapterId } from './book';
import { FirstMinute, keyLabel, Keyboard, KindMeter, MoveBook, OriginLab, Parts, PathPad, Relay, Stack, XRay } from './Demos';
import { Hero } from './Hero';
import { Code } from './live';

const K = ({ children }: { children: string }) => <kbd>{keyLabel(children).join(' ')}</kbd>;

function Chapter({ id, lead, children }: { id: ChapterId; lead: ComponentChildren; children: ComponentChildren }) {
  const i = CHAPTERS.findIndex(([c]) => c === id);
  return (
    <section class="chapter" id={id} aria-labelledby={`${id}-title`}>
      <header>
        <h2 id={`${id}-title`} class="h-floor">{CHAPTERS[i]![1]}</h2>
        <p class="lead">{lead}</p>
      </header>
      {children}
    </section>
  );
}

// ---------- Finding things ----------

interface Hit { href: string; title: string; where: string; text: string }

const INDEX: Hit[] = [
  ...CHAPTERS.map(([id, title, words]) => ({ href: `#${id}`, title, where: 'Chapter', text: words })),
  ...ANIMATIONS.filter((a) => MOVES[a.type]).map((a) => ({ href: `#move-${a.type}`, title: a.label, where: `${a.group} move`, text: `${MOVES[a.type]!.use} ${a.params.map((p) => p.label).join(' ')}` })),
  ...FIXES.map(([id, q, a]) => ({ href: `#fix-${id}`, title: q, where: 'Fix', text: a })),
  ...SHORTCUTS.flatMap((g) => g.keys.map(([k, does]) => ({ href: '#keys', title: does, where: keyLabel(k).join(' '), text: `${g.group} shortcut` }))),
];

function search(q: string): Hit[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return INDEX.map((h) => {
    const title = h.title.toLowerCase();
    const text = `${h.text} ${h.where}`.toLowerCase();
    const score = words.every((w) => title.includes(w) || text.includes(w)) ? words.reduce((s, w) => s + (title.startsWith(w) ? 4 : title.includes(w) ? 3 : 1), 0) : 0;
    return { h, score };
  }).filter((r) => r.score).sort((a, b) => b.score - a.score).slice(0, 8).map((r) => r.h);
}

function Finder() {
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => search(q), [q]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || (e.target as HTMLElement).closest('input, select, textarea')) return;
      e.preventDefault();
      input.current?.focus();
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);
  return (
    <div class="finder" onKeyDown={(e) => {
      if (e.key === 'Escape') {
        setQ('');
        input.current?.focus();
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const links = [...e.currentTarget.querySelectorAll<HTMLElement>('input, a')];
      const next = links[links.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) {
        e.preventDefault();
        next.focus();
      }
    }}>
      <input ref={input} type="search" value={q} placeholder="Find a move, a key, a fix" aria-label="Search the playbook" aria-keyshortcuts="/" onInput={(e) => setQ(e.currentTarget.value)} />
      <p class="sr" role="status">{q && `${hits.length} results`}</p>
      {q.trim() && (
        <ul>
          {hits.map((h, i) => (
            <li key={i}><a href={h.href} onClick={() => setQ('')}><strong>{h.title}</strong> <span>{h.where}</span></a></li>
          ))}
          {!hits.length && <li class="finder-none">Nothing under that name. Try a simpler word.</li>}
        </ul>
      )}
    </div>
  );
}

/** Chapter list. The ball sits on the chapter being read. */
function Contents() {
  const [at, setAt] = useState(0);
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      let n = 0;
      CHAPTERS.forEach(([id], i) => {
        if (document.getElementById(id)!.getBoundingClientRect().top < innerHeight * 0.4) n = i;
      });
      setAt(n);
    };
    const on = () => (raf ||= requestAnimationFrame(read));
    read();
    addEventListener('scroll', on, { passive: true });
    return () => {
      removeEventListener('scroll', on);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <ol style={{ '--at': at }}>
      {CHAPTERS.map(([id, title], i) => <li key={id}><a href={`#${id}`} aria-current={i === at ? 'true' : undefined}>{title}</a></li>)}
    </ol>
  );
}

/** Opens the answer a link points to. */
function useFixLinks() {
  useEffect(() => {
    const on = () => {
      const el = location.hash.startsWith('#fix-') ? document.getElementById(location.hash.slice(1)) : null;
      if (el instanceof HTMLDetailsElement) {
        el.open = true;
        el.scrollIntoView({ block: 'center' });
      }
    };
    on();
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
}

// ---------- The book ----------

const IMG = `<img src="heart.svg" alt="A beating heart" width="320" height="320">`;
const CALM = `<picture>
  <source srcset="heart-still.svg" media="(prefers-reduced-motion: reduce)">
  <img src="heart.svg" alt="A beating heart" width="320" height="320">
</picture>`;

function Playbook() {
  const [error, setError] = useState('');
  useFixLinks();
  return (
    <Page skip="Skip to the playbook">
      <Hero onError={setError} />
      <div class="book">
        <aside class="contents" aria-label="Contents">
          <Finder />
          <nav aria-label="Chapters"><Contents /></nav>
          <details class="contents-small">
            <summary>Chapters</summary>
            <nav aria-label="Chapters"><ol>{CHAPTERS.map(([id, t]) => <li key={id}><a href={`#${id}`} onClick={(e) => e.currentTarget.closest('details')?.removeAttribute('open')}>{t}</a></li>)}</ol></nav>
          </details>
        </aside>

        <div class="chapters">
          <Chapter id="first-minute" lead="Five steps, and you have done all there is to do. Click through them.">
            <FirstMinute />
            <p><a class="floor-link" href={EDITOR_URL}><Stretch>Do it for real</Stretch></a></p>
          </Chapter>

          <Chapter id="prepare" lead="The editor can only move what it can pick up. A drawing made of separate, named parts is half the work.">
            <Parts />
            <div class="prose cols">
              <div>
                <h3>Before you export</h3>
                <ul>
                  <li><strong>Group what moves together.</strong> A wheel and its spokes, an arm and its hand.</li>
                  <li><strong>Name your layers.</strong> “left-lung” is easier to find than “path 47”.</li>
                  <li><strong>Draw what is hidden.</strong> When the arm lifts, we see the shoulder behind it.</li>
                  <li><strong>Leave room.</strong> A part that leaves the artboard is cut off at its edge.</li>
                </ul>
              </div>
              <div>
                <h3>In your drawing app</h3>
                <dl>
                  <dt>Illustrator</dt><dd>File, Export As, SVG. Set Object IDs to Layer Names, and turn Responsive off if you need a fixed size.</dd>
                  <dt>Figma</dt><dd>Export as SVG. In the export options, turn on “Include id attribute” to keep your layer names.</dd>
                  <dt>Inkscape</dt><dd>Save as Plain SVG. The name the editor shows is the ID in Object Properties, not the label.</dd>
                </dl>
              </div>
              <div>
                <h3>What happens when you open it</h3>
                <p>The file is read by your browser and stays on your computer. Scripts, event handlers and embedded web pages are removed. Shapes, text, gradients, masks and filters are kept.</p>
                <p>Open a second file while the first is there and it is added to the drawing, as a group you can move.</p>
              </div>
            </div>
          </Chapter>

          <Chapter id="moves" lead={`Three teams, ${ANIMATIONS.length} moves. Emphasis stays in place, Motion travels, Effects change how things look. Choose one and turn its knobs.`}>
            <MoveBook />
          </Chapter>

          <Chapter id="timing" lead="Three settings decide when things happen. Every move has them.">
            <Relay />
            <div class="prose cols">
              <div><h3>Duration</h3><p>The time one repetition takes. Short is nervous, long is calm. Between 1 and 3 seconds suits most things that are there to be noticed.</p></div>
              <div><h3>Delay</h3><p>The wait before the first repetition. It happens once: a loop does not wait again between two turns.</p></div>
              <div><h3>Repeat</h3><p>Forever, or a number of times. When the count is over, the part holds its last pose. A Fade that plays once stays invisible.</p></div>
            </div>
          </Chapter>

          <Chapter id="origin" lead="The point that does not move. Everything that turns, stretches or grows does it around the origin, and most animations that look wrong have it in the wrong place.">
            <OriginLab />
          </Chapter>

          <Chapter id="stacking" lead="A part can have several moves. The first wraps the others, so the order changes the result.">
            <Stack />
            <div class="prose cols">
              <div><h3>Reorder</h3><p>Drag a move by its handle in the Animate tab, or press <K>alt</K> with the up and down arrows.</p></div>
              <div><h3>Mute</h3><p>The two bars on a move silence it without deleting it. Good for comparing with and without.</p></div>
              <div><h3>Copy to other parts</h3><p>Right-click a part and choose Copy animations, then Paste animations on another one, or on ten at once.</p></div>
            </div>
          </Chapter>

          <Chapter id="paths" lead="Follow path sends a part along any line. The line is only a route: it does not have to be visible in your drawing.">
            <PathPad />
            <div class="prose cols">
              <div><h3>In the editor</h3><p>Draw the route with the Pen, or bring it with your drawing. Select the part that travels, add Follow path, and choose the route in “Copy the shape of a path”. Then hide the line or keep it.</p></div>
              <div><h3>From this page</h3><p>Copy the path data above and paste it in the same place. The numbers are in the units of a sheet 600 wide and 250 high.</p></div>
              <div><h3>Pointing the right way</h3><p>“Turn with the path” expects a part drawn facing right. The origin decides which point of the part rides the line.</p></div>
            </div>
          </Chapter>

          <Chapter id="desk" lead="You can fix a drawing without going back to the app that made it, or start from an empty sheet.">
            <div class="desk">
              {([
                ['Select', 'v', 'Click a part. Double-click to go inside a group, Escape to come out. Drag the frame to resize: hold Shift to keep proportions, Alt to resize from the center.'],
                ['Hand', 'h', 'Moves the view. Holding the space bar does the same from any tool.'],
                ['Pen', 'p', 'Click for corners, drag for curves. Enter or Escape finishes, Delete takes back the last point.'],
                ['Shapes', 'r', 'Rectangle, Ellipse (O) and Line (L). Drag to draw. Rectangles have a corner radius.'],
                ['Text', 't', 'Real text, with bold, italic, lists, alignment and spacing. Fonts from the Google list are embedded in your file.'],
                ['Image', 'i', 'PNG, JPEG, GIF, WebP or AVIF. The picture is embedded, so the export stays a single file.'],
              ] as const).map(([name, key, text]) => <div key={name}><h3>{name} <K>{key}</K></h3><p>{text}</p></div>)}
            </div>
            <div class="prose cols">
              <div><h3>Look</h3><p>The Design tab holds fill, gradients, stroke, line ends, opacity, blend modes and drop shadow. Drag any number sideways to change it: <K>shift</K> goes ten times faster, <K>alt</K> ten times slower.</p></div>
              <div><h3>Colors</h3><p>The palette button lists every color of the drawing. Change one everywhere at once, turn them all together on the wheel, or merge the ones that are nearly the same.</p></div>
              <div><h3>Combine and cut</h3><p>Select two shapes and right-click to unite, subtract, intersect or exclude them. A clipping mask uses the shape in front to cut what is behind, and stays editable.</p></div>
              <div><h3>Artboard</h3><p>Right-click the empty floor to resize the artboard or fit it to its content.</p></div>
              <div><h3>Undo</h3><p>Everything can be undone, for as long as the drawing stays open. The history is not in the exported file.</p></div>
            </div>
          </Chapter>

          <Chapter id="keys" lead="Try them here first. Hold a modifier, or click it, to see what the others become.">
            <Keyboard />
            <details class="all-keys">
              <summary>Every shortcut in a list</summary>
              <div class="key-lists">
                {SHORTCUTS.map((g) => (
                  <table key={g.group}>
                    <caption>{g.group}</caption>
                    <tbody>{g.keys.map(([k, does]) => <tr key={k}><th scope="row"><K>{k}</K></th><td>{does}</td></tr>)}</tbody>
                  </table>
                ))}
              </div>
            </details>
          </Chapter>

          <Chapter id="file" lead="What you export is a text file. Here is a bouncing ball, complete. Go through it line by line.">
            <XRay />
            <div class="prose cols">
              <div><h3>Why SMIL</h3><p>It is the animation language built into SVG. It needs no script, so it keeps working inside an ordinary image tag, where scripts are not allowed to run.</p></div>
              <div><h3>Your project is the file</h3><p>There is no separate project format. Open the exported SVG and carry on where you left off.</p></div>
              <div><h3>Keep the original</h3><p>Optimizers such as SVGOMG remove the note to the editor by default. Optimize a copy.</p></div>
            </div>
          </Chapter>

          <Chapter id="publish" lead="It is an image. Anywhere a browser shows images, it moves.">
            <Code label="HTML image">{IMG}</Code>
            <dl class="places">
              <div><dt>A web page</dt><dd class="yes">Moves</dd><dd>Use the line above. Always write the alt text.</dd></div>
              <div><dt>WordPress and other site builders</dt><dd class="maybe">Depends</dd><dd>Many refuse SVG files until an administrator allows them. Once the file is in, it moves.</dd></div>
              <div><dt>An online course</dt><dd class="maybe">Depends</dd><dd>It moves if the platform keeps the file as SVG. If it converts pictures to PNG, put the image in an HTML or web-page block instead. Test with one drawing first.</dd></div>
              <div><dt>PowerPoint, Word, Keynote, PDF</dt><dd class="no">Stays still</dd><dd>They show one frame. For slides, record your screen and insert the video.</dd></div>
              <div><dt>Email</dt><dd class="no">Often missing</dd><dd>Several mail programs block SVG. Send a link to a page instead.</dd></div>
              <div><dt>Social networks</dt><dd class="no">Refused</dd><dd>They take photos and videos. Record your screen.</dd></div>
            </dl>
          </Chapter>

          <Chapter id="care" lead="Movement catches the eye, always. That is its power, and the reason to use it on one thing at a time.">
            <KindMeter />
            <div class="prose cols">
              <div><h3>Offer a still version</h3><p>Some people feel sick when things move, and tell their device so. The exported file does not know that by itself. Export a second copy with every move muted, and let the browser choose:</p></div>
              <div><h3>Say it in words</h3><p>If the movement carries meaning, write it in the text or the alt: “The left valve closes before the right one”. Someone who cannot see it still learns it.</p></div>
              <div><h3>One star per scene</h3><p>Two things moving side by side compete. Let the second one wait with a Delay, or leave it still.</p></div>
            </div>
            <Code label="HTML with a still version">{CALM}</Code>
            <p class="fine">The limits come from the Web Content Accessibility Guidelines: <a href="https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html">three flashes</a> and <a href="https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html">pause, stop, hide</a>.</p>
          </Chapter>

          <Chapter id="help" lead="What people run into, and the way out.">
            <div class="fixes">
              {FIXES.map(([id, q, a]) => <details key={id} id={`fix-${id}`}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
            <p>Still stuck? Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>, with the file if you can share it.</p>
          </Chapter>
        </div>
      </div>
      <div class="notice" role="status">{error && <p>{error}</p>}</div>
    </Page>
  );
}

render(<Playbook />, document.getElementById('gym')!);
