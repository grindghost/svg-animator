/** The question about visit counting. Yes and no weigh the same. */
import { useEffect } from 'preact/hooks';
import { Stretch } from '../Mark';
import { answer, asking, count } from './analytics';

const WORDS = {
  en: { title: 'May we count your visit?', text: 'With Google Analytics, which uses cookies. It tells us which pages are useful. Never your drawings.', no: 'No', yes: 'Yes', more: 'Details' },
  fr: { title: 'Pouvons-nous compter votre visite ?', text: 'Avec Google Analytics, qui utilise des témoins (cookies). Cela nous dit quelles pages sont utiles. Jamais vos dessins.', no: 'Non', yes: 'Oui', more: 'Détails' },
};

export function Consent() {
  useEffect(() => count(), []);
  if (!asking.value) return null;
  const lang = navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  const w = WORDS[lang];
  return (
    <section class="consent" lang={lang} aria-labelledby="consent-title">
      <h2 id="consent-title" tabIndex={-1}>{w.title}</h2>
      <p>{w.text} <a href={`/gym-privacy.html#${lang}`}>{w.more}</a></p>
      <div>
        <button class="paint-btn is-light is-small" onClick={() => answer('no')}><Stretch>{w.no}</Stretch></button>
        <button class="paint-btn is-light is-small" onClick={() => answer('yes')}><Stretch>{w.yes}</Stretch></button>
      </div>
    </section>
  );
}
