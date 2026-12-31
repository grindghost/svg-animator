/**
 * Google Analytics, only after a yes. Until then nothing is requested from
 * Google. A browser that sends Global Privacy Control has already said no.
 */
import { signal } from '@preact/signals';

export const GA_ID = 'G-RKGNB281MM';
const KEY = 'svg-animator-analytics';

export type Choice = 'yes' | 'no';

function stored(): Choice | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'yes' || v === 'no' ? v : null;
  } catch {
    return 'no'; // Storage is blocked: the answer could not be remembered, so don't ask.
  }
}

const refusedByBrowser = () => (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

export const choice = signal<Choice | null>(stored() ?? (refusedByBrowser() ? 'no' : null));
/** Whether the question is on screen. */
export const asking = signal(choice.value === null);

const flags = window as unknown as Record<string, unknown>;

/** Loads the counter if the visitor agreed. Local copies are never counted. */
export function count(host = location.hostname): void {
  if (choice.value !== 'yes' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host)) return;
  flags[`ga-disable-${GA_ID}`] = false;
  if (document.getElementById('ga')) return;
  const layer = (flags.dataLayer ??= []) as unknown[];
  // gtag.js only reads real `arguments` objects.
  const gtag: (...args: unknown[]) => void = function () {
    // eslint-disable-next-line prefer-rest-params
    layer.push(arguments);
  };
  gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  gtag('js', new Date());
  gtag('config', GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false, cookie_expires: 395 * 86400 });
  const s = document.createElement('script');
  s.id = 'ga';
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.append(s);
}

function forget(): void {
  flags[`ga-disable-${GA_ID}`] = true;
  const parts = location.hostname.split('.');
  for (const cookie of document.cookie.split('; ')) {
    const name = cookie.split('=')[0]!;
    if (!/^_ga(_|$)/.test(name)) continue;
    const gone = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    document.cookie = gone;
    // Analytics writes on the widest domain it can: clear each level.
    parts.forEach((_, i) => (document.cookie = `${gone}; domain=.${parts.slice(i).join('.')}`));
  }
}

export function answer(next: Choice, host?: string): void {
  choice.value = next;
  asking.value = false;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Nothing to do: it holds for this page only.
  }
  if (next === 'yes') count(host);
  else forget();
}
