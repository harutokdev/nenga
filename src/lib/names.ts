export const HONORIFICS = ['さん', '様', 'ちゃん', 'くん', ''] as const;
export type Honorific = (typeof HONORIFICS)[number];

export interface CardNames {
  /** Empty when the card is meant for a whole group. */
  to: string;
  honorific: Honorific;
  from: string;
}

/** Room for a name, counted in full-width characters; Latin letters take about half as much. */
export const MAX_NAME_LENGTH = 16;
const HALF_WIDTH = /^[\u0020-\u024f\uff61-\uff9f]/;

// Control, zero-width and text-direction characters. The zero-width joiner (emoji) and the
// variation selectors (kanji variants such as 邉󠄀) are part of names and must stay.
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u180e\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff0-\ufffb]/g;
const KANA_WITH_LOOSE_MARK = /[\u3040-\u30ff][\u3099\u309a]/g;

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;

/** Characters as a reader counts them: 𠮷, 邉󠄀 and 👨‍👩‍👧 are one each. */
export const graphemes = (text: string): string[] =>
  segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);

const widthOf = (letter: string): number => (HALF_WIDTH.test(letter) ? 0.5 : 1);

/** Length of a line in full-width characters. */
export const lineLength = (text: string): number => graphemes(text).reduce((sum, letter) => sum + widthOf(letter), 0);

function shorten(letters: string[]): string {
  let width = 0;
  const end = letters.findIndex((letter) => (width += widthOf(letter)) > MAX_NAME_LENGTH);
  return (end < 0 ? letters : letters.slice(0, end)).join('').trim();
}

/**
 * Tidy a name from the form or from a link. Full Unicode normalisation is avoided on purpose:
 * it would silently swap registered name variants such as 神 for their standard forms.
 */
export function cleanName(raw: string): string {
  const text = raw
    .slice(0, 400)
    .replace(/\s+/g, ' ')
    .replace(INVISIBLE, '')
    .replace(KANA_WITH_LOOSE_MARK, (pair) => pair.normalize('NFC'))
    .replace(/ +/g, ' ')
    .trim();
  return shorten(graphemes(text));
}

const LONGEST_LINE = 9.5;
const BREAKS = new Set(Array.from(' ・＝=、,&＆'));

/**
 * A name too long for one line, such as the first names of a whole family, in two lines of
 * similar length. It breaks after a space or dot unless that would leave the lines uneven.
 */
export function splitName(name: string): string[] {
  const letters = graphemes(name);
  const total = lineLength(name);
  if (total <= LONGEST_LINE) return [name];
  let best = 0;
  let least = Infinity;
  let before = 0;
  letters.forEach((letter, i) => {
    before += widthOf(letter);
    const uneven = Math.abs(before * 2 - total) + (BREAKS.has(letter) ? 0 : total * 0.45);
    if (i < letters.length - 1 && uneven < least) {
      least = uneven;
      best = i + 1;
    }
  });
  // The new line itself separates the two halves.
  const end = BREAKS.has(letters[best - 1]!) ? best - 1 : best;
  return [letters.slice(0, end).join(''), letters.slice(best).join('').trim()];
}

const ENDINGS = ['さん', 'さま', '様', 'ちゃん', 'くん', '君', '先生', '殿', '氏', '一同'];

/** True when the name already says how it is addressed, e.g. お母さん, 田中先生, 山田家. */
export function hasHonorific(name: string): boolean {
  if (name.endsWith('家')) return graphemes(name).length >= 3;
  return ENDINGS.some((ending) => name.length > ending.length && name.endsWith(ending));
}

export function addressee(name: string, honorific: Honorific): string {
  if (!name || !honorific || hasHonorific(name)) return name;
  return honorific === '様' && name.includes(' ') ? `${name} ${honorific}` : `${name}${honorific}`;
}

/** The form for a card to somebody else. `signature` is how the writer signed before, if known. */
export const nextCard = (signature: string): CardNames => ({ to: '', honorific: 'さん', from: signature });

/** The form a receiver starts from when sending a card back. */
export function replyTo(card: CardNames): CardNames {
  return {
    to: card.from,
    honorific: hasHonorific(card.from) ? '' : 'さん',
    // "お母さん" is what others call the receiver, not how they sign.
    from: hasHonorific(card.to) ? '' : card.to,
  };
}
