/**
 * The legal pages are plain HTML, complete without JavaScript. This adds the
 * header, the footer and the language switch around them.
 */
import { useEffect, useState } from 'preact/hooks';
import '../tokens.css';
import '../home/home.css';
import './pages.css';
import { mount } from './mount';
import { Footer, Header } from './Shell';

const root = document.documentElement;

function show(lang: string) {
  root.lang = lang;
  document.querySelectorAll('.legal > article').forEach((a) => a.classList.toggle('is-shown', a.id === lang));
}

const fromHash = () => (['fr', 'en'].includes(location.hash.slice(1)) ? location.hash.slice(1) : null);

const first = fromHash() ?? (navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en');

function Languages() {
  const [lang, setLang] = useState(first);
  useEffect(() => {
    const on = () => setLang((l) => fromHash() ?? l);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => show(lang), [lang]);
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

show(first); // Before anything is hidden, so the footer stays where it is.
root.classList.add('js');
mount(<><Header /><Languages /></>, 'gym-top');
mount(<Footer />, 'gym-bottom');
