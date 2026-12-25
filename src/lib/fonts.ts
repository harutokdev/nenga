import { CORE_RANGE, SLICE_BITS, SLICE_KEYS } from '../generated/font-slices.ts';

export const BRUSH_FAMILY = 'Yuji Syuku';
const TIMEOUT_MS = 6000;

const slices = new Set(SLICE_KEYS.split(' '));
const core = CORE_RANGE.split(',').map((r) => r.replace('U+', '').split('-').map((h) => parseInt(h, 16)));
const pending = new Map<string, Promise<void>>();

const inCore = (c: number): boolean => core.some(([from, to]) => c >= from! && c <= (to ?? from!));

/** Names of the font files needed to draw `text`; characters the font lacks are left to the fallback. */
function filesFor(text: string): string[] {
  const files = new Set(['core']);
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (inCore(code)) continue;
    const key = (code >> SLICE_BITS).toString(16);
    if (slices.has(key)) files.add(key);
  }
  return [...files];
}

function load(file: string): Promise<void> {
  const known = pending.get(file);
  if (known) return known;
  const first = parseInt(file, 16) << SLICE_BITS;
  const unicodeRange = file === 'core' ? CORE_RANGE : `U+${first.toString(16)}-${(first + (1 << SLICE_BITS) - 1).toString(16)}`;
  const url = `${import.meta.env.BASE_URL}fonts/yuji/${file}.woff2`;
  const face = new FontFace(BRUSH_FAMILY, `url("${url}") format("woff2")`, { unicodeRange });
  const job = face.load().then(
    (ready) => {
      document.fonts.add(ready);
    },
    (error: unknown) => {
      // Allow a retry later; meanwhile the text falls back to a system Mincho.
      pending.delete(file);
      console.warn(`Brush font part "${file}" could not be loaded`, error);
    },
  );
  pending.set(file, job);
  return job;
}

/**
 * Resolves when `text` can be drawn with the brush font, or after a timeout on a bad connection.
 * `late` is called if the font still arrives after that.
 */
export async function ensureGlyphs(text: string, late: () => void): Promise<void> {
  let waiting = true;
  const loaded = Promise.all(filesFor(text).map(load)).then(() => {
    if (!waiting) late();
  });
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, TIMEOUT_MS));
  await Promise.race([loaded, timeout]);
  waiting = false;
}
