import { ensureGlyphs } from './lib/fonts.ts';
import { cardUrl, decodeCard, encodeCard, readCard } from './lib/link.ts';
import { recall, remember } from './lib/memory.ts';
import { addressee, cleanName, hasHonorific, HONORIFICS, replyTo, type CardNames, type Honorific } from './lib/names.ts';
import { canShare, copyText, lineShareUrl, shareMessage, shareToApp } from './lib/share.ts';
import { Soundtrack } from './lib/soundtrack.ts';
import { readStep, stateOf } from './lib/steps.ts';
import { Player } from './player.ts';
import { CUE } from './scene/cues.ts';
import { World } from './scene/world.ts';
import { behindVeil, coveredArea, keyboardHeight, setPhrases, showMode, showSky, toast, ui, type Mode } from './ui.ts';

const TYPING_PAUSE_MS = 90;
const CHIME = { ram: 2340, lamb: 3050 } as const;
/** Losing the graphics twice within this time means the phone cannot hold the 3D card. */
const RETRY_AFTER_MS = 30_000;

const received = readCard(new URL(location.href));
const brokenLink = !received && location.hash.length > 1;
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const onPhone = matchMedia('(pointer: coarse)').matches;
const soundtrack = new Soundtrack(`${import.meta.env.BASE_URL}audio/nenga.mp3`, recall('muted') === '1');

let mode: Mode = 'loading';
/** Set when the phone dropped the page after a card was finished, for example while LINE was open. */
const returning = received ? null : readStep(history.state);
let card: CardNames = received ?? returning?.card ?? takeDraft() ?? { to: '', honorific: 'さん', from: cleanName(recall('from')) };
let world: World | null = null;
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
  await ensureGlyphs(`${names.to}へ${names.from}謹賀新年`, () => {
    if (turn === latestCover) void refreshAll(c);
  });
  if (turn !== latestCover) return false;
  world?.writeCover(names);
  return true;
}

async function refreshAll(c: CardNames): Promise<void> {
  if (await refreshCover(c)) world?.writeMessage(namesOf(c));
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
  document.title = '年賀状をおくる';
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

const messageText = (): string => shareMessage(cardUrl(location.href, card), card.from);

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
  ui.reply.hidden = own;
  ui.back.hidden = !own;
  if (!world || !player) {
    showPlain();
    return;
  }
  const start = player;
  go('playing');
  if (lessMotion) void behindVeil(() => start.play(CUE.settled));
  else start.play();
}

function greetingComplete(): void {
  const { to, from } = namesOf(card);
  ui.spoken.textContent = `${to ? `${to}へ。` : ''}あけましておめでとうございます。本年もどうぞよろしくお願いいたします。${from}より`;
  go('after');
}

function replay(): void {
  soundtrack.unlock();
  if (!world || !player) return;
  const again = player;
  go('playing');
  void behindVeil(() => again.play(lessMotion ? CUE.settled : 0));
}

function reply(): void {
  soundtrack.stop();
  history.replaceState(null, '', location.pathname);
  const back = replyTo(card);
  ui.plain.hidden = true;
  void behindVeil(() => compose({ ...back, from: back.from || cleanName(recall('from')) }));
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
      if (world) world.attention = field === ui.to ? 'to' : 'from';
      if (onPhone) document.body.dataset.typing = 'true';
      layout();
    });
    field.addEventListener('blur', () => {
      // The other name may be receiving the focus right now.
      setTimeout(() => {
        if (document.activeElement === ui.to || document.activeElement === ui.from) return;
        if (world) world.attention = null;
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
  ui.reply.addEventListener('click', reply);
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
}

/** Page elements that follow the picture: the rings round the knot and the colour of the sky. */
function followPicture(): void {
  if (mode === 'received' && world) {
    const { x, y } = world.knotOnScreen();
    ui.ripple.style.transform = `translate(${x}px, ${y}px)`;
  }
  showSky(player?.day ?? false);
  requestAnimationFrame(followPicture);
}

function buildWorld(): void {
  try {
    world = new World(ui.stage);
    player = new Player(world, soundtrack, ui.stage);
    player.onEnd = greetingComplete;
    player.onTap = (x, y) => {
      if (mode === 'received' || mode === 'done') openCard();
      else if (mode === 'after' && world && player) {
        const hit = world.poke(x, y, player.time);
        if (hit) soundtrack.chime(CHIME[hit]);
      }
    };
    ui.stage.addEventListener('webglcontextlost', graphicsLost);
  } catch (error: unknown) {
    withoutWorld(error);
  }
}

function withoutWorld(reason: unknown): void {
  console.warn('3D is not available; showing the plain card', reason);
  world = null;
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
  withoutWorld('graphics context lost twice');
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
  document.title = received ? '年賀状がとどいています' : '年賀状をおくる';

  buildWorld();
  try {
    await refreshAll(card);
    world?.warmUp();
  } catch (error: unknown) {
    withoutWorld(error);
  }
  if (received) go('received');
  else if (returning) {
    if (returning.name === 'preview') rewindHistory();
    fillForm(card);
    showDone(card);
  } else compose(card);
  player?.start();
  followPicture();
  document.documentElement.dataset.ready = '1';
  if (received) soundtrack.preload();
  if (brokenLink) {
    history.replaceState(history.state, '', location.pathname);
    toast('リンクが途中で切れているため、年賀状をひらけませんでした', 8000);
  }
}

void start();

if (import.meta.env.DEV) {
  Object.assign(window, {
    nenga: { freeze: (t: number, clock?: number) => player?.freeze(t, clock), sharp: () => player?.keepSharp(), world: () => world },
  });
}
