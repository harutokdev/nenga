import { expect, test, type Page } from '@playwright/test';
import { CARD, isPhone, linkTo, SHOW, visit } from './pages.ts';

/** What can go wrong on real phones and on the crowded networks of a New Year's night. */

declare global {
  interface Window {
    /** Where in the track the music was started, once for each start. */
    musicStarts: number[];
    sound: BaseAudioContext;
  }
}

async function watchMusic(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.musicStarts = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, when?: number, offset = 0): void {
      window.sound = this.context;
      window.musicStarts.push(offset);
      start.call(this, when, offset);
    };
  });
}

const musicStarts = (page: Page): Promise<number[]> => page.evaluate(() => window.musicStarts);

/**
 * A browser as choosy as an iPhone: sound may begin during this event only,
 * and a click is sent only to elements that listen for it themselves.
 */
async function allowSoundOnlyDuring(page: Page, allowed: string): Promise<void> {
  await page.addInitScript((type) => {
    const resume = AudioContext.prototype.resume;
    let waiting: Array<() => void> = [];
    AudioContext.prototype.resume = function (this: AudioContext): Promise<void> {
      const running = new Promise<void>((resolve) => waiting.push(resolve));
      if (window.event?.type === type) {
        void resume.call(this).then(() => {
          for (const done of waiting) done();
          waiting = [];
        });
      }
      return running;
    };
    const listening = new Set<EventTarget>();
    const listen = EventTarget.prototype.addEventListener;
    HTMLElement.prototype.addEventListener = function (this: HTMLElement, ...args: unknown[]): void {
      if (args[0] === 'click') listening.add(this);
      (listen as (...args: unknown[]) => void).apply(this, args);
    };
    addEventListener('click', (event) => {
      if (!event.composedPath().some((element) => listening.has(element))) event.stopImmediatePropagation();
    }, true);
  }, allowed);
}

for (const part of ['touchend', 'click']) {
  test(`tapping the card itself brings the music, even if only its ${part} counts as leave to play sound`, async ({ page }) => {
    await watchMusic(page);
    await allowSoundOnlyDuring(page, part);
    await visit(page, linkTo(CARD));
    test.skip(!(await isPhone(page)), 'only phones are this choosy');
    await page.touchscreen.tap(195, 260);
    await expect(page.locator('body')).toHaveAttribute('data-mode', 'playing');
    await expect.poll(() => musicStarts(page)).toHaveLength(1);
  });
}

test('the show goes on when a call or an alarm stops the clock of the sound', async ({ page }) => {
  await page.addInitScript(() => {
    const clock = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime')!;
    let stopped: number | null = null;
    Object.defineProperty(BaseAudioContext.prototype, 'currentTime', {
      get(this: BaseAudioContext): number {
        const now = clock.get!.call(this) as number;
        if (now > 2) stopped ??= now;
        return stopped ?? now;
      },
    });
  });
  await visit(page, linkTo(CARD));
  await page.getByRole('button', { name: /してひらく$/ }).click();
  await page.getByRole('button', { name: 'もう一度見る' }).waitFor({ timeout: 24_000 });
});

test('after a call the music joins in again where the picture is', async ({ page }) => {
  await watchMusic(page);
  await visit(page, linkTo(CARD));
  await page.getByRole('button', { name: /してひらく$/ }).click();
  await expect.poll(() => musicStarts(page)).toHaveLength(1);
  await page.evaluate(() => (window.sound as AudioContext).suspend());
  await page.waitForTimeout(2500);
  await page.evaluate(() => (window.sound as AudioContext).resume());
  await expect.poll(() => musicStarts(page)).toHaveLength(2);
  expect((await musicStarts(page))[1]).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'もう一度見る' }).waitFor(SHOW);
  expect(await musicStarts(page)).toHaveLength(2);
});

test('a phone that cannot run the 3D programs gets the greeting in type', async ({ page }) => {
  await page.addInitScript(() => {
    const original = WebGL2RenderingContext.prototype.getProgramParameter;
    WebGL2RenderingContext.prototype.getProgramParameter = function (this: WebGL2RenderingContext, program: WebGLProgram, name: number): unknown {
      return name === this.LINK_STATUS ? false : original.call(this, program, name);
    };
  });
  await visit(page, linkTo(CARD));
  await page.getByRole('button', { name: /してひらく$/ }).click();
  await expect(page.locator('#plain')).toBeVisible();
  await expect(page.locator('#plain-to')).toHaveText('ゆきこさん');
});

test('a page that did not load completely says so, and a tap tries again', async ({ page }) => {
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.goto(linkTo(CARD));
  const message = page.getByRole('status').filter({ hasText: '読み込めませんでした' });
  await expect(message).toBeVisible();
  await page.unroute('**/assets/*.js');
  await message.click();
  await expect(page.getByRole('button', { name: /してひらく$/ })).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveTitle('年賀状がとどいています');
});
