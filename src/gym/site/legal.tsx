/**
 * The legal pages are plain HTML, complete without JavaScript. This adds the
 * header, the footer and the language switch around them.
 */
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import '../tokens.css';
import '../home/home.css';
import './pages.css';
import { Footer, Header } from './Shell';

const fromHash = () => (['fr', 'en'].includes(location.hash.slice(1)) ? location.hash.slice(1) : null);

function Languages() {
  const [lang, setLang] = useState(() => fromHash() ?? (navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en'));
  useEffect(() => {
    const on = () => setLang((l) => fromHash() ?? l);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.querySelectorAll('.legal > article').forEach((a) => a.classList.toggle('is-shown', a.id === lang));
  }, [lang]);
  return (
    <div class="legal-lang" role="group" aria-label="Language / Langue">
      {([['en', 'English'], ['fr', 'Français']] as const).map(([l, name]) => (
        <button key={l} lang={l} aria-pressed={lang === l} onClick={() => {
          history.replaceState(null, '', `#${l}`);
          setLang(l);
        }}>{name}</button>
      ))}
    </div>
  );
}

document.documentElement.classList.add('js');
const top = document.getElementById('gym-top')!;
top.textContent = ''; // the plain link shown without JavaScript
render(<><Header /><Languages /></>, top);
render(<Footer />, document.getElementById('gym-bottom')!);
