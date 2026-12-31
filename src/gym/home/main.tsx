import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import '../tokens.css';
import './home.css';
import { EDITOR_URL, openFileInEditor } from '../handoff';
import { Mark, Stretch } from '../Mark';
import { mode } from '../motion';
import { Hero } from './Hero';
import { Practice } from './Practice';
import { Rail } from './Rail';
import { Roster, Whistle } from './Roster';
import { Footer, Gap, Hoop, HoopArt, Rules, Story, TakeHome } from './Sections';

function Home() {
  const [error, setError] = useState('');
  const dragging = useFileDrag(setError);
  const timer = useRef(0);
  const fail = (m: string) => {
    setError(m);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setError(''), 7000);
  };
  const still = mode.value === 'still';
  useEffect(() => {
    document.documentElement.classList.toggle('is-still', still);
  }, [still]);

  return (
    <>
      <a class="skip" href="#practice">Skip to the practice court</a>
      <header class="nav">
        <a class="nav-brand" href="/gym.html"><Mark /> <span>SVG Animator</span></a>
        <nav aria-label="Main">
          <a href="#practice"><Stretch>Practice</Stretch></a>
          <a href="#moves"><Stretch>Moves</Stretch></a>
          <a href="/documentation.html"><Stretch>Docs</Stretch></a>
          <a class="paint-btn is-ink is-small" href={EDITOR_URL}><Stretch>Editor</Stretch></a>
        </nav>
      </header>
      <main>
        <Rail />
        <Hero onError={fail} />
        <Practice onError={fail} />
        <Whistle />
        <Roster onError={fail} />
        <Gap />
        <TakeHome />
        <Gap />
        <Rules />
        <Gap />
        <Story />
        <Hoop onError={fail} />
      </main>
      <Footer />
      <button class="freeze" aria-pressed={still} onClick={() => (mode.value = still ? 'free' : 'still')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">{still ? <path d="M7 4L20 12L7 20Z" /> : <path d="M6 5H10V19H6ZM14 5H18V19H14Z" />}</svg>
        <span>{still ? 'Unfreeze' : 'Freeze'}</span>
      </button>
      <div class="notice" role="status">{error && <p>{error}</p>}</div>
      {dragging && (
        <div class="drop-over" aria-hidden="true">
          <HoopArt />
          <p>Let go</p>
        </div>
      )}
    </>
  );
}

/** A file dragged anywhere over the page opens the big hoop. */
function useFileDrag(onError: (m: string) => void): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let depth = 0;
    const isFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => {
      if (isFile(e) && ++depth === 1) setOn(true);
    };
    const leave = (e: DragEvent) => {
      if (isFile(e) && --depth <= 0) {
        depth = 0;
        setOn(false);
      }
    };
    const over = (e: DragEvent) => isFile(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!isFile(e)) return;
      e.preventDefault();
      depth = 0;
      setOn(false);
      void openFileInEditor(e.dataTransfer?.files).then((m) => m && onError(m));
    };
    addEventListener('dragenter', enter);
    addEventListener('dragleave', leave);
    addEventListener('dragover', over);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('dragenter', enter);
      removeEventListener('dragleave', leave);
      removeEventListener('dragover', over);
      removeEventListener('drop', drop);
    };
  }, []);
  return on;
}

render(<Home />, document.getElementById('gym')!);
