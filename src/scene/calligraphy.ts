import * as THREE from 'three';
import { BRUSH_FAMILY } from '../lib/fonts.ts';
import { seeded } from '../lib/math.ts';
import { graphemes, lineLength, splitName } from '../lib/names.ts';
import { canvas2d, canvasTexture } from './prints.ts';
import { DAWN_DECLARATIONS, dawn } from './paper.ts';

/** The brush font covers almost every name; rarer characters fall back to the phone's own Mincho. */
const BRUSH_STACK = `"${BRUSH_FAMILY}", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Noto Serif CJK JP", serif`;

export interface Column {
  text: string;
  /** Character size in pixels. */
  size: number;
  /** Centre line of the column. */
  x: number;
  /** Top of the column, or its bottom when `align` is 'bottom'. */
  y: number;
  align?: 'top' | 'bottom' | 'center';
  /** Longest height allowed; longer text is set smaller. */
  max?: number;
  tracking?: number;
  /** When this column is written, in 0..1 of the whole reveal. */
  from?: number;
  to?: number;
}

const TURNED = new Set(Array.from('ーｰ〜～―—–-‐=＝…‥（）()［］[]「」『』【】〈〉《》｛｝{}：；:;｜|'));
const SMALL_KANA = new Set(Array.from('ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ'));
const CORNER = new Set(Array.from('、。，．'));
const LATIN = /^[\u0021-\u007e\u00a1-\u024f]+$/;

interface Cell {
  text: string;
  advance: number;
  kind: 'upright' | 'turned' | 'latin' | 'small' | 'corner' | 'space';
}

function cells(ctx: CanvasRenderingContext2D, text: string, size: number): Cell[] {
  const out: Cell[] = [];
  for (const g of graphemes(text)) {
    const previous = out[out.length - 1];
    if (/^\s+$/.test(g)) out.push({ text: '', advance: size * 0.42, kind: 'space' });
    else if (LATIN.test(g) && !TURNED.has(g)) {
      if (previous?.kind === 'latin') previous.text += g;
      else out.push({ text: g, advance: 0, kind: 'latin' });
    } else if (TURNED.has(g)) out.push({ text: g, advance: size, kind: 'turned' });
    else if (SMALL_KANA.has(g)) out.push({ text: g, advance: size * 0.86, kind: 'small' });
    else if (CORNER.has(g)) out.push({ text: g, advance: size * 0.6, kind: 'corner' });
    else out.push({ text: g, advance: size, kind: 'upright' });
  }
  for (const c of out) if (c.kind === 'latin') c.advance = ctx.measureText(c.text).width + size * 0.12;
  return out;
}

const fontOf = (size: number): string => `400 ${size}px ${BRUSH_STACK}`;

/** Vertical Japanese setting, drawn character by character. */
function drawColumn(ctx: CanvasRenderingContext2D, column: Column, onCell?: (y0: number, y1: number, index: number, total: number) => void): void {
  const tracking = column.tracking ?? 1.04;
  let size = column.size;
  ctx.font = fontOf(size);
  let list = cells(ctx, column.text, size);
  const lengthOf = (items: Cell[]): number => items.reduce((sum, c) => sum + c.advance * tracking, 0);
  let length = lengthOf(list);
  if (column.max && length > column.max) {
    size *= column.max / length;
    ctx.font = fontOf(size);
    list = cells(ctx, column.text, size);
    length = lengthOf(list);
  }
  const align = column.align ?? 'top';
  let y = column.y - (align === 'bottom' ? length : align === 'center' ? length / 2 : 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const baseline = 0.86;
  list.forEach((cell, i) => {
    const step = cell.advance * tracking;
    const middle = y + step / 2;
    ctx.save();
    if (cell.kind === 'upright') ctx.fillText(cell.text, column.x, middle + size * (baseline - 0.5));
    else if (cell.kind === 'small') ctx.fillText(cell.text, column.x + size * 0.1, middle + size * (baseline - 0.58));
    else if (cell.kind === 'corner') ctx.fillText(cell.text, column.x + size * 0.58, middle + size * (baseline - 1.02));
    else if (cell.kind === 'turned') {
      ctx.translate(column.x, middle);
      // A brushed long-vowel mark turned on its side leans the wrong way unless it is mirrored too.
      const bar = 'ーｰ〜～'.includes(cell.text);
      ctx.rotate(Math.PI / 2);
      if (bar) ctx.scale(1, -1);
      ctx.fillText(cell.text, 0, size * (baseline - 0.5));
    } else if (cell.kind === 'latin') {
      ctx.translate(column.x, middle);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(cell.text, 0, size * 0.34);
    }
    ctx.restore();
    onCell?.(y, y + step, i, list.length);
    y += step;
  });
}

/** The columns for a name: one, or two standing side by side within `spread` when it is long. */
export function nameColumns(name: Column, spread: number): Column[] {
  const lines = splitName(name.text);
  if (lines.length === 1) return [name];
  const longest = Math.max(...lines.map(lineLength));
  const size = Math.min(spread * 0.48, (name.max ?? Infinity) / (longest * (name.tracking ?? 1.04)));
  // Vertical lines are read from right to left.
  return lines.map((text, i) => ({ ...name, text, size, x: name.x + (i === 0 ? 1 : -1) * size * 0.56 }));
}

/** `ctx.roundRect` would do, but iPhones before iOS 16 do not have it. */
function roundedSquare(ctx: CanvasRenderingContext2D, from: number, to: number, radius: number): void {
  ctx.beginPath();
  ctx.moveTo(from + radius, from);
  ctx.arcTo(to, from, to, to, radius);
  ctx.arcTo(to, to, from, to, radius);
  ctx.arcTo(from, to, from, from, radius);
  ctx.arcTo(from, from, to, from, radius);
  ctx.closePath();
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4( position, 1.0 );
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uText;
uniform vec3 uInk;
uniform float uReveal;
uniform float uOpacity;
uniform float uLit;
varying vec2 vUv;
varying vec3 vWorld;
${DAWN_DECLARATIONS}
void main() {
  vec3 t = texture2D( uText, vUv ).rgb;
  // Red holds the letters, green the moment the brush reaches each point.
  float written = smoothstep( t.g - 0.012, t.g + 0.012, uReveal * 1.03 );
  float a = t.r * written * uOpacity;
  if ( a < 0.004 ) discard;
  float day = max( daylight( distance( vWorld, uWaveOrigin ) ), uLit );
  gl_FragColor = vec4( mix( moonlit( uInk ), uInk, day ), a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Brush writing on a transparent plane that can be written stroke by stroke. */
export class Writing {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;

  constructor(width: number, height: number, pixelsPerUnit: number, ink: THREE.ColorRepresentation, lit = 0) {
    this.ctx = canvas2d(Math.round(width * pixelsPerUnit), Math.round(height * pixelsPerUnit));
    this.texture = canvasTexture(this.ctx, false);
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          ...dawn,
          uText: { value: this.texture },
          uInk: { value: new THREE.Color(ink) },
          uReveal: { value: 1 },
          uOpacity: { value: 1 },
          uLit: { value: lit },
        },
        transparent: true,
        depthWrite: false,
        // Mix the ink, but leave the focus stored in alpha alone.
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    );
    this.mesh.renderOrder = 2;
  }

  get width(): number {
    return this.ctx.canvas.width;
  }

  get height(): number {
    return this.ctx.canvas.height;
  }

  write(columns: Column[]): void {
    const { ctx } = this;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.globalCompositeOperation = 'lighter';
    for (const column of columns) {
      const from = column.from ?? 0;
      const to = column.to ?? 0;
      ctx.fillStyle = '#f00';
      drawColumn(ctx, column, (y0, y1, i, total) => {
        const g0 = from + (to - from) * (i / total);
        const g1 = from + (to - from) * ((i + 1) / total);
        const green = (g: number): string => `rgb(0,${Math.round(g * 255)},0)`;
        const fade = ctx.createLinearGradient(0, y0, 0, y1);
        fade.addColorStop(0, green(g0));
        fade.addColorStop(1, green(g1));
        ctx.fillStyle = fade;
        const half = column.size * 0.66;
        ctx.fillRect(column.x - half, Math.floor(y0), half * 2, Math.ceil(y1) - Math.floor(y0));
        ctx.fillStyle = '#f00';
      });
    }
    ctx.globalCompositeOperation = 'source-over';
    this.texture.needsUpdate = true;
  }

  /** A seal: one character left white in a square of vermilion paste. */
  stamp(character: string): void {
    const { ctx, width: w } = this;
    const inset = w * 0.06;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, w);
    ctx.fillStyle = '#f00';
    roundedSquare(ctx, inset, w - inset, w * 0.11);
    ctx.fill();
    ctx.fillStyle = '#000';
    drawColumn(ctx, { text: character, size: w * 0.74, x: w / 2, y: w / 2, align: 'center', tracking: 1 });
    // Paste never covers the paper completely.
    const rand = seeded(27);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.25 + rand() * 0.5})`;
      ctx.beginPath();
      ctx.arc(rand() * w, rand() * w, 0.4 + rand() * w * 0.011, 0, Math.PI * 2);
      ctx.fill();
    }
    this.texture.needsUpdate = true;
  }

  set reveal(k: number) {
    this.mesh.material.uniforms.uReveal!.value = k;
    this.mesh.visible = k > 0;
  }

  set opacity(k: number) {
    this.mesh.material.uniforms.uOpacity!.value = k;
  }
}
