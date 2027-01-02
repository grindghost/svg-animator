/**
 * The published site: the Gym pages at the public addresses, written out as
 * complete HTML, and the previous site kept aside under /v1/.
 *   npx vite build --config vite.site.config.ts
 */
import preact from '@preact/preset-vite';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { fileOf, head, PAGES, PREVIOUS, publish, sitemap } from './site/pages';
import { prerender } from './site/prerender';

const root = import.meta.dirname;
const out = resolve(root, 'dist-site');

function site(): Plugin {
  let drawn: Map<string, Record<string, string>>;
  return {
    name: 'gym-site',
    enforce: 'pre',
    async buildStart() {
      const todo = PAGES.filter((p) => p.prerender).map((page) => ({ page, html: readFileSync(resolve(root, page.source), 'utf8') }));
      drawn = await prerender(todo);
    },
    transform: (code, id) => (id.includes('/src/gym/') && /\.tsx?$/.test(id) ? publish(code) : null),
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const page = PAGES.find((p) => ctx.path.endsWith(p.source))!;
        const fonts = Object.keys(ctx.bundle ?? {}).filter((f) => f.endsWith('.woff2'));
        const icons = '<link rel="icon" href="/favicon.ico" sizes="48x48" />\n    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />\n    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />\n    <link rel="manifest" href="/site.webmanifest" />';
        const preload = fonts.map((f) => `<link rel="preload" href="/${f}" as="font" type="font/woff2" crossorigin />`).join('\n    ');
        let s = publish(html)
          .replace(/<title>.*?<\/title>/, () => `<title>${page.title}</title>`)
          .replace(/\s*<meta name="(robots|description)"[^>]*>/g, '')
          .replace(/<link rel="icon"[^>]*>/, () => `<meta name="description" content="${page.description}" />\n    ${icons}\n    ${head(page)}\n    ${preload}`);
        for (const [id, body] of Object.entries(drawn.get(page.source) ?? {})) {
          s = s.replace(new RegExp(`(<div id="${id}">)[\\s\\S]*?</div>`), (_, open: string) => `${open}${body}</div>`);
        }
        return s;
      },
    },
    closeBundle(error?: Error) {
      if (error) return;
      for (const p of PAGES) renameSync(resolve(out, p.source), resolve(out, fileOf(p)));
      mkdirSync(out + PREVIOUS, { recursive: true });
      cpSync(resolve(root, 'public'), out + PREVIOUS, { recursive: true, filter: (f) => !/(\.DS_Store|robots\.txt|sitemap\.xml)$/.test(f) });
      writeFileSync(resolve(out, 'sitemap.xml'), sitemap());
      writeFileSync(resolve(out, '.gitignore'), '*\n'); // Generated: keeps itself out of git.
      checkPolicy();
    },
  };
}

/** Inline scripts only run if their fingerprint is in vercel.json: fail here rather than online. */
function checkPolicy(): void {
  const policy = readFileSync(resolve(root, 'vercel.json'), 'utf8');
  for (const p of PAGES) {
    const html = readFileSync(resolve(out, fileOf(p)), 'utf8');
    for (const [, attrs, code] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (!code || attrs!.includes('ld+json')) continue;
      const hash = `'sha256-${createHash('sha256').update(code!).digest('base64')}'`;
      if (!policy.includes(hash)) throw new Error(`${fileOf(p)} has an inline script that vercel.json does not allow. Add ${hash} to its script-src.`);
    }
  }
}

export default defineConfig({
  root,
  publicDir: 'site/public',
  plugins: [site(), preact()],
  resolve: { alias: { '@': resolve(root, 'src') } },
  build: {
    outDir: out,
    emptyOutDir: true,
    // Everything in here has a fingerprint in its name and can be cached for good.
    assetsDir: 'static',
    rollupOptions: { input: Object.fromEntries(PAGES.map((p) => [p.source.replace('.html', ''), resolve(root, p.source)])) },
  },
});
