import { expect, test } from '@playwright/test';
import { CARD, linkTo, SHOW, visit } from './pages.ts';

const opener = /してひらく$/;

test('one tap opens the card, and the answer starts with both names filled in', async ({ page }) => {
  await visit(page, linkTo(CARD));
  await expect(page).toHaveTitle('年賀状がとどいています');
  await page.getByRole('button', { name: opener }).click();
  await page.getByRole('button', { name: 'お返しを送る' }).waitFor(SHOW);
  await expect(page.locator('#spoken')).toHaveText('ゆきこさんへ。あけましておめでとうございます。本年もどうぞよろしくお願いいたします。佐藤 美智子より');
  await expect(page.getByRole('button', { name: '送る画面にもどる' })).toBeHidden();

  await page.getByRole('button', { name: 'お返しを送る' }).click();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('佐藤 美智子');
  await expect(page.getByLabel('あなたのお名前')).toHaveValue('ゆきこ');
  expect(new URL(page.url()).hash).toBe('');
});

test('the card can be watched again', async ({ page }) => {
  await visit(page, linkTo(CARD));
  await page.locator('#stage').click({ position: { x: 150, y: 200 } });
  await page.getByRole('button', { name: 'もう一度見る' }).click(SHOW);
  await expect(page.locator('body')).toHaveAttribute('data-mode', 'playing');
  await page.getByRole('button', { name: 'もう一度見る' }).waitFor(SHOW);
});

test('names stay on the two phones: nothing but this site is contacted, and never with the names', async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const link = linkTo(CARD);
  await visit(page, link);
  await page.getByRole('button', { name: opener }).click();
  await page.waitForTimeout(1500);
  const web = requests.filter((url) => /^https?:/.test(url));
  expect(web.length).toBeGreaterThan(3);
  for (const url of web) {
    expect(url.startsWith(baseURL!)).toBe(true);
    expect(url.split('#')[0]).not.toContain(link.slice(3));
  }
});

test('a link that was cut off says so and offers a new card', async ({ page }) => {
  await visit(page, linkTo(CARD).slice(0, -6));
  await expect(page.getByRole('status')).toContainText('リンクが途中で切れている');
  await expect(page.getByRole('heading', { name: '年賀状をおくる' })).toBeVisible();
});

test('without 3D graphics the greeting still arrives', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await visit(page, linkTo(CARD));
  await page.getByRole('button', { name: opener }).click();
  await expect(page.getByRole('heading', { name: /あけまして\s*おめでとう\s*ございます/ })).toBeVisible();
  await expect(page.locator('#plain-to')).toHaveText('ゆきこさん');
  await expect(page.locator('#plain-from')).toHaveText('佐藤 美智子');
  await page.getByRole('button', { name: 'お返しを送る' }).click();
  await expect(page.getByRole('heading', { name: '年賀状をおくる' })).toBeVisible();
  await expect(page.locator('#plain')).toBeHidden();
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('the card goes straight to the greeting', async ({ page }) => {
    await visit(page, linkTo(CARD));
    await page.getByRole('button', { name: opener }).click();
    await page.getByRole('button', { name: 'もう一度見る' }).waitFor({ timeout: 9000 });
  });
});
