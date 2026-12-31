import { render } from 'preact';
import { useState } from 'preact/hooks';
import '../tokens.css';
import '../home/home.css';
import './pages.css';
import { Stretch } from '../Mark';
import { CONTACT, Page } from './Shell';

interface Tool { name: string; does: string; text: string; url: string }

/** Doors use the secondary paints: red, blue and green belong to the moves. */
const ROOMS: { title: string; note: string; paint: string; tools: Tool[] }[] = [
  {
    title: 'Draw',
    note: 'Where drawings come from. Keep parts separate and named, and they will be easy to animate.',
    paint: 'yellow',
    tools: [
      { name: 'Figma', does: 'Design in the browser', text: 'Handy for diagrams and icons, alone or with a team. Turn on “Include id attribute” when you export.', url: 'https://www.figma.com/' },
      { name: 'Illustrator', does: 'The professional classic', text: 'Paid, and very complete. Export with Object IDs set to Layer Names and your parts keep their names.', url: 'https://www.adobe.com/products/illustrator.html' },
      { name: 'Inkscape', does: 'Free, on your computer', text: 'Open source, and SVG is its native format, so nothing is lost on the way.', url: 'https://inkscape.org/' },
      { name: 'Boxy SVG', does: 'A light SVG editor', text: 'Made for SVG and nothing else. Good when the big apps feel like too much.', url: 'https://boxy-svg.com/' },
      { name: 'SVG-Edit', does: 'Draw without installing', text: 'Open source and runs in a browser tab. Fine for a quick shape or a repair.', url: 'https://svg-edit.github.io/svgedit/' },
    ],
  },
  {
    title: 'Borrow',
    note: 'Drawings ready to take home. Read the licence of each one before you publish.',
    paint: 'pink',
    tools: [
      { name: 'unDraw', does: 'Illustrations', text: 'Scenes with people, in the color you choose. Look for the groups inside: they are often easy to animate.', url: 'https://undraw.co/illustrations' },
      { name: 'Open Peeps', does: 'People to assemble', text: 'Hand-drawn characters by Pablo Stanley: mix heads, faces and bodies.', url: 'https://openpeeps.com/' },
      { name: 'Phosphor', does: 'Icons', text: 'A large and consistent family in several weights. The outline ones suit Marching ants.', url: 'https://phosphoricons.com/' },
      { name: 'SVG Repo', does: 'Icons and more', text: 'A huge collection from many authors, with the licence shown on each page.', url: 'https://www.svgrepo.com/' },
      { name: 'Bioicons', does: 'Life sciences', text: 'Cells, lab equipment, animals and molecules, for people who teach biology.', url: 'https://bioicons.com/' },
      { name: 'Reactome', does: 'Molecular biology', text: 'Proteins, receptors, organs and cell parts, drawn for pathway diagrams.', url: 'https://reactome.org/icon-lib' },
    ],
  },
  {
    title: 'Repair',
    note: 'Small tools that do one thing.',
    paint: 'sky',
    tools: [
      { name: 'SVGOMG', does: 'Makes files lighter', text: 'By Jake Archibald. Use it on a copy: by default it removes the note our editor needs to reopen your animations.', url: 'https://jakearchibald.github.io/svgomg/' },
      { name: 'Path Editor', does: 'Edits path data', text: 'By Yann Armelin. See each command of a path and drag its points. Useful with Follow path.', url: 'https://yqnn.github.io/svg-path-editor/' },
      { name: 'Can I use', does: 'Checks browsers', text: 'Which browsers play the SVG animations that this editor writes, version by version.', url: 'https://caniuse.com/svg-smil' },
    ],
  },
  {
    title: 'Go further',
    note: 'For the day you need a timeline, a click or a mobile app.',
    paint: 'paper',
    tools: [
      { name: 'SVGator', does: 'Animate on a timeline', text: 'A full animation studio for SVG, with interactions. Some features are paid.', url: 'https://www.svgator.com/' },
      { name: 'LottieFiles', does: 'Another format', text: 'Lottie is widely used in mobile apps. It is not SVG: files from here do not open there as animations.', url: 'https://lottiefiles.com/' },
    ],
  },
];
const ALL = ROOMS.flatMap((r) => r.tools.map((t) => t.name));

function Tools() {
  const [open, setOpen] = useState<string[]>(['Figma']);
  const every = open.length === ALL.length;
  return (
    <Page>
      <section class="page-head">
        <h1>Equipment room</h1>
        <p class="lead">{ALL.length} tools that go well with this one, from drawing apps to small repairs. Open a locker.</p>
        <div><button class="paint-btn is-ink is-small" onClick={() => setOpen(every ? [] : ALL)}><Stretch>{every ? 'Close them all' : 'Open them all'}</Stretch></button></div>
      </section>
      {ROOMS.map((room) => (
        <section class={`room is-${room.paint}`} key={room.title} aria-labelledby={`room-${room.title}`}>
          <header>
            <h2 class="h-floor" id={`room-${room.title}`}>{room.title}</h2>
            <p>{room.note}</p>
          </header>
          <ul class="lockers">
            {room.tools.map((t) => {
              const is = open.includes(t.name);
              return (
                <li class={`locker${is ? ' is-open' : ''}`} key={t.name}>
                  <div class="locker-in">
                    <h3>{t.name}</h3>
                    <p>{t.text}</p>
                    <a class="floor-link" href={t.url} target="_blank" rel="noopener noreferrer"><Stretch>Take it</Stretch><span class="sr">: {t.name}, opens in a new tab</span></a>
                  </div>
                  <button class="locker-door" aria-expanded={is} onClick={() => setOpen(is ? open.filter((n) => n !== t.name) : [...open, t.name])}>
                    <i aria-hidden="true" />
                    <strong>{t.name}</strong>
                    <span>{t.does}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p class="room-end">Something missing? <a href={`mailto:${CONTACT}`}>Suggest a tool</a>.</p>
    </Page>
  );
}

render(<Tools />, document.getElementById('gym')!);
