import * as THREE from 'three';
import { TAU } from '../lib/math.ts';
import { tissue, type PaperMaterial } from './paper.ts';

export interface HoneycombOptions {
  radius: [number, number, number];
  color: THREE.ColorRepresentation;
  /** Colour deep inside the cells. */
  deep: THREE.ColorRepresentation;
  sheets?: number;
  rows?: number;
  nightLift?: number;
  glowShare?: number;
  emissive?: THREE.ColorRepresentation;
}

/** Points along one sheet, from the spine to the rim. */
const RADIAL = [0.02, 0.6, 0.86, 1];

/**
 * A honeycomb paper ball: flat half-discs of tissue glued to their neighbours on
 * alternating lines. Folded they are one flat sheet; opened they fan into a ball
 * and the glue lines pull every gap into a diamond cell.
 */
export class Honeycomb {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, PaperMaterial>;
  private readonly sheets: number;
  private readonly rows: number;
  private readonly radius: [number, number, number];
  private openness = -1;

  constructor(options: HoneycombOptions) {
    this.sheets = options.sheets ?? 56;
    this.rows = options.rows ?? 24;
    this.radius = options.radius;
    const material = tissue({
      color: '#ffffff',
      nightLift: options.nightLift ?? 0,
      glowShare: options.glowShare ?? 1,
      ...(options.emissive === undefined ? {} : { emissive: options.emissive }),
    });
    this.mesh = new THREE.Mesh(this.build(options), material);
    this.mesh.castShadow = true;
    this.setOpen(1);
  }

  private build(options: HoneycombOptions): THREE.BufferGeometry {
    const { sheets, rows } = this;
    const columns = RADIAL.length;
    const count = sheets * (rows + 1) * columns;
    const colors = new Float32Array(count * 3);
    const index: number[] = [];
    const rim = new THREE.Color(options.color);
    const deep = new THREE.Color(options.deep);
    const c = new THREE.Color();
    let v = 0;
    for (let i = 0; i < sheets; i++) {
      for (let j = 0; j <= rows; j++) {
        for (let k = 0; k < columns; k++) {
          c.copy(deep).lerp(rim, Math.pow(RADIAL[k]!, 2.4));
          c.toArray(colors, v * 3);
          if (j < rows && k < columns - 1) {
            const a = v;
            const b = v + columns;
            index.push(a, b, a + 1, a + 1, b, b + 1);
          }
          v++;
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.max(...this.radius) * 1.05);
    return geometry;
  }

  /** 0 = folded flat, 1 = a full ball. */
  setOpen(value: number): void {
    const k = Math.max(0.004, value);
    if (Math.abs(k - this.openness) < 1e-4) return;
    this.openness = k;
    const { sheets, rows } = this;
    const [rx, ry, rz] = this.radius;
    const position = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = this.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const step = (TAU / sheets) * k;
    // Folded, the half-disc stands sideways; it fans out symmetrically around +z.
    const start = Math.PI / 2 - (TAU / 2) * k;
    let v = 0;
    for (let i = 0; i < sheets; i++) {
      for (let j = 0; j <= rows; j++) {
        const phi = (Math.PI * j) / rows;
        const sin = Math.sin(phi);
        const cos = Math.cos(phi);
        const side = (i + j) % 2 === 0 ? 0.47 : -0.47;
        const theta = start + (i + 0.5 + side) * step;
        const ct = Math.cos(theta);
        const st = Math.sin(theta);
        // Cell walls lean alternately left and right, which gives the ball its sparkle.
        const lean = side * 0.95 * Math.min(1, k * 1.4);
        const nx = (ct * sin) / rx - st * lean;
        const ny = cos / ry;
        const nz = (st * sin) / rz + ct * lean;
        const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
        for (const r of RADIAL) {
          position.setXYZ(v, ct * sin * r * rx, cos * ry, st * sin * r * rz);
          normal.setXYZ(v, nx * inv, ny * inv, nz * inv);
          v++;
        }
      }
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
  }
}
