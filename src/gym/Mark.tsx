/** The dot on its key: the round shape every animation of the editor is previewed on. */
export const Mark = ({ size = 34 }: { size?: number }) => (
  <svg class="mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <path d="M4 32V16a12 12 0 0124 0v16" fill="none" stroke="currentColor" stroke-width="3" />
    <g class="mark-dot">
      <circle cx="16" cy="17" r="6.500" fill="#e5402a" />
      <circle cx="18.600" cy="14.400" r="1.800" fill="#fff9ee" />
    </g>
  </svg>
);

/** The light switch. On the pages, the lights themselves put it out; the editor says so with `out`. */
export const Lamp = ({ out = false }: { out?: boolean }) => (
  <svg class={`lamp${out ? ' is-out' : ''}`} viewBox="0 0 30 30" aria-hidden="true">
    <path class="lamp-light" d="M2 16H28L30 30H0Z" />
    <circle class="lamp-bulb" cx="15" cy="16" r="5" />
    <path d="M15 -2V4M10 4H20L29 17H1Z" fill="currentColor" stroke="currentColor" stroke-width="2.500" />
  </svg>
);

/**
 * Text that stretches on hover: the type's width axis is the brand's
 * universal feedback. A hidden wide copy holds the room, so nothing shifts.
 */
export const Stretch = ({ children }: { children: string }) => (
  <span class="stretch">
    <span class="stretch-room" aria-hidden="true">{children}</span>
    <span class="stretch-text">{children}</span>
  </span>
);
