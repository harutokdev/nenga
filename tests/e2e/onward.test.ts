import { expect, test, type Page } from '@playwright/test';
import { CARD, linkTo, ready, REPLY, REPLY_PAGE, SHOW, visit } from './pages.ts';

/** From one card to the next: whoever has seen one can send one, and "back" leads to the last choice. */

const opener = /してひらく$/;
const ONWARD = 'ほかの人に年賀状を送る';

const heading = (page: Page, name: string): ReturnType<Page['getByRole']> => page.getByRole('heading', { name });

async function watch(page: Page, link: string): Promise<void> {
  await visit(page, link);
  await page.getByRole('button', { name: opener }).click();
  await page.getByRole('button', { name: ONWARD }).waitFor(SHOW);
}

async function make(page: Page, to: string, from: string): Promise<void> {
  await page.getByLabel('お相手のお名前').fill(to);
  await page.getByLabel('あなたのお名前').fill(from);
  await page.getByLabel('あなたのお名前').blur();
  await page.getByRole('button', { name: '年賀状をつくる' }).click();
  await expect(heading(page, '年賀状ができました')).toBeVisible();
}

/** The choices at the end of a card, at once and without the show. */
async function expectChoices(page: Page): Promise<void> {
  await expect(page.locator('body')).toHaveAttribute('data-mode', 'after', { timeout: 6000 });
  await expect(page.locator('#veil')).not.toHaveClass(/shut/);
  await expect(page.getByRole('button', { name: 'もう一度見る' })).toBeVisible();
  await expect(page.getByRole('button', { name: ONWARD })).toBeVisible();
}

test('whoever received a card can send one to somebody else, and back leads to the choices', async ({ page }) => {
  await watch(page, linkTo(CARD));
  await page.getByRole('button', { name: ONWARD }).click();
  await expect(page).toHaveTitle('年賀状をおくる');
  await ready(page);
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('');
  await expect(page.getByLabel('あなたのお名前')).toHaveValue('ゆきこ');
  expect(new URL(page.url()).search + new URL(page.url()).hash).toBe('');
  await page.goBack();
  await expectChoices(page);
  await expect(page.getByRole('button', { name: 'お返しを送る' })).toBeVisible();
});

test('nobody is called お母さん on a card of their own, and no link is reported as broken', async ({ page }) => {
  await watch(page, linkTo({ to: 'お母さん', honorific: '', from: 'ゆきこ' }));
  await page.getByRole('button', { name: ONWARD }).click();
  await expect(page).toHaveTitle('年賀状をおくる');
  await ready(page);
  await expect(page.getByLabel('あなたのお名前')).toHaveValue('');
  await expect(page.locator('#toast')).not.toHaveClass(/shown/);
});

test('whoever received an answer can send a card to somebody else', async ({ page }) => {
  await watch(page, linkTo(REPLY, REPLY_PAGE));
  await page.getByRole('button', { name: ONWARD }).click();
  await page.waitForURL(/localhost:\d+\/$/);
  await ready(page);
  await expect(heading(page, '年賀状をおくる')).toBeVisible();
  await expect(page.getByLabel('あなたのお名前')).toHaveValue('佐藤 美智子');
});

test('a card that was watched does not start again when its page is loaded again on the way back', async ({ page }) => {
  await watch(page, linkTo(CARD));
  await page.reload();
  await ready(page);
  await expectChoices(page);
  await page.getByRole('button', { name: 'もう一度見る' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-mode', 'playing');
});

test('on the finished answer the two links lead to different places', async ({ page }) => {
  await watch(page, linkTo(CARD));
  await page.getByRole('button', { name: 'お返しを送る' }).click();
  await page.waitForURL(/reply\.html$/);
  await ready(page);

  await page.getByRole('button', { name: 'お名前をなおす' }).click();
  await expect(heading(page, 'おなまえをなおす')).toBeVisible();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('佐藤 美智子');
  await page.goBack();
  await expect(heading(page, 'お返しができました')).toBeVisible();

  await page.getByRole('button', { name: ONWARD }).click();
  await page.waitForURL(/localhost:\d+\/$/);
  await ready(page);
  await expect(heading(page, '年賀状をおくる')).toBeVisible();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('');
  await expect(page.getByLabel('あなたのお名前')).toHaveValue('ゆきこ');

  await page.goBack();
  await expect(heading(page, 'お返しができました')).toBeVisible();
  await page.goBack();
  await expectChoices(page);
});

test('correcting a name: back keeps the card as it was, finishing replaces it', async ({ page }) => {
  await visit(page);
  await make(page, 'ゆきこ', 'みちこ');
  const edit = page.getByRole('button', { name: 'お名前をなおす' });

  for (const back of ['phone', 'button']) {
    await edit.click();
    await expect(heading(page, 'おなまえをなおす')).toBeVisible();
    await page.getByLabel('お相手のお名前').fill('まちがい');
    await page.getByLabel('お相手のお名前').blur();
    if (back === 'phone') await page.goBack();
    else await page.getByRole('button', { name: 'もどる', exact: true }).click();
    await expect(page.locator('#done-lead')).toHaveText('ゆきこさんへみちこより');
  }

  await edit.click();
  await page.getByLabel('お相手のお名前').fill('ゆきえ');
  await page.getByLabel('お相手のお名前').blur();
  await page.getByRole('button', { name: 'このお名前にする' }).click();
  await expect(page.locator('#done-lead')).toHaveText('ゆきえさんへみちこより');
  await page.reload();
  await ready(page);
  await expect(page.locator('#done-lead')).toHaveText('ゆきえさんへみちこより');
  await page.goBack();
  await expect(heading(page, '年賀状をおくる')).toBeVisible();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('ゆきえ');
});

test('the next card: an empty addressee under a title of its own, and back to the finished one', async ({ page }) => {
  await visit(page);
  await make(page, 'ゆきこ', 'みちこ');
  const another = page.getByRole('button', { name: 'ほかの人にも送る' });
  await another.click();
  await expect(page.getByLabel('お相手のお名前')).toHaveValue('');
  await expect(page.getByLabel('あなたのお名前')).toHaveValue('みちこ');
  await page.getByLabel('お相手のお名前').blur();
  await expect(heading(page, 'つぎの年賀状をおくる')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#done-lead')).toHaveText('ゆきこさんへみちこより');

  await another.click();
  // The phone may have to load the page again while the names are being written.
  await page.reload();
  await ready(page);
  await expect(heading(page, 'つぎの年賀状をおくる')).toBeVisible();
  await make(page, 'はなこ', 'みちこ');
  await expect(page.locator('#done-lead')).toHaveText('はなこさんへみちこより');
  await page.reload();
  await ready(page);
  await expect(page.locator('#done-lead')).toHaveText('はなこさんへみちこより');
});
