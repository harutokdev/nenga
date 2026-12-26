/**
 * Renders the pictures shown under the links in messengers and the home-screen icons from the
 * real 3D cards. Start the development server first, then run:
 *
 *   npm run pictures
 */
import { writeFile } from 'node:fs/promises';
import { chromium, type Page } from '@playwright/test';

const SERVER = process.env.NENGA_URL ?? 'http://localhost:5178/';
const OUT = new URL('../public/', import.meta.url);
const GPU = ['--use-angle=default', '--enable-gpu', '--ignore-gpu-blocklist'];

interface Shot {
  /** Point in the scene that ends up in the middle of the picture. */
  at: [number, number, number];
  /** Half of the visible height. */
  halfHeight: number;
  /** Second at which wings, eyes and strip are caught. */
  clock?: number;
  /** The card's icon goes without the paper strip with 謹賀新年. */
  withoutStrip?: boolean;
}

const LINK_PICTURE: Shot = { at: [0, 2.21, 1.33], halfHeight: 1.3 };
const REPLY_PICTURE: Shot = { at: [0.02, 1.62, 1.6], halfHeight: 1.72, clock: 1.6 };
const ICON: Shot = { at: [0, 1.61, 1.33], halfHeight: 0.66, withoutStrip: true };

async function pose(page: Page, shot: Shot): Promise<void> {
  await page.evaluate(({ at, halfHeight, clock = 0, withoutStrip }) => {
    // The debugging handle exists on the development server only; see src/app.ts.
    const { nenga } = window as any;
    nenga.freeze(-1, clock);
    const world = nenga.world();
    if (withoutStrip) world.label.mesh.parent.visible = false;
    const { camera } = world.stage;
    const distance = halfHeight / Math.tan((15 * Math.PI) / 180);
    camera.clearViewOffset();
    camera.position.set(at[0], at[1] + distance * 0.05, at[2] + distance);
    camera.lookAt(...at);
    camera.near = Math.max(0.15, distance - 7);
    camera.far = distance + 30;
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    world.render();
  }, shot);
}

/** Gold leaf sprinkled over the empty sides of the link picture, thicker towards the corners. */
async function sprinkle(page: Page): Promise<void> {
  await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.id = 'leaf';
    canvas.width = innerWidth * devicePixelRatio;
    canvas.height = innerHeight * devicePixelRatio;
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9';
    document.body.append(canvas);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    let seed = 20270101;
    const random = (): number => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    const golds = ['#f6d98d', '#e2b04a', '#c98f2e', '#f0c566'];
    for (let i = 0; i < 620; i++) {
      const side = random() < 0.5 ? 0 : 1;
      const reach = random() ** 1.5 * 300;
      const x = side ? innerWidth - reach : reach;
      const edge = random() ** 1.6 * 0.5;
      const y = (side === (random() < 0.8 ? 1 : 0) ? edge : 1 - edge) * innerHeight;
      const size = 1 + random() ** 5 * 17;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(random() * Math.PI);
      ctx.fillStyle = golds[Math.floor(random() * golds.length)]!;
      ctx.globalAlpha = 0.55 + random() * 0.45;
      ctx.beginPath();
      for (let corner = 0; corner < 5; corner++) {
        const angle = (corner / 5) * Math.PI * 2 + random() * 0.7;
        const radius = size * (0.55 + random() * 0.45);
        ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.8);
      }
      ctx.fill();
      ctx.restore();
    }
  });
}

/** Screenshot at double size, scaled down to `width` × `height` in the browser. */
async function capture(page: Page, width: number, height: number, type: 'image/jpeg' | 'image/png', quality = 0.9): Promise<Buffer> {
  const large = (await page.screenshot()).toString('base64');
  const url = await page.evaluate(
    async ([source, w, h, mime, q]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, w, h);
      return canvas.toDataURL(mime, q);
    },
    [large, width, height, type, quality] as const,
  );
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}

async function open(page: Page, file = ''): Promise<void> {
  await page.goto(SERVER + file);
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await page.addStyleTag({ content: 'main, #veil { display: none }' });
  await page.evaluate(() => (window as any).nenga.sharp());
}

const browser = await chromium.launch({ channel: 'chrome', args: GPU });
try {
  const wide = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, locale: 'ja-JP' });
  await open(wide);
  await pose(wide, LINK_PICTURE);
  await sprinkle(wide);
  await writeFile(new URL('ogp.jpg', OUT), await capture(wide, 1200, 630, 'image/jpeg'));

  await open(wide, 'reply.html');
  await pose(wide, REPLY_PICTURE);
  await writeFile(new URL('ogp-reply.jpg', OUT), await capture(wide, 1200, 630, 'image/jpeg'));

  const square = await browser.newPage({ viewport: { width: 384, height: 384 }, deviceScaleFactor: 2, locale: 'ja-JP' });
  await open(square);
  await pose(square, ICON);
  for (const size of [180, 192]) await writeFile(new URL(`icon-${size}.png`, OUT), await capture(square, size, size, 'image/png'));
} finally {
  await browser.close();
}
