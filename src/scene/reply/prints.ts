import { TAU } from '../../lib/math.ts';
import { PALETTE } from '../palette.ts';
import { blankPrint, canvasTexture, scatterLeaf, seigaihaTile, type Print } from '../prints.ts';

/** The two sides of the kite: a picture with the names, and the letter. */

const WIDTH = 1024;
const FOIL = 'rgb(0,84,255)';
/** Width of the vermilion border, as a share of the kite's width. */
const BORDER = 0.08;

/** The strip of washi for the names, as shares of the kite's width and height. */
export const STRIP = { x: 0.345, y: 0.13, w: 0.31, h: 0.68 } as const;

type Drawing = [CanvasRenderingContext2D, CanvasRenderingContext2D];

function ground(aspect: number): Drawing {
  const h = Math.round(WIDTH / aspect);
  const [color, surface] = blankPrint(WIDTH, h, '#d8321f');
  color.save();
  color.translate(WIDTH / 2, h / 2);
  color.fillStyle = '#c1230f';
  for (let i = 0; i < 24; i++) {
    color.beginPath();
    color.moveTo(0, 0);
    color.arc(0, 0, h, (i / 24) * TAU, ((i + 0.5) / 24) * TAU);
    color.fill();
  }
  color.restore();
  const m = WIDTH * BORDER;
  const wash = color.createLinearGradient(0, m, 0, h - m);
  wash.addColorStop(0, '#fffdf6');
  wash.addColorStop(0.72, '#fffaf0');
  wash.addColorStop(1, '#ffe3d2');
  color.fillStyle = wash;
  color.fillRect(m, m, WIDTH - m * 2, h - m * 2);
  return [color, surface];
}

function finished([color, surface]: Drawing): Print {
  const { width: w, height: h } = color.canvas;
  const rim = (x: number, y: number): number => Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) * 2;
  scatterLeaf(color, surface, 260, (x, y) => (rim(x, y) > 0.72 && rim(x, y) < 0.84 ? 0.5 : 0.01), [1.5, 7], 5);
  const m = w * BORDER;
  for (const [ctx, line] of [[color, PALETTE.kin], [surface, FOIL]] as const) {
    ctx.strokeStyle = line;
    ctx.lineWidth = 9;
    ctx.strokeRect(m, m, w - m * 2, h - m * 2);
  }
  return { color: canvasTexture(color), surface: canvasTexture(surface, false) };
}

/** Washi in a vermilion frame, left free for the writing. */
export const letterPrint = (aspect: number): Print => finished(ground(aspect));

/** The first sun of the year above the sea, as on the kites of old Edo. */
export function picturePrint(aspect: number): Print {
  const drawing = ground(aspect);
  const [color, surface] = drawing;
  const { width: w, height: h } = color.canvas;
  const m = w * BORDER;
  color.save();
  color.beginPath();
  color.rect(m, m, w - m * 2, h - m * 2);
  color.clip();
  const glow = color.createLinearGradient(0, h * 0.1, 0, h * 0.62);
  glow.addColorStop(0, '#e2402a');
  glow.addColorStop(1, '#f59a7c');
  color.fillStyle = glow;
  color.beginPath();
  color.arc(w * 0.5, h * 0.4, w * 0.335, 0, TAU);
  color.fill();

  color.beginPath();
  color.moveTo(0, h * 0.8);
  color.bezierCurveTo(w * 0.3, h * 0.72, w * 0.5, h * 0.86, w, h * 0.76);
  color.lineTo(w, h);
  color.lineTo(0, h);
  color.closePath();
  color.clip();
  const scales = seigaihaTile('#2b5fae', '#eef5fc', 4, 0.07);
  const [tw, th] = [158, 79];
  for (let y = h * 0.7; y < h; y += th) for (let x = 0; x < w; x += tw) color.drawImage(scales.image as HTMLCanvasElement, x, y, tw, th);
  scales.dispose();
  color.restore();

  const strip = [w * STRIP.x, h * STRIP.y, w * STRIP.w, h * STRIP.h] as const;
  color.save();
  color.shadowColor = 'rgba(90,30,10,0.35)';
  color.shadowBlur = 26;
  color.shadowOffsetY = 8;
  color.fillStyle = '#fffdf6';
  color.fillRect(...strip);
  color.restore();
  for (const [ctx, line] of [[color, PALETTE.kin], [surface, FOIL]] as const) {
    ctx.strokeStyle = line;
    ctx.lineWidth = 6;
    ctx.strokeRect(...strip);
  }
  return finished(drawing);
}
