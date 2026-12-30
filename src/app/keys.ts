/** Shortcut labels in the platform's own notation: ⇧⌘G on a Mac, Ctrl+Shift+G elsewhere. */
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const MAC: Record<string, string> = { mod: '⌘', shift: '⇧', alt: '⌥', delete: '⌫' };
const PC: Record<string, string> = { mod: 'Ctrl', shift: 'Shift', alt: 'Alt', delete: 'Del' };

/** `kbd('mod+shift+g')` → "⇧⌘G" or "Ctrl+Shift+G". */
export function kbd(combo: string): string {
  const parts = combo.split('+');
  const key = parts.pop()!;
  const names = isMac ? MAC : PC;
  const label = names[key] ?? key.toUpperCase();
  if (isMac) {
    const order = ['alt', 'shift', 'mod'];
    return order.filter((m) => parts.includes(m)).map((m) => names[m]).join('') + label;
  }
  const order = ['mod', 'shift', 'alt'];
  return [...order.filter((m) => parts.includes(m)).map((m) => names[m]), label].join('+');
}
