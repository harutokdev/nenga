import { expect, test, type Page } from '@playwright/test';
import type { CardNames } from '../../src/lib/names.ts';
import { CARD, isPhone, linkTo, ready, REPLY, REPLY_PAGE, SHOW, visit } from './pages.ts';

/** The answer to a card has a page, a picture and a story of its own. */

const opener = /してひらく$/;

async function answer(page: Page, card: CardNames): Promise<void> {
  await visit(page, linkTo(card));
  await page.getByRole('button', { name: opener }).click();
  await page.getByRole('button', { name: 'お返しを送る' }).click(SHOW);
  await page.waitForURL(/reply\.html$/);
  await ready(page);
}

/** The link as the sender hands it on. */
async function linkOf(page: Page, browserName: string): Promise<string> {
  if (await isPhone(page)) {
    const share = await page.getByRole('link', { name: 'LINEで送る' }).getAttribute('href');
    return new URL(share!).searchParams.get('text')!.split('\n').at(-1)!;
  }
  if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'リンクをコピー' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'コピーしました' })).toBeVisible();
  return (await page.evaluate(() => navigator.clipboard.readText())).split('\n').at(-1)!;
}

test('the answer is ready to send at once, and arrives as a card that asks for no further answer', async ({ page, browserName }) => {
  await answer(page, CARD);
  await expect(page).toHaveTitle('お返しをおくる');
  await expect(page.getByRole('heading', { name: 'お返しができました' })).toBeVisible();
  await expect(page.locator('#done')).toContainText('佐藤 美智子さんへ');
  await expect(page.locator('#done')).toContainText('ゆきこより');

  const link = await linkOf(page, browserName);
  expect(new URL(link).pathname).toBe('/reply.html');
  await page.goto('about:blank');
  await visit(page, link);
  await expect(page).toHaveTitle('お返しがとどいています');
  await page.getByRole('button', { name: opener }).click();
  await page.getByRole('button', { name: 'もう一度見る' }).waitFor(SHOW);
  await expect(page.locator('#spoken')).toHaveText('佐藤 美智子さんへ。年賀状をありがとうございます。本年もどうぞよろしくお願いいたします。ゆきこより');
  await expect(page.getByRole('button', { name: 'お返しを送る' })).toBeHidden();
  await expect(page.getByRole('button', { name: '送る画面にもどる' })).toBeHidden();
});

test('whoever was addressed as お母さん writes a name first', async ({ page }) => {
  await answer(page, { to: 'お母さん', honorific: '', from: 'ゆきこ' });
  await expect(page.getByRole('heading', { name: 'お返しをおくる' })).toBeVisible();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('ゆきこ');
  await expect(page.getByLabel('あなたのお名前')).toHaveValue('');
});

test('back leads from the finished answer to the names, and then to the card it answers', async ({ page }) => {
  await answer(page, CARD);
  await expect(page.getByRole('heading', { name: 'お返しができました' })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('佐藤 美智子');
  await expect(page.getByLabel('あなたのお名前')).toHaveValue('ゆきこ');
  await page.goBack();
  await expect(page).toHaveTitle('年賀状がとどいています');
  await expect(page.locator('#veil')).not.toHaveClass(/shut/);
  await expect(page.locator('main')).not.toHaveAttribute('inert');
});

test('the answer takes about ten seconds', async ({ page }) => {
  await visit(page, linkTo(REPLY, REPLY_PAGE));
  await page.getByRole('button', { name: opener }).click();
  const start = Date.now();
  await page.getByRole('button', { name: 'もう一度見る' }).waitFor(SHOW);
  const seconds = (Date.now() - start) / 1000;
  expect(seconds).toBeGreaterThan(8.5);
  expect(seconds).toBeLessThan(12);
});

test('when everything is written and the music is over, the picture still moves', async ({ page }) => {
  await visit(page, linkTo(REPLY, REPLY_PAGE));
  await page.getByRole('button', { name: opener }).click();
  await page.getByRole('button', { name: 'もう一度見る' }).waitFor(SHOW);
  await page.waitForTimeout(4000);
  const before = await page.locator('canvas').screenshot();
  await page.waitForTimeout(600);
  expect((await page.locator('canvas').screenshot()).equals(before)).toBe(false);
});

test('messengers can tell the answer from the card before it is opened', async ({ request }) => {
  const head = async (file: string): Promise<Record<string, string>> => {
    const html = await (await request.get(`./${file}`)).text();
    expect(html).not.toContain('{{');
    return Object.fromEntries([...html.matchAll(/<meta property="og:(\w+)" content="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
  };
  const [card, reply] = [await head(''), await head(REPLY_PAGE)];
  expect(card.title).toBe('あけましておめでとうございます');
  expect(reply.title).toBe('年賀状のお返しがとどいています');
  expect(card.image).toMatch(/\/ogp\.jpg$/);
  expect(reply.image).toMatch(/\/ogp-reply\.jpg$/);
  const picture = await request.get('./ogp-reply.jpg');
  expect(picture.headers()['content-type']).toContain('image/jpeg');
});

test('without 3D graphics the thanks still arrive', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply: (original, canvas, args: unknown[]) => (String(args[0]).startsWith('webgl') ? null : Reflect.apply(original, canvas, args)),
    });
  });
  await visit(page, linkTo(REPLY, REPLY_PAGE));
  await page.getByRole('button', { name: opener }).click();
  await expect(page.getByRole('heading', { name: /年賀状を\s*ありがとう\s*ございます/ })).toBeVisible();
  await expect(page.locator('#plain-from')).toHaveText('ゆきこ');
  await expect(page.getByRole('button', { name: 'お返しを送る' })).toBeHidden();
});
