/**
 * Light / dark theme. Shares v1's stored choice ('svg-animator-theme'),
 * so a user who picked dark mode in v1 gets it here too. 'system' follows
 * the OS setting.
 */
import { effect, signal } from '@preact/signals';

export type Theme = 'system' | 'light' | 'dark';

const KEY = 'svg-animator-theme';

function stored(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export const theme = signal<Theme>(stored());

const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
export const systemDark = signal(media?.matches ?? false);
media?.addEventListener('change', (e) => (systemDark.value = e.matches));

/** The theme actually shown. */
export const isDark = () => (theme.value === 'system' ? systemDark.value : theme.value === 'dark');

effect(() => {
  const value = theme.value;
  const root = document.documentElement;
  if (value === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', value);
  try {
    if (value === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, value);
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
});

/** Light ↔ dark, starting from what is shown now. */
export function toggleTheme(): void {
  const next: Theme = isDark() ? 'light' : 'dark';
  // Back to 'system' when the choice matches the OS anyway.
  theme.value = (next === 'dark') === systemDark.value ? 'system' : next;
}
