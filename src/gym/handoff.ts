/** Carries a drawing from the home page to the editor, inside this tab only. */
const KEY = 'svg-animator-handoff';
export const EDITOR_URL = '/gym-editor.html';

const ACCEPTED = /\.(svg|svganim)$/i;
export const isDrawing = (f: File) => ACCEPTED.test(f.name) || f.type === 'image/svg+xml';

/** Open the editor on this file. Returns a message when it can't. */
export function openInEditor(name: string, text: string): string | null {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ name, text }));
  } catch {
    return 'This file is too heavy to carry over. Open the editor and import it there.';
  }
  location.href = EDITOR_URL;
  return null;
}

export async function openFileInEditor(files: Iterable<File> | null | undefined): Promise<string | null> {
  const file = [...(files ?? [])].find(isDrawing);
  if (!file) return 'That is not an SVG. Bring an .svg file, or an .svganim project from the previous version.';
  return openInEditor(file.name, await file.text());
}

export function pickFile(onFile: (files: FileList) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.svg,.svganim,image/svg+xml';
  input.onchange = () => input.files?.length && onFile(input.files);
  input.click();
}

/** Read once by the editor when it starts. */
export function takeHandoff(): File | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (!raw) return null;
    const { name, text } = JSON.parse(raw) as { name: string; text: string };
    return new File([text], name, { type: 'image/svg+xml' });
  } catch {
    return null;
  }
}
