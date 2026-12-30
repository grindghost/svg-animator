/**
 * The v2 file format: a plain SVG with one JSON `<metadata>` element that
 * lets the editor reopen it with every animation still editable.
 * Elements are referenced by their SVG `id` (assigned at export if missing).
 */
import type { AnimationSpec } from '@/core/model';

export const APP_ID = 'svg-animator';
export const FORMAT_VERSION = 2;
export const METADATA_ID = 'svg-animator-data';

/** Ids v2 assigns at export to animated elements that had none. */
export const GENERATED_ID = /^sa-\d+$/;

export interface V2Destination {
  id: string;
  /** SVG id of the element. */
  target: string;
  name: string;
  animationId?: string;
  createdAt: string;
}

export interface V2Metadata {
  app: typeof APP_ID;
  version: number;
  /** SVG id → animations, in application order. */
  animations: Record<string, AnimationSpec[]>;
  destinations: V2Destination[];
  /** Set on clipboard content: children are in the source document's root user space. */
  clipboard?: boolean;
}

export function readV2Metadata(json: unknown): V2Metadata | null {
  if (typeof json !== 'object' || json === null) return null;
  const m = json as Partial<V2Metadata>;
  if (m.app !== APP_ID || typeof m.version !== 'number') return null;
  return {
    app: APP_ID,
    version: m.version,
    animations: typeof m.animations === 'object' && m.animations ? m.animations : {},
    destinations: Array.isArray(m.destinations) ? m.destinations : [],
    clipboard: m.clipboard === true,
  };
}

export function tryJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
