import * as THREE from 'three';
import { seeded, TAU } from '../lib/math.ts';
import { PALETTE } from './palette.ts';

/** Everything that is printed or foil-stamped on flat paper, drawn once at start-up. */

export interface Print {
  color: THREE.CanvasTexture;
  /** Green = roughness, blue = metalness, as MeshStandardMaterial expects. */
  surface: THREE.CanvasTexture;
}

export function canvas2d(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  return ctx;
}

export function canvasTexture(ctx: CanvasRenderingContext2D, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(ctx.canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const SURFACE_PAPER = 'rgb(0,238,0)';
const SURFACE_FOIL = 'rgb(0,84,255)';

/** Torn scraps of gold leaf (砂子). Before dawn the same scraps are the stars. */
export function scatterLeaf(
  color: CanvasRenderingContext2D,
  surface: CanvasRenderingContext2D,
  count: number,
  density: (x: number, y: number) => number,
  size: [number, number],
  seed: number,
): void {
  const { width, height } = color.canvas;
  const rand = seeded(seed);
  let placed = 0;
  for (let tries = 0; tries < count * 14 && placed < count; tries++) {
    const x = rand();
    const y = rand();
    if (rand() > density(x, y)) continue;
    placed++;
    const r = size[0] + (size[1] - size[0]) * rand() ** 3;
    const corners = 4 + Math.floor(rand() * 2);
    const turn = rand() * TAU;
    const points = Array.from({ length: corners }, (_, i) => {
      const a = turn + (i / corners) * TAU + (rand() - 0.5) * 0.7;
      const d = r * (0.62 + rand() * 0.6);
      return [x * width + Math.cos(a) * d, y * height + Math.sin(a) * d] as const;
    });
    for (const [ctx, fill] of [[color, PALETTE.kin], [surface, SURFACE_FOIL]] as const) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.fill();
    }
  }
}

export function blankPrint(width: number, height: number, fill: string): [CanvasRenderingContext2D, CanvasRenderingContext2D] {
  const color = canvas2d(width, height);
  const surface = canvas2d(width, height);
  color.fillStyle = fill;
  color.fillRect(0, 0, width, height);
  surface.fillStyle = SURFACE_PAPER;
  surface.fillRect(0, 0, width, height);
  return [color, surface];
}

/** The inside page: white washi, a vermilion horizon and a thin blue band at the very top. */
export function skyPrint(aspect: number): Print {
  const h = 1792;
  const w = Math.round(h * aspect);
  const [color, surface] = blankPrint(w, h, PALETTE.washi);

  const top = color.createLinearGradient(0, 0, 0, h * 0.16);
  top.addColorStop(0, 'rgba(70,112,176,0.72)');
  top.addColorStop(0.35, 'rgba(96,140,196,0.36)');
  top.addColorStop(1, 'rgba(150,180,215,0)');
  color.fillStyle = top;
  color.fillRect(0, 0, w, h);

  const horizon = color.createLinearGradient(0, h * 0.5, 0, h * 0.84);
  horizon.addColorStop(0, 'rgba(244,150,110,0)');
  horizon.addColorStop(0.42, 'rgba(240,128,84,0.36)');
  horizon.addColorStop(1, 'rgba(222,72,36,0.92)');
  color.fillStyle = horizon;
  color.fillRect(0, h * 0.5, w, h * 0.5);

  const edge = (x: number): number => Math.abs(x - 0.5) * 2;
  scatterLeaf(color, surface, 620, (x, y) => (y < 0.62 ? 0.05 + edge(x) ** 3 * 0.75 + (y < 0.07 ? 0.5 : 0) : 0.05), [1.2, 7.5], 11);
  scatterLeaf(color, surface, 38, (x, y) => (y < 0.6 ? edge(x) ** 2 * 0.7 : 0), [7, 15], 23);
  return { color: canvasTexture(color), surface: canvasTexture(surface, false) };
}

/** Concentric scale of the seigaiha pattern, the wish for calm seas. */
function scale(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, line: string, width: number, rings: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = line;
  ctx.lineWidth = width;
  for (let i = 0; i < rings; i++) {
    ctx.beginPath();
    ctx.arc(x, y, r * (1 - i / rings) - width / 2, 0, TAU);
    ctx.stroke();
  }
}

/** One repeat of seigaiha: two scales wide, two rows high. */
export function seigaihaTile(fill: string, line: string, rings = 4, lineWidth = 0.075): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const r = w / 2;
  const ctx = canvas2d(w, h);
  for (let row = -2; row <= 5; row++) {
    const y = row * (h / 2) + r;
    const shift = row % 2 === 0 ? 0 : r;
    for (let col = -1; col <= 2; col++) scale(ctx, col * w + shift, y, r, fill, line, r * lineWidth, rings);
  }
  const tex = canvasTexture(ctx);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** The cover: vermilion washi with a foil hem that dissolves upwards, and a fine foil frame. */
export function coverPrint(aspect: number): Print {
  const h = 1792;
  const w = Math.round(h * aspect);
  const [color, surface] = blankPrint(w, h, PALETTE.shu);
  const shade = color.createLinearGradient(0, 0, w * 0.3, h);
  shade.addColorStop(0, 'rgba(255,120,70,0.16)');
  shade.addColorStop(1, 'rgba(110,10,10,0.26)');
  color.fillStyle = shade;
  color.fillRect(0, 0, w, h);

  const rand = seeded(5);
  const r = 64;
  for (let row = 0; row < 26; row++) {
    const y = h * 0.6 + row * (r / 2);
    const progress = (y - h * 0.6) / (h * 0.4);
    for (let col = -1; col <= w / (r * 2) + 1; col++) {
      const x = col * r * 2 + (row % 2 === 0 ? 0 : r);
      // The scales part in the middle, where the sender's name is written.
      const aisle = Math.exp(-(((x / w - 0.5) / 0.155) ** 4));
      const keep = progress * 1.5 - 0.05 - aisle * 2 + (rand() - 0.5) * 0.35 > 0.28;
      for (const [ctx, fill, line] of [
        [color, '#c42c15', PALETTE.kin],
        [surface, SURFACE_PAPER, SURFACE_FOIL],
      ] as const) {
        if (keep) scale(ctx, x, y + r, r, fill, line, 3.6, 4);
      }
    }
  }
  scatterLeaf(color, surface, 170, (x, y) => (y > 0.4 && y < 0.8 ? 0.25 + Math.abs(x - 0.5) * 1.2 : 0.06), [1.5, 7], 41);

  for (const [ctx, line] of [[color, PALETTE.kin], [surface, SURFACE_FOIL]] as const) {
    ctx.strokeStyle = line;
    ctx.lineWidth = 7;
    ctx.strokeRect(38, 38, w - 76, h - 76);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(52, 52, w - 104, h - 104);
  }
  return { color: canvasTexture(color), surface: canvasTexture(surface, false) };
}

/** The base page: a calm sea in indigo, framed in foil like the cover. */
export function seaPrint(aspect: number): Print {
  const h = 1280;
  const w = Math.round(h * aspect);
  const [color, surface] = blankPrint(w, h, '#1f449a');
  const r = 46;
  for (let row = 0; row * (r / 2) < h + r; row++) {
    for (let col = -1; col <= w / (r * 2) + 1; col++) {
      scale(color, col * r * 2 + (row % 2 === 0 ? 0 : r), row * (r / 2) + r / 2, r, '#1f449a', '#2f58b4', 2.4, 4);
    }
  }
  const depth = color.createLinearGradient(0, 0, 0, h);
  depth.addColorStop(0, 'rgba(120,170,225,0.35)');
  depth.addColorStop(0.6, 'rgba(20,45,110,0)');
  depth.addColorStop(1, 'rgba(12,28,80,0.4)');
  color.fillStyle = depth;
  color.fillRect(0, 0, w, h);
  scatterLeaf(color, surface, 130, (x, y) => (y > 0.55 ? Math.abs(x - 0.5) ** 2 * 3 : 0), [1.5, 7], 61);
  for (const [ctx, line] of [[color, PALETTE.kin], [surface, SURFACE_FOIL]] as const) {
    ctx.strokeStyle = line;
    ctx.lineWidth = 6;
    ctx.strokeRect(26, 26, w - 52, h - 52);
    ctx.lineWidth = 2;
    ctx.strokeRect(37, 37, w - 74, h - 74);
  }
  return { color: canvasTexture(color), surface: canvasTexture(surface, false) };
}

/** A pine crown: needles as fine strokes fanning out from the foot of the mound. */
export function pinePrint(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const ctx = canvas2d(w, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(208,228,150,0.95)';
  ctx.lineCap = 'round';
  for (const cx of [0.17, 0.39, 0.61, 0.83]) {
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI * (i / 14);
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(cx * w + Math.cos(a) * 14, h * 0.86 - Math.sin(a) * 14);
      ctx.lineTo(cx * w + Math.cos(a) * 74, h * 0.86 - Math.sin(a) * 150);
      ctx.stroke();
    }
  }
  return canvasTexture(ctx);
}

/** Tone-on-tone seigaiha for the backdrop, like the ground pattern of a silk wrapping cloth. */
export function groundPattern(): THREE.CanvasTexture {
  const tex = seigaihaTile('#ffffff', '#ececec', 5, 0.045);
  tex.anisotropy = 16;
  return tex;
}
