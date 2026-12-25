import type { Page } from '@playwright/test';
import { encodeCard } from '../../src/lib/link.ts';
import type { CardNames } from '../../src/lib/names.ts';

export const CARD: CardNames = { to: 'ゆきこ', honorific: 'さん', from: '佐藤 美智子' };

/** The whole show takes a little over fifteen seconds. */
export const SHOW = { timeout: 30_000 };

export const linkTo = (card: CardNames): string => `./#${encodeCard(card)}`;

export async function visit(page: Page, url = './'): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
}

export const isPhone = (page: Page): Promise<boolean> => page.evaluate(() => matchMedia('(pointer: coarse)').matches);
