import { cleanName, HONORIFICS, type CardNames } from './names.ts';

/**
 * A card lives entirely in its link: `#` + base64url("<honorific index><to>\n<from>") + two
 * check characters. The part after `#` is never sent to a server, so no name leaves the
 * sender's and the receiver's phones.
 */
const CHECK_SPACE = 36 * 36;
const MAX_CODE_LENGTH = 1200;

function checkOf(body: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < body.length; i++) hash = Math.imul(hash ^ body.charCodeAt(i), 0x01000193) >>> 0;
  return (hash % CHECK_SPACE).toString(36).padStart(2, '0');
}

export function encodeCard(card: CardNames): string {
  const index = Math.max(0, HONORIFICS.indexOf(card.honorific));
  const bytes = new TextEncoder().encode(`${index}${cleanName(card.to)}\n${cleanName(card.from)}`);
  const body = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return body + checkOf(body);
}

/** Returns null for anything that is not a complete, undamaged card. */
export function decodeCard(code: string): CardNames | null {
  if (code.length > MAX_CODE_LENGTH || !/^[A-Za-z0-9_-]{5,}$/.test(code)) return null;
  const body = code.slice(0, -2);
  if (checkOf(body) !== code.slice(-2)) return null;
  try {
    const binary = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const split = text.indexOf('\n');
    const honorific = HONORIFICS[Number(text[0])];
    if (split < 1 || honorific === undefined) return null;
    return { to: cleanName(text.slice(1, split)), honorific, from: cleanName(text.slice(split + 1)) };
  } catch {
    // Not valid base64 or UTF-8: treat it like any other broken link.
    return null;
  }
}

export function cardUrl(page: string, card: CardNames): string {
  const url = new URL(page);
  url.search = '';
  url.hash = encodeCard(card);
  return url.href;
}

/** The card carried by a link, or null when there is none or the link was damaged. */
export function readCard(url: URL): CardNames | null {
  const code = url.hash.slice(1);
  return code ? decodeCard(code) : null;
}

/** Marks names that are handed from one page to the other and not sent to anybody. No card's code has a dot. */
const DRAFT = 'write.';

export function draftUrl(page: string, card: CardNames): string {
  const url = new URL(page);
  // A page that hands over to its own twin has to load again, which a new `#` alone does not bring about.
  url.search = 'write';
  url.hash = DRAFT + encodeCard(card);
  return url.href;
}

export function readDraft(url: URL): CardNames | null {
  const code = url.hash.slice(1);
  return code.startsWith(DRAFT) ? decodeCard(code.slice(DRAFT.length)) : null;
}
