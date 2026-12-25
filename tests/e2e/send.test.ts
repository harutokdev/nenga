import { expect, test } from '@playwright/test';
import { decodeCard } from '../../src/lib/link.ts';
import { CARD, isPhone, SHOW, visit } from './pages.ts';

const codeIn = (text: string): string => text.trim().split('#').pop()!;

test('writing two names is all it takes to get a link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await visit(page);
  await page.getByLabel('お相手のお名前').fill('ゆきこ');
  await page.getByLabel('あなたのお名前').fill('佐藤 美智子');
  await page.getByLabel('あなたのお名前').blur();
  await page.getByRole('button', { name: '年賀状をつくる' }).click();
  await expect(page.getByRole('heading', { name: '年賀状ができました' })).toBeVisible();
  await expect(page.locator('#done-lead')).toHaveText('ゆきこさんへ佐藤 美智子より');

  await page.getByRole('button', { name: 'リンクをコピー' }).click();
  await expect(page.getByRole('status')).toHaveText('コピーしました');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('佐藤 美智子より');
  expect(decodeCard(codeIn(copied))).toEqual(CARD);

  const line = page.getByRole('link', { name: 'LINEで送る' });
  if (await isPhone(page)) {
    const href = new URL((await line.getAttribute('href'))!);
    expect(href.origin + href.pathname).toBe('https://line.me/R/share');
    expect(decodeCard(codeIn(href.searchParams.get('text')!))).toEqual(CARD);
  } else {
    await expect(line).toBeHidden();
  }
});

test('the sender can look at the card and come back to send it', async ({ page }) => {
  await visit(page);
  await page.getByLabel('あなたのお名前').fill('みちこ');
  await page.getByLabel('あなたのお名前').blur();
  await page.getByRole('button', { name: '年賀状をつくる' }).click();
  await page.getByRole('button', { name: 'ひらいて見る' }).click();
  await page.getByRole('button', { name: '送る画面にもどる' }).click(SHOW);
  await expect(page.getByRole('heading', { name: '年賀状ができました' })).toBeVisible();
});

test('a missing own name is pointed out next to its field', async ({ page }) => {
  await visit(page);
  await page.getByRole('button', { name: '年賀状をつくる' }).click();
  await expect(page.getByRole('alert')).toHaveText('お名前を入れてください');
  await expect(page.getByLabel('あなたのお名前')).toBeFocused();
  await page.getByLabel('あなたのお名前').fill('み');
  await expect(page.getByRole('alert')).toHaveText('');
});

test('the own name is remembered for the next card', async ({ page }) => {
  await visit(page);
  await page.getByLabel('お相手のお名前').fill('ゆきこ');
  await page.getByLabel('あなたのお名前').fill('みちこ');
  await page.getByLabel('あなたのお名前').blur();
  await page.getByRole('button', { name: '年賀状をつくる' }).click();
  await page.getByRole('button', { name: '別の人にもつくる' }).click();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('');
  await expect(page.getByLabel('お相手のお名前')).toBeFocused();
  await visit(page);
  await page.reload();
  await expect(page.getByLabel('あなたのお名前')).toHaveValue('みちこ');
});

test('a finished card is still there when the phone had to load the page again', async ({ page }) => {
  await visit(page);
  await page.getByLabel('お相手のお名前').fill('ゆきこ');
  await page.getByLabel('あなたのお名前').fill('みちこ');
  await page.getByLabel('あなたのお名前').blur();
  await page.getByRole('button', { name: '年賀状をつくる' }).click();
  for (const step of ['done', 'preview']) {
    if (step === 'preview') await page.getByRole('button', { name: 'ひらいて見る' }).click();
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
    await expect(page.getByRole('heading', { name: '年賀状ができました' })).toBeVisible();
    await expect(page.locator('#done-lead')).toHaveText('ゆきこさんへみちこより');
  }
  await page.getByRole('button', { name: 'お名前をなおす' }).click();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('ゆきこ');
});

test("the phone's back button goes back one step instead of leaving the page", async ({ page }) => {
  await visit(page);
  await page.getByLabel('お相手のお名前').fill('ゆきこ');
  await page.getByLabel('あなたのお名前').fill('みちこ');
  await page.getByLabel('あなたのお名前').blur();
  await page.getByRole('button', { name: '年賀状をつくる' }).click();
  await page.getByRole('button', { name: 'ひらいて見る' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-mode', 'playing');
  await page.goBack();
  await expect(page.getByRole('heading', { name: '年賀状ができました' })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('ゆきこ');

  await page.getByRole('button', { name: '年賀状をつくる' }).click();
  await page.getByRole('button', { name: 'お名前をなおす' }).click();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('ゆきこ');
});
