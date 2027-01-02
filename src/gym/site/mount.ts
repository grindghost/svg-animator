import { render, type ComponentChild } from 'preact';

/** Puts a page in its container, over the still copy the production build writes there. */
export function mount(page: ComponentChild, id = 'gym'): void {
  const el = document.getElementById(id)!;
  el.replaceChildren();
  render(page, el);
}
