import * as THREE from 'three';
import { bump, smooth, span } from '../lib/math.ts';
import { dawn } from './paper.ts';
import { canvas2d, canvasTexture } from './prints.ts';

function glowTexture(): THREE.CanvasTexture {
  const ctx = canvas2d(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return canvasTexture(ctx, false);
}

/** Thin crossing rays, the "diamond Fuji" sparkle. */
function sparkTexture(): THREE.CanvasTexture {
  const size = 512;
  const ctx = canvas2d(size, size);
  ctx.translate(size / 2, size / 2);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 8; i++) {
    const long = i % 2 === 0;
    const length = (long ? 0.49 : 0.27) * size;
    const width = (long ? 0.016 : 0.01) * size;
    ctx.save();
    ctx.rotate((i / 8) * Math.PI * 2);
    const g = ctx.createLinearGradient(0, 0, length, 0);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.4)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -width / 2);
    ctx.quadraticCurveTo(length * 0.25, -width * 0.12, length, 0);
    ctx.quadraticCurveTo(length * 0.25, width * 0.12, 0, width / 2);
    ctx.fill();
    ctx.restore();
  }
  return canvasTexture(ctx, false);
}

const light = (map: THREE.Texture, color: THREE.ColorRepresentation): THREE.SpriteMaterial =>
  new THREE.SpriteMaterial({
    map,
    color,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // Add light without touching the focus stored in alpha.
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

/** The first light: the sky page begins to glow, then a sparkle as the sun clears the summit. */
export class Daybreak {
  readonly root = new THREE.Group();
  private readonly core: THREE.Sprite;
  private readonly spark: THREE.Sprite;

  constructor() {
    const glow = glowTexture();
    this.core = new THREE.Sprite(light(glow, new THREE.Color('#ffd9a0').multiplyScalar(1.8)));
    this.spark = new THREE.Sprite(light(sparkTexture(), new THREE.Color('#fff1cf').multiplyScalar(3)));
    this.root.add(this.core, this.spark);
  }

  /** `summit` is where the sun first shows. */
  update(t: number, summit: THREE.Vector3, cues: { sunrise: number; flash: number }): void {
    const dusk = smooth(span(t, cues.sunrise - 0.5, cues.flash));
    const flash = t < cues.flash ? smooth(span(t, cues.flash - 0.3, cues.flash)) : (1 - span(t, cues.flash, cues.flash + 1.1)) ** 2;
    dawn.uHalo.value = dusk * (0.8 + flash * 0.65);
    this.core.visible = this.spark.visible = flash > 0.001;
    this.core.position.copy(summit);
    this.core.scale.setScalar(0.5 + flash * 1.5);
    this.core.material.opacity = flash * 0.85;
    this.spark.position.copy(summit);
    this.spark.scale.setScalar(0.4 + flash * 2.5);
    this.spark.material.opacity = flash;
    this.spark.material.rotation = 0.16 + bump(t, cues.flash - 0.3, cues.flash + 1.1) * 0.12;
  }
}
