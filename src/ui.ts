import type { Insets } from './scene/camera.ts';

export type Mode = 'loading' | 'compose' | 'done' | 'received' | 'playing' | 'after';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id} in index.html`);
  return found as T;
}

export const ui = {
  sky: element<HTMLMetaElement>('sky'),
  stage: element<HTMLCanvasElement>('stage'),
  main: element('main'),
  loading: element('loading'),
  veil: element('veil'),
  compose: element<HTMLFormElement>('compose'),
  composeTitle: element('compose-title'),
  make: element<HTMLButtonElement>('make'),
  note: element('note'),
  cancel: element<HTMLButtonElement>('cancel'),
  to: element<HTMLInputElement>('to'),
  honorific: element<HTMLSelectElement>('honorific'),
  from: element<HTMLInputElement>('from'),
  fromError: element('from-error'),
  done: element('done'),
  doneTitle: element('done-title'),
  doneLead: element('done-lead'),
  doneHow: element('done-how'),
  sendLine: element<HTMLAnchorElement>('send-line'),
  sendApp: element<HTMLButtonElement>('send-app'),
  copy: element<HTMLButtonElement>('copy'),
  preview: element<HTMLButtonElement>('preview'),
  edit: element<HTMLButtonElement>('edit'),
  another: element<HTMLButtonElement>('another'),
  received: element('received'),
  ripple: element('ripple'),
  open: element<HTMLButtonElement>('open'),
  after: element('after'),
  replay: element<HTMLButtonElement>('replay'),
  reply: element<HTMLButtonElement>('reply'),
  back: element<HTMLButtonElement>('back'),
  onward: element<HTMLButtonElement>('onward'),
  sound: element<HTMLButtonElement>('sound'),
  plain: element('plain'),
  plainTo: element('plain-to'),
  plainFrom: element('plain-from'),
  spoken: element('spoken'),
  toast: element('toast'),
};

export function showMode(mode: Mode): void {
  document.body.dataset.mode = mode;
  ui.loading.hidden = mode !== 'loading';
  ui.compose.hidden = mode !== 'compose';
  ui.done.hidden = mode !== 'done';
  ui.preview.hidden = mode !== 'done';
  ui.received.hidden = mode !== 'received';
  // Laid out while the card plays, so the camera already leaves room for the buttons.
  ui.after.hidden = mode !== 'playing' && mode !== 'after';
  ui.sound.hidden = mode === 'loading' || mode === 'compose' || mode === 'done';
}

/** The browser's own bars follow the sky. */
export function showSky(color: string): void {
  if (ui.sky.content === color) return;
  ui.sky.content = color;
  document.documentElement.style.setProperty('--sky', color);
}

const EDGE = 12;
const ROOMY_WIDTH = 900;
/** Strip kept free below the card for the 「ひらいて見る」 button; matches `.peek` in styles.css. */
const PEEK_ROOM = 72;

/** Which part of the screen the current controls cover. */
export function coveredArea(mode: Mode): Insets {
  const { innerWidth: width, innerHeight: height } = window;
  const top = window.visualViewport ? Math.max(0, window.visualViewport.offsetTop) : 0;
  const free: Insets = { top, right: 0, bottom: 0, left: 0 };
  const panel = mode === 'compose' ? ui.compose : mode === 'done' ? ui.done : mode === 'playing' || mode === 'after' ? ui.after : null;
  if (mode === 'received') return { ...free, bottom: 104 };
  if (!panel) return free;
  // offset* ignores the entrance animation, unlike getBoundingClientRect.
  const beside = panel.offsetLeft > width * 0.3;
  const peek = mode === 'done' ? PEEK_ROOM : 0;
  if (beside) {
    const right = width - panel.offsetLeft;
    // The two buttons at the end only push the card aside where they would touch it.
    if (panel === ui.after) return width < ROOMY_WIDTH ? { ...free, right: right * 0.7 } : free;
    return { ...free, right: right + EDGE, bottom: peek && peek + EDGE };
  }
  return { ...free, bottom: panel.offsetHeight + keyboardHeight(height) + peek };
}

/** Fill `box` with short phrases that wrap as a whole, never in the middle of a word. */
export function setPhrases(box: HTMLElement, phrases: string[]): void {
  box.replaceChildren(
    ...phrases.filter(Boolean).map((text) => {
      const phrase = document.createElement('span');
      phrase.textContent = text;
      return phrase;
    }),
  );
}

export function keyboardHeight(height = window.innerHeight): number {
  const view = window.visualViewport;
  if (!view || view.scale > 1.05) return 0;
  const hidden = height - view.height - view.offsetTop;
  return hidden > 60 ? hidden : 0;
}

let toastTimer = 0;

export function toast(message: string, milliseconds = 2600): void {
  ui.toast.textContent = message;
  ui.toast.classList.add('shown');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => ui.toast.classList.remove('shown'), milliseconds);
}

const VEIL_MS = 720;

/** `color`: of the page that comes next, so that the change of page does not flash. */
export async function lowerVeil(color = ''): Promise<void> {
  ui.veil.style.background = color;
  ui.veil.classList.add('shut');
  // A second tap on the same button must not count.
  ui.main.inert = true;
  await new Promise((resolve) => setTimeout(resolve, VEIL_MS));
}

export function liftVeil(): void {
  ui.main.inert = false;
  ui.veil.classList.remove('shut');
}

/** Close the curtain, change something behind it, open it again. */
export async function behindVeil(change: () => void): Promise<void> {
  await lowerVeil();
  change();
  liftVeil();
}
