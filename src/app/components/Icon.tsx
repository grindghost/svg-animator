import type { ToolId } from '@/state/editor';

export type IconName =
  | ToolId
  | 'undo' | 'redo' | 'layers' | 'sliders' | 'upload' | 'download' | 'play' | 'stop' | 'sun' | 'moon'
  | 'svg' | 'group' | 'circle' | 'polygon' | 'polyline' | 'use' | 'defs' | 'clip' | 'gradient' | 'element'
  | 'panel-left' | 'panel-right' | 'palette' | 'link';

/** 24×24 stroke icons. Paths only, so they inherit `currentColor`. */
const PATHS: Record<IconName, string> = {
  select: 'M5 3l14 8-6 2-2 6z',
  hand: 'M8 13V5.5a1.5 1.5 0 013 0V11m0-6.5a1.5 1.5 0 013 0V11m0-5a1.5 1.5 0 013 0v7c0 4-2.5 7-6.5 7S6 18 5 15.5L3.5 12a1.5 1.5 0 012.6-1.4L8 13',
  pen: 'M12 19l7-7 3 3-7 7zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.6 7.6M11 13a2 2 0 100-4 2 2 0 000 4z',
  rect: 'M4 5h16v14H4z',
  ellipse: 'M12 19c4.4 0 8-3.1 8-7s-3.6-7-8-7-8 3.1-8 7 3.6 7 8 7z',
  line: 'M5 19L19 5',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5a1 1 0 100-2 1 1 0 000 2z',
  undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 010 11H11',
  redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 000 11H13',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  play: 'M7 4.5v15l12-7.5z',
  stop: 'M6 6h12v12H6z',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
  // Layer-row icons, one per kind of element.
  svg: 'M4 4h16v16H4zM4 9h16',
  group: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  circle: 'M12 20a8 8 0 100-16 8 8 0 000 16z',
  polygon: 'M12 3l9 7-3.5 10h-11L3 10z',
  polyline: 'M3 17l6-6 4 4 8-8',
  use: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  defs: 'M8 4H6a2 2 0 00-2 2v4l-2 2 2 2v4a2 2 0 002 2h2M16 4h2a2 2 0 012 2v4l2 2-2 2v4a2 2 0 01-2 2h-2',
  clip: 'M6 9a3 3 0 100-6 3 3 0 000 6zM6 21a3 3 0 100-6 3 3 0 000 6zM20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12',
  gradient: 'M4 4h16v16H4zM4 20L20 4M4 14l10-10M10 20l10-10',
  element: 'M12 3l9 9-9 9-9-9z',
  // A window with a sidebar bar, on the side of the panel it controls.
  'panel-left': 'M6 4.5h12A2.5 2.5 0 0120.5 7v10a2.5 2.5 0 01-2.5 2.5H6A2.5 2.5 0 013.5 17V7A2.5 2.5 0 016 4.5zM8.5 9v6',
  'panel-right': 'M6 4.5h12A2.5 2.5 0 0120.5 7v10a2.5 2.5 0 01-2.5 2.5H6A2.5 2.5 0 013.5 17V7A2.5 2.5 0 016 4.5zM15.5 9v6',
  palette: 'M12 21a9 9 0 110-18c5 0 9 3.6 9 8 0 2.5-2 4-4.5 4h-1.8a1.6 1.6 0 00-1.1 2.8c.7.7.3 2.2-.8 2.7-.3.2-.5.5-.8.5zM7.5 12.5a1 1 0 100-2 1 1 0 000 2zM10 8a1 1 0 100-2 1 1 0 000 2zM15 8a1 1 0 100-2 1 1 0 000 2z',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
};

const TAG_ICONS: Record<string, IconName> = {
  svg: 'svg', g: 'group', a: 'group', switch: 'group', symbol: 'group', marker: 'group',
  rect: 'rect', circle: 'circle', ellipse: 'ellipse', line: 'line', polyline: 'polyline', polygon: 'polygon',
  path: 'pen', text: 'text', tspan: 'text', textPath: 'text', image: 'image', use: 'use',
  defs: 'defs', clipPath: 'clip', mask: 'clip', linearGradient: 'gradient', radialGradient: 'gradient', pattern: 'gradient',
};

/** The icon for an element tag in the layers panel. */
export const tagIcon = (tag: string): IconName => TAG_ICONS[tag] ?? 'element';

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
