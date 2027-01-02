/** The published site: which source page lives at which address, and what search engines read about it. */

export const ORIGIN = 'https://svg-animator-pro.vercel.app';

export interface SitePage {
  /** Source, at the root of the project. */
  source: string;
  /** Address on the site. These are the addresses Google already knows. */
  path: string;
  title: string;
  description: string;
  /** Last real change of the content. Keep it honest: search engines stop trusting it otherwise. */
  updated?: string;
  /** Name in the breadcrumb. */
  crumb?: string;
  /** Containers filled ahead of time, so the text is there before any script runs. */
  prerender?: string[];
  /** Left out of search results and of the sitemap. */
  hidden?: boolean;
}

const UPDATED = '2026-12-31';

export const PAGES: SitePage[] = [
  {
    source: 'gym.html', path: '/', updated: UPDATED, prerender: ['gym'],
    title: 'SVG Animator: animate SVG files online, free',
    description: 'Free online SVG animator. Open an SVG, click a part, pick one of 23 animations and export a single SVG that moves by itself. No account, no timeline, no code.',
  },
  {
    source: 'gym-editor.html', path: '/editor.html', updated: UPDATED, crumb: 'Editor',
    title: 'SVG animation editor, free and online | SVG Animator',
    description: 'Draw or import an SVG, add spin, bounce, pulse, fade or motion path animations, and export one animated SVG file. Runs in your browser, free, no sign-up.',
  },
  {
    source: 'gym-docs.html', path: '/documentation.html', updated: UPDATED, crumb: 'Documentation', prerender: ['gym'],
    title: 'How to animate an SVG: a playable guide | SVG Animator',
    description: 'Learn to animate an SVG by trying it: 23 animations, timing, origin, motion paths, the SMIL code behind them, and how to add an animated SVG to a web page.',
  },
  {
    source: 'gym-tools.html', path: '/tools.html', updated: UPDATED, crumb: 'Tools', prerender: ['gym'],
    title: 'SVG tools: 16 apps to draw, repair and animate SVG',
    description: 'Editors, illustration and icon libraries, optimizers and path tools that work well with animated SVG, each with a note on what it is good for.',
  },
  {
    source: 'gym-articles.html', path: '/articles.html', updated: UPDATED, crumb: 'Articles', prerender: ['gym'],
    title: 'Learn SVG animation: ten articles worth reading',
    description: 'Ten good articles on SVG, SMIL, paths, line drawing and accessible motion, in the order to read them, with the reason each one is here.',
  },
  {
    source: 'gym-story.html', path: '/origin-story.html', updated: UPDATED, crumb: 'Origin story', prerender: ['gym'],
    title: 'The origin story of SVG Animator',
    description: 'How a graphic designer who was tired of typing matrices at 2 a.m. ended up building a free SVG animation editor.',
  },
  {
    source: 'gym-privacy.html', path: '/privacy-policy.html', updated: UPDATED, crumb: 'Privacy policy', prerender: ['gym-top', 'gym-bottom'],
    title: 'Privacy policy / Politique de confidentialité | SVG Animator',
    description: 'What SVG Animator does, and does not do, with your data. In English and in French.',
  },
  {
    source: 'gym-terms.html', path: '/terms-of-service.html', updated: UPDATED, crumb: 'Terms of service', prerender: ['gym-top', 'gym-bottom'],
    title: 'Terms of service / Conditions d’utilisation | SVG Animator',
    description: 'The terms of use of SVG Animator, in plain words. In English and in French.',
  },
  {
    source: 'gym-404.html', path: '/404.html', prerender: ['gym'], hidden: true,
    title: 'Out of bounds | SVG Animator',
    description: 'This page does not exist.',
  },
];

export const fileOf = (p: SitePage) => (p.path === '/' ? 'index.html' : p.path.slice(1));

/** The previous site, moved aside with its own scripts and storage. */
export const PREVIOUS = '/v1/';

/** Turns the addresses used in development into the published ones. */
export function publish(text: string): string {
  // The previous editor first: the new one takes its address.
  let out = text.replace(/(?<![\w-])\/editor\.html/g, `${PREVIOUS}editor.html`);
  for (const p of PAGES) out = out.replaceAll(`/${p.source}`, p.path);
  return out;
}

export const url = (p: SitePage) => ORIGIN + p.path;

/** What the page is, in schema.org words. Only facts that are on the page. */
export function structuredData(p: SitePage): object[] {
  const site = { '@type': 'WebSite', '@id': `${ORIGIN}/#site`, name: 'SVG Animator', alternateName: 'SVG Animator Pro', url: `${ORIGIN}/` };
  if (p.path === '/') {
    return [
      site,
      {
        '@type': 'WebApplication', '@id': `${ORIGIN}/#app`, name: 'SVG Animator', url: `${ORIGIN}/editor.html`,
        description: p.description, image: `${ORIGIN}/og.png`,
        applicationCategory: 'DesignApplication', operatingSystem: 'Any, in a web browser', isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        featureList: ['23 ready-made SVG animations', 'One SVG file with no script', 'Motion along a path', 'Vector drawing and editing tools', 'Files stay in the browser'],
      },
    ];
  }
  const crumbs = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'SVG Animator', item: `${ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: p.crumb, item: url(p) },
    ],
  };
  if (p.path !== '/documentation.html') return [crumbs];
  return [crumbs, { '@type': 'TechArticle', headline: 'How to animate an SVG', description: p.description, dateModified: p.updated, url: url(p), image: `${ORIGIN}/og.png`, isPartOf: site }];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function head(p: SitePage): string {
  if (p.hidden) return '<meta name="robots" content="noindex" />';
  const lines = [
    `<link rel="canonical" href="${url(p)}" />`,
    '<meta name="robots" content="index, follow, max-image-preview:large" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="SVG Animator" />',
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:url" content="${url(p)}" />`,
    `<meta property="og:image" content="${ORIGIN}/og.png" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Gym class for drawings: a frog, a fish and a ghost on a gym floor" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': structuredData(p) }).replace(/</g, '\\u003c')}</script>`,
  ];
  return lines.join('\n    ');
}

export function sitemap(): string {
  const items = PAGES.filter((p) => !p.hidden).map((p) => `  <url><loc>${url(p)}</loc><lastmod>${p.updated}</lastmod></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join('\n')}\n</urlset>\n`;
}
