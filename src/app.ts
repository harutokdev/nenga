import { ensureGlyphs } from './lib/fonts.ts';
import { cardUrl, decodeCard, draftUrl, encodeCard, readCard, readDraft } from './lib/link.ts';
import { recall, remember } from './lib/memory.ts';
import { addressee, cleanName, hasHonorific, HONORIFICS, replyTo, type CardNames, type Honorific } from './lib/names.ts';
import { canShare, copyText, lineShareUrl, shareToApp } from './lib/share.ts';
import { Soundtrack } from './lib/soundtrack.ts';
import { readStep, stateOf } from './lib/steps.ts';
import { Player } from './player.ts';
import type { Names, Show } from './scene/show.ts';
import type { Texts } from './texts.ts';
import { behindVeil, coveredArea, keyboardHeight, liftVeil, lowerVeil, setPhrases, showMode, showSky, toast, ui, type Mode } from './ui.ts';

const TYPING_PAUSE_MS = 90;
const CHIME = { ram: 2340, lamb: 3050 } as const;
/** Losing the graphics twice within this time means the phone cannot hold the 3D card. */
const RETRY_AFTER_MS = 30_000;

/** What makes one page differ from the other. */
export interface Edition {
  texts: Texts;
  createShow: (canvas: HTMLCanvasElement) => Show;
  music: string;
  /** Title of the page for the one who receives the link. */
  receivedTitle: string;
  brokenLink: string;
  /** Everything written with the brush besides the names. */
  printed: string;
  /** The whole greeting, for screen readers. */
  spoken: (names: Names) => string;
  /** The text that is sent along with the link. */
  message: (url: string, from: string) => string;
  /** The page on which a received card is answered. An answer needs no answer. */
  answer: Texts | null;
}

let edition: Edition;
const received = readCard(new URL(location.href));
/** Names handed over by the page on which the card was received. */
const handedOver = received ? null : readDraft(new URL(location.href));
const brokenLink = !received && !handedOver && location.hash.length > 1;
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const onPhone = matchMedia('(pointer: coarse)').matches;
let soundtrack: Soundtrack;

let mode: Mode = 'loading';
/** Set when the phone dropped the page after a card was finished, for example while LINE was open. */
const returning = received || handedOver ? null : readStep(history.state);
let card: CardNames = received ?? handedOver ?? returning?.card ?? takeDraft() ?? { to: '', honorific: 'さん', from: cleanName(recall('from')) };
let show: Show | null = null;
let player: Player | null = null;

function go(next: Mode): void {
  mode = next;
  showMode(next);
  layout();
}

function layout(): void {
  const covered = coveredArea(mode);
  const { style } = document.documentElement;
  style.setProperty('--keyboard', `${keyboardHeight()}px`);
  style.setProperty('--covered-bottom', `${covered.bottom}px`);
  style.setProperty('--covered-right', `${covered.right}px`);
  if (player) player.insets = covered;
}

/** Names that were on the form when the page had to reload itself. */
function takeDraft(): CardNames | null {
  const draft = decodeCard(recall('draft'));
  if (draft) remember('draft', '');
  return draft;
}

const namesOf = (c: CardNames): { to: string; from: string } => ({ to: addressee(c.to, c.honorific), from: c.from });

// ---- writing the card -------------------------------------------------------------------

function formCard(): CardNames {
  const to = cleanName(ui.to.value);
  const chosen = HONORIFICS.find((h) => h === ui.honorific.value) ?? 'さん';
  const honorific: Honorific = to && !hasHonorific(to) ? chosen : '';
  return { to, honorific, from: cleanName(ui.from.value) };
}

function fillForm(c: CardNames): void {
  ui.to.value = c.to;
  ui.honorific.value = c.to && hasHonorific(c.to) ? '' : c.honorific || 'さん';
  ui.from.value = c.from;
}

let latestCover = 0;

/** Brush the names onto the closed card as soon as their characters have loaded. False if newer names overtook them. */
async function refreshCover(c: CardNames): Promise<boolean> {
  const turn = ++latestCover;
  const names = namesOf(c);
  await ensureGlyphs(`${names.to}へ${names.from}${edition.printed}`, () => {
    if (turn === latestCover) void refreshAll(c);
  });
  if (turn !== latestCover) return false;
  show?.writeCover(names);
  return true;
}

async function refreshAll(c: CardNames): Promise<void> {
  if (await refreshCover(c)) show?.writeMessage(namesOf(c));
}

let typingTimer = 0;
function onType(): void {
  clearTimeout(typingTimer);
  typingTimer = window.setTimeout(() => void refreshCover(formCard()), TYPING_PAUSE_MS);
  if (ui.from.value.trim()) setFromError('');
}

function setFromError(message: string): void {
  ui.fromError.textContent = message;
  if (message) ui.from.setAttribute('aria-invalid', 'true');
  else ui.from.removeAttribute('aria-invalid');
}

function compose(c: CardNames): void {
  card = c;
  fillForm(c);
  player?.close();
  void refreshCover(c);
  document.title = edition.texts.write;
  go('compose');
}

function finishCard(event: SubmitEvent): void {
  event.preventDefault();
  const made = formCard();
  if (!made.from) {
    setFromError('お名前を入れてください');
    ui.from.focus();
    return;
  }
  remember('from', made.from);
  (document.activeElement as HTMLElement | null)?.blur();
  void refreshAll(made);
  soundtrack.preload();
  finish(made);
}

function finish(made: CardNames): void {
  history.pushState(stateOf({ name: 'done', card: made }), '');
  showDone(made);
  ui.doneTitle.focus({ preventScroll: true });
}

function showDone(made: CardNames): void {
  card = made;
  ui.sendLine.href = lineShareUrl(messageText());
  const { to, from } = namesOf(made);
  setPhrases(ui.doneLead, [to && `${to}へ`, `${from}より`]);
  go('done');
}

const messageText = (): string => edition.message(cardUrl(location.href, card), card.from);

async function copyLink(): Promise<void> {
  toast((await copyText(messageText())) ? 'コピーしました' : 'コピーできませんでした。ほかの方法で送ってください');
}

async function sendToApp(): Promise<void> {
  if ((await shareToApp(messageText())) === 'failed') await copyLink();
}

// ---- opening the card -------------------------------------------------------------------

function openCard(): void {
  soundtrack.unlock();
  // A card opened from a link can be answered; one's own card leads back to sending it.
  const own = mode === 'done';
  if (own) history.pushState(stateOf({ name: 'preview', card }), '');
  ui.reply.hidden = own || !edition.answer;
  ui.back.hidden = !own;
  if (!show || !player) {
    showPlain();
    return;
  }
  const [scene, start] = [show, player];
  go('playing');
  if (lessMotion) void behindVeil(() => start.play(scene.moments.settled));
  else start.play();
}

function greetingComplete(): void {
  ui.spoken.textContent = edition.spoken(namesOf(card));
  go('after');
}

function replay(): void {
  soundtrack.unlock();
  if (!show || !player) return;
  const [scene, again] = [show, player];
  go('playing');
  void behindVeil(() => again.play(lessMotion ? scene.moments.settled : 0));
}

/** Answers are written on a page of their own, which already knows both names. */
async function reply(): Promise<void> {
  const { answer } = edition;
  if (!answer) return;
  soundtrack.stop();
  await lowerVeil(answer.sky);
  location.assign(draftUrl(new URL(answer.page, location.href).href, replyTo(card)));
}

/** The greeting as plain type, for browsers that cannot draw the card. */
function showPlain(): void {
  const { to, from } = namesOf(card);
  ui.plainTo.textContent = to;
  ui.plainFrom.textContent = from;
  ui.plain.hidden = false;
  ui.replay.hidden = true;
  go('after');
}

/** Sound may only begin with a tap, and browsers differ in which part of the tap they accept. */
function allowSound(): void {
  if (mode === 'playing' || mode === 'after') soundtrack.unlock();
}

function toggleSound(): void {
  soundtrack.muted = !soundtrack.muted;
  remember('muted', soundtrack.muted ? '1' : '');
  showSound();
}

function showSound(): void {
  ui.sound.setAttribute('aria-pressed', String(!soundtrack.muted));
  ui.sound.setAttribute('aria-label', soundtrack.muted ? '音を出す' : '音を消す');
}

// ---- the phone's back button ------------------------------------------------------------

let ignoreNextStep = false;

/** Our own buttons change the screen themselves; the history only has to follow. */
function rewindHistory(): void {
  ignoreNextStep = true;
  history.back();
}

function followHistory({ state }: PopStateEvent): void {
  if (ignoreNextStep) {
    ignoreNextStep = false;
    return;
  }
  const step = readStep(state);
  if (!step) compose(card);
  else if (step.name === 'preview') rewindHistory();
  else if (mode === 'playing' || mode === 'after') void behindVeil(closePreview);
  else showDone(step.card);
}

function closePreview(): void {
  player?.close();
  ui.plain.hidden = true;
  go('done');
}

function editNames(): void {
  compose(card);
  rewindHistory();
}

function writeAnother(): void {
  // The keyboard only opens for a focus that happens during the tap itself.
  compose({ to: '', honorific: 'さん', from: card.from });
  ui.to.focus();
  rewindHistory();
}

function leavePreview(): void {
  rewindHistory();
  void behindVeil(closePreview);
}

// ---- wiring -----------------------------------------------------------------------------

/** Enter that only confirms a kanji conversion must not leave the field. Safari reports it by the old key code. */
const confirmsConversion = (e: KeyboardEvent): boolean => e.isComposing || e.keyCode === 229;

function listen(): void {
  ui.compose.addEventListener('submit', finishCard);
  ui.compose.addEventListener('input', onType);
  for (const field of [ui.to, ui.from]) {
    field.addEventListener('focus', () => {
      if (show) show.attention = field === ui.to ? 'to' : 'from';
      if (onPhone) document.body.dataset.typing = 'true';
      layout();
    });
    field.addEventListener('blur', () => {
      // The other name may be receiving the focus right now.
      setTimeout(() => {
        if (document.activeElement === ui.to || document.activeElement === ui.from) return;
        if (show) show.attention = null;
        delete document.body.dataset.typing;
        layout();
      }, 60);
    });
  }
  ui.to.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || confirmsConversion(e)) return;
    e.preventDefault();
    ui.from.focus();
  });
  ui.from.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || confirmsConversion(e) || !onPhone) return;
    e.preventDefault();
    ui.from.blur();
  });

  ui.sendApp.addEventListener('click', () => void sendToApp());
  ui.copy.addEventListener('click', () => void copyLink());
  ui.preview.addEventListener('click', openCard);
  ui.edit.addEventListener('click', editNames);
  ui.another.addEventListener('click', writeAnother);
  ui.open.addEventListener('click', openCard);
  ui.replay.addEventListener('click', replay);
  ui.reply.addEventListener('click', () => void reply());
  ui.back.addEventListener('click', leavePreview);
  ui.sound.addEventListener('click', toggleSound);
  addEventListener('popstate', followHistory);
  // iPhones send a click only to elements that listen for it themselves, so the document would miss it.
  for (const tapped of [ui.stage, ui.sound]) {
    tapped.addEventListener('touchend', allowSound);
    tapped.addEventListener('click', allowSound);
  }

  addEventListener('resize', layout);
  window.visualViewport?.addEventListener('resize', layout);
  window.visualViewport?.addEventListener('scroll', layout);
  // A second card opened in the same tab only changes the part after "#".
  addEventListener('hashchange', () => location.reload());
  // Back from the page of the answer: the browser may show this one again just as it was left.
  addEventListener('pageshow', (e) => {
    if (e.persisted) liftVeil();
  });
}

/** Page elements that follow the picture: the rings round the knot and the colour of the sky. */
function followPicture(): void {
  if (mode === 'received' && show) {
    const { x, y } = show.tapSpot();
    ui.ripple.style.transform = `translate(${x}px, ${y}px)`;
  }
  showSky(player?.sky ?? edition.texts.sky);
  requestAnimationFrame(followPicture);
}

function buildShow(): void {
  try {
    show = edition.createShow(ui.stage);
    player = new Player(show, soundtrack, ui.stage);
    player.onEnd = greetingComplete;
    player.onTap = (x, y) => {
      if (mode === 'received' || mode === 'done') openCard();
      else if (mode === 'after' && show && player) {
        const hit = show.poke(x, y, player.time);
        if (hit) soundtrack.chime(CHIME[hit]);
      }
    };
    ui.stage.addEventListener('webglcontextlost', graphicsLost);
  } catch (error: unknown) {
    withoutShow(error);
  }
}

function withoutShow(reason: unknown): void {
  console.warn('3D is not available; showing the plain card', reason);
  show = null;
  player = null;
}

/** Phones take the graphics memory back from pages left in the background. Start over, once. */
function graphicsLost(): void {
  if (mode === 'compose') remember('draft', encodeCard(formCard()));
  const lastTime = Number(recall('lost'));
  remember('lost', String(Date.now()));
  if (Date.now() - lastTime > RETRY_AFTER_MS) {
    location.reload();
    return;
  }
  player?.close();
  withoutShow('graphics context lost twice');
  if (mode === 'playing' || mode === 'after') showPlain();
}

async function start(): Promise<void> {
  listen();
  showSound();
  ui.sendLine.hidden = !onPhone;
  if (!onPhone) ui.open.textContent = 'クリックしてひらく';
  ui.doneHow.hidden = onPhone;
  ui.copy.classList.toggle('primary', !onPhone);
  ui.sendApp.hidden = !canShare();
  document.title = received ? edition.receivedTitle : edition.texts.write;
  if (handedOver) {
    // The names have arrived; a reload must not bring them back over later changes.
    history.replaceState(null, '', location.pathname);
    card = { ...handedOver, from: handedOver.from || cleanName(recall('from')) };
  }

  buildShow();
  try {
    await refreshAll(card);
    show?.warmUp();
  } catch (error: unknown) {
    withoutShow(error);
  }
  if (received) go('received');
  else if (returning) {
    if (returning.name === 'preview') rewindHistory();
    fillForm(card);
    showDone(card);
  } else {
    compose(card);
    // With both names known there is nothing left to write, only to check.
    if (handedOver && card.to && card.from) finish(card);
  }
  player?.start();
  followPicture();
  document.documentElement.dataset.ready = '1';
  if (received) soundtrack.preload();
  if (brokenLink) {
    history.replaceState(history.state, '', location.pathname);
    toast(edition.brokenLink, 8000);
  }
}

export function startApp(chosen: Edition): void {
  edition = chosen;
  soundtrack = new Soundtrack(`${import.meta.env.BASE_URL}${edition.music}`, recall('muted') === '1');
  void start();
  if (import.meta.env.DEV) {
    Object.assign(window, {
      nenga: { freeze: (t: number, clock?: number) => player?.freeze(t, clock), sharp: () => player?.keepSharp(), world: () => show },
    });
  }
}
