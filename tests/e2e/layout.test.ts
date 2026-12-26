import { expect, test, type Page } from '@playwright/test';
import { linkTo, REPLY_PAGE, SHOW, visit } from './pages.ts';

const LONG = 'コーネリアス・スミス・ジョーンズ';

/** Every visible control lies inside the screen, is large enough to tap and covers no other control. */
async function expectTidy(page: Page): Promise<void> {
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    const controls = [...document.querySelectorAll<HTMLElement>('button, a, input, select')].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
    const boxes = controls.map((e) => ({ name: e.id || e.textContent!.trim(), box: e.getBoundingClientRect() }));
    for (const { name, box } of boxes) {
      if (box.left < -0.5 || box.top < -0.5 || box.right > innerWidth + 0.5 || box.bottom > innerHeight + 0.5) found.push(`${name} leaves the screen`);
      if (box.height < 44) found.push(`${name} is only ${box.height}px high`);
    }
    boxes.forEach((a, i) =>
      boxes.slice(i + 1).forEach((b) => {
        const w = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const h = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (w > 1 && h > 1) found.push(`${a.name} covers ${b.name}`);
      }),
    );
    if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways');
    return found;
  });
  expect(problems).toEqual([]);
}

const PAGES = [
  { what: 'card', file: '', make: '年賀状をつくる' },
  { what: 'reply', file: REPLY_PAGE, make: 'お返しをつくる' },
];

for (const { what, file, make } of PAGES) test(`every screen of the ${what} fits, even with the longest names`, async ({ page }, info) => {
  const shot = (name: string): Promise<unknown> => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await visit(page, `./${file}`);
  await page.waitForTimeout(700);
  await expectTidy(page);
  await shot('compose');
  await page.getByLabel('お相手のお名前').fill(LONG);
  await page.getByLabel('あなたのお名前').fill(LONG);
  await expectTidy(page);
  await page.getByLabel('あなたのお名前').blur();
  await page.getByRole('button', { name: make }).click();
  await page.waitForTimeout(700);
  await expectTidy(page);
  await shot('done');
  await page.locator('#edit').click();
  await page.waitForTimeout(700);
  await expectTidy(page);
  await shot('edit');

  // Another part after the # alone would not load the page again.
  await page.goto('about:blank');
  await visit(page, linkTo({ to: LONG, honorific: '様', from: LONG }, file));
  await page.waitForTimeout(900);
  await expectTidy(page);
  await shot('received');
  await page.locator('#open').click();
  await page.locator('#replay').waitFor(SHOW);
  await page.waitForTimeout(800);
  await expectTidy(page);
  await shot('after');
});
