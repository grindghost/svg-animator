/** What every page of the gym shares: header, footer, the Freeze button, and where things are. */
import { effect } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { isDark, toggleTheme } from '@/state/theme';
import '../night.css';
import { EDITOR_URL } from '../handoff';
import { Mark, Stretch } from '../Mark';
import { mode } from '../motion';
import { asking } from './analytics';
import { Consent } from './Consent';

export const URLS = {
  home: '/gym.html',
  docs: '/gym-docs.html',
  tools: '/gym-tools.html',
  articles: '/gym-articles.html',
  story: '/gym-story.html',
  privacy: '/gym-privacy.html',
  terms: '/gym-terms.html',
  coffee: 'https://buymeacoffee.com/cwz3xh98n',
} as const;

/** Also written in gym-privacy.html and gym-terms.html, which are readable without JavaScript. */
export const CONTACT = 'contact@svg-animator.com';

const PAGES = [
  [URLS.docs, 'Playbook'],
  [URLS.tools, 'Equipment'],
  [URLS.articles, 'Theory'],
  [URLS.story, 'Story'],
] as const;

export function Header({ children }: { children?: ComponentChildren }) {
  return (
    <header class="nav">
      <a class="nav-brand" href={URLS.home}><Mark /> <span>SVG Animator</span></a>
      <nav aria-label="Main">
        {children ?? PAGES.map(([href, label]) => (
          <a key={href} href={href} aria-current={location.pathname === href ? 'page' : undefined}><Stretch>{label}</Stretch></a>
        ))}
        <Lights />
        <a class="paint-btn is-ink is-small" href={EDITOR_URL}><Stretch>Editor</Stretch></a>
      </nav>
    </header>
  );
}

// The choice is the editor's: one switch for the whole building.
effect(() => {
  const off = isDark();
  document.documentElement.dataset.lights = off ? 'off' : 'on';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', off ? '#1f2340' : '#e2bb86');
});

function Lights() {
  const label = isDark() ? 'Lights on' : 'Lights off';
  const flip = () => {
    if (mode.value === 'still' || !document.startViewTransition) toggleTheme();
    else document.startViewTransition(toggleTheme);
  };
  return (
    <button class="lights" aria-label={label} title={label} onClick={flip}>
      <svg viewBox="0 0 30 30" aria-hidden="true">
        <path class="lamp-light" d="M2 16H28L30 30H0Z" />
        <circle class="lamp-bulb" cx="15" cy="16" r="5" />
        <path d="M15 -2V4M10 4H20L29 17H1Z" fill="currentColor" stroke="currentColor" stroke-width="2.500" />
      </svg>
    </button>
  );
}

export function Footer() {
  return (
    <>
    <footer class="foot">
      <div class="foot-brand">
        <Mark size={52} />
        <p>SVG Animator</p>
      </div>
      <nav aria-label="Site">
        <a href={EDITOR_URL}>Editor</a>
        <a href={URLS.docs}>Documentation</a>
        <a href={URLS.tools}>Tools and resources</a>
        <a href={URLS.articles}>Articles</a>
        <a href={URLS.story}>Origin story</a>
      </nav>
      <nav aria-label="Contact and legal">
        <a href={`mailto:${CONTACT}`}>Contact</a>
        <a href={URLS.coffee} target="_blank" rel="noopener noreferrer">Buy me a coffee</a>
        <a href={URLS.privacy}>Privacy policy</a>
        <a href={URLS.terms}>Terms of service</a>
        <button onClick={() => {
          asking.value = true;
          requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('consent-title')?.focus()));
        }}>Analytics choices</button>
      </nav>
    </footer>
    <Consent />
    </>
  );
}

/** Stops everything that moves on the page (WCAG 2.2.2). */
export function Freeze() {
  const still = mode.value === 'still';
  useEffect(() => {
    document.documentElement.classList.toggle('is-still', still);
  }, [still]);
  return (
    <button class="freeze" aria-pressed={still} onClick={() => (mode.value = still ? 'free' : 'still')}>
      <svg viewBox="0 0 24 24" aria-hidden="true">{still ? <path d="M7 4L20 12L7 20Z" /> : <path d="M6 5H10V19H6ZM14 5H18V19H14Z" />}</svg>
      <span>{still ? 'Unfreeze' : 'Freeze'}</span>
    </button>
  );
}

export function Page({ children, skip = 'Skip to the content' }: { children: ComponentChildren; skip?: string }) {
  return (
    <>
      <a class="skip" href="#content">{skip}</a>
      <Header />
      <main id="content">{children}</main>
      <Footer />
      <Freeze />
    </>
  );
}
