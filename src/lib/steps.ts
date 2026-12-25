import { decodeCard, encodeCard } from './link.ts';
import type { CardNames } from './names.ts';

/**
 * The sender's way through the page is kept in the browser history: first writing the names
 * (no entry of its own), then the finished card, then looking at it. So the phone's back button
 * goes back one step, and a page that the phone dropped while LINE was open returns with its card.
 */
export interface Step {
  name: 'done' | 'preview';
  card: CardNames;
}

export const stateOf = ({ name, card }: Step): { name: string; code: string } => ({ name, code: encodeCard(card) });

/** Returns null for the first step and for anything this page did not store itself. */
export function readStep(state: unknown): Step | null {
  if (typeof state !== 'object' || state === null || !('name' in state) || !('code' in state)) return null;
  const { name, code } = state;
  if ((name !== 'done' && name !== 'preview') || typeof code !== 'string') return null;
  const card = decodeCard(code);
  return card && { name, card };
}
