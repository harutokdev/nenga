import { decodeCard, encodeCard } from './link.ts';
import type { CardNames } from './names.ts';

const STEPS = ['done', 'preview', 'edit', 'another', 'seen'] as const;

/**
 * The way through the page is kept in the browser history. The sender first writes the names
 * (no entry of its own), then has the finished card, and from there looks at it, corrects a name
 * or writes another one. So the phone's back button goes back one step, and a page that the phone
 * dropped while LINE was open returns with its card. A receiver's page notes that its card was
 * seen, so that coming back to it leads to the choices at the end and not to the beginning.
 */
export interface Step {
  name: (typeof STEPS)[number];
  card: CardNames;
}

export const stateOf = ({ name, card }: Step): { name: string; code: string } => ({ name, code: encodeCard(card) });

/** Returns null for the first step and for anything this page did not store itself. */
export function readStep(state: unknown): Step | null {
  if (typeof state !== 'object' || state === null || !('name' in state) || !('code' in state)) return null;
  const name = STEPS.find((step) => step === state.name);
  if (!name || typeof state.code !== 'string') return null;
  const card = decodeCard(state.code);
  return card && { name, card };
}
