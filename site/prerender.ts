/**
 * Runs each page once, in a stand-in browser, and keeps the HTML it draws.
 * Visitors and search engines get the text at once; the real page replaces it
 * as soon as its script starts.
 */
import { JSDOM } from 'jsdom';
import preact from '@preact/preset-vite';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { ORIGIN, publish, type SitePage } from './pages';

const root = resolve(import.meta.dirname, '..');

function standIn(html: string, path: string) {
  const dom = new JSDOM(html, { url: ORIGIN + path, pretendToBeVisual: true });
  const w = dom.window as unknown as Record<string, any>;
  class Observer { observe() {} unobserve() {} disconnect() {} }
  w.matchMedia = (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} });
  w.IntersectionObserver = w.ResizeObserver = Observer;
  w.document.fonts = { ready: new Promise(() => {}), load: () => new Promise(() => {}) };
  w.innerWidth = 1440;
  w.innerHeight = 900;
  w.localStorage.setItem('svg-animator-analytics', 'no'); // The question only comes up in a real browser.
  w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 100 });
  for (const f of ['pauseAnimations', 'unpauseAnimations', 'setCurrentTime']) w.SVGElement.prototype[f] = () => {};
  w.SVGElement.prototype.getCurrentTime = () => 0;
  return dom;
}

const GLOBALS = ['window', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage', 'matchMedia', 'IntersectionObserver', 'ResizeObserver', 'innerWidth', 'innerHeight', 'Element', 'HTMLElement', 'SVGElement', 'HTMLDetailsElement', 'DOMParser', 'XMLSerializer', 'Node', 'NodeFilter', 'getComputedStyle', 'addEventListener', 'removeEventListener', 'requestAnimationFrame', 'cancelAnimationFrame'];

export async function prerender(pages: { page: SitePage; html: string }[]): Promise<Map<string, Record<string, string>>> {
  const out = new Map<string, Record<string, string>>();
  const saved = GLOBALS.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
  try {
    for (const { page, html } of pages) {
      const dom = standIn(html, page.path);
      const w = dom.window as unknown as Record<string, any>;
      for (const k of GLOBALS) {
        const v = k === 'window' ? w : w[k];
        const bound = /^(add|remove|request|cancel|getC)/.test(k) ? v.bind(w) : v;
        Object.defineProperty(globalThis, k, { value: bound, configurable: true, writable: true });
      }
      // A server per page: modules keep state, and each page must start fresh.
      const server = await createServer({
        // Its own cache: sharing the dev server's would break it while it runs.
        cacheDir: resolve(root, 'node_modules/.vite-prerender'),
        root, configFile: false, logLevel: 'error', appType: 'custom',
        server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true, include: [] },
        plugins: [{ name: 'published-addresses', enforce: 'pre', transform: (code, id) => (id.includes('/src/gym/') ? publish(code) : null) }, preact({ devToolsEnabled: false, prefreshEnabled: false })],
        // Fresh copies too, resolved the same way for all of them.
        ssr: { noExternal: [/^@?preact/] },
        resolve: { alias: { '@': resolve(root, 'src') } },
      });
      try {
        const entry = html.match(/<script type="module" src="([^"]+)"/)![1]!;
        const { render, options } = await server.ssrLoadModule('preact');
        // Only the first drawing is kept: what follows it (listeners, timers) never starts.
        options.requestAnimationFrame = () => {};
        await server.ssrLoadModule(entry);
        const got: Record<string, string> = {};
        for (const id of page.prerender!) {
          const el = w.document.getElementById(id);
          got[id] = (el.innerHTML as string)
            // The security policy refuses style attributes, and scripts set these anyway.
            .replace(/(<[a-z][^<>]*?) style="[^"]*"/gi, '$1');
          if (got[id]!.length < 200) throw new Error(`${page.source}: nothing was drawn in #${id}`);
          render(null, el);
        }
        out.set(page.source, got);
      } finally {
        await server.close();
        dom.window.close();
      }
    }
  } finally {
    for (const [k, d] of saved) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete (globalThis as Record<string, unknown>)[k];
    }
  }
  return out;
}
