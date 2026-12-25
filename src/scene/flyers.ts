import * as THREE from 'three';
import { clamp01, seeded, smooth, TAU } from '../lib/math.ts';
import { PALETTE } from './palette.ts';
import { foil, paper } from './paper.ts';

type Triangle = [THREE.Vector3Tuple, THREE.Vector3Tuple, THREE.Vector3Tuple];

const mirror = ([a, b, c]: Triangle): Triangle => [[a[0], a[1], -a[2]], [c[0], c[1], -c[2]], [b[0], b[1], -b[2]]];

/** Unfolded wing: hinge along x, tip towards +z. */
const WING: Array<[Triangle, 0 | 1]> = [
  [[[0.17, 0, 0], [0.0, 0.035, 0.02], [0.03, 0.05, 0.42]], 0],
  [[[0.0, 0.035, 0.02], [-0.17, 0, 0], [0.03, 0.05, 0.42]], 0],
  [[[0.17, 0, 0], [0.03, 0.05, 0.42], [-0.02, 0.0, 0.78]], 1],
  [[[0.03, 0.05, 0.42], [-0.17, 0, 0], [-0.02, 0.0, 0.78]], 1],
];

const BODY_HALF: Triangle[] = [
  [[0.0, 0.09, 0], [0.2, 0.02, 0], [0, 0.0, 0.07]],
  [[0.0, 0.09, 0], [0, 0.0, 0.07], [-0.2, 0.02, 0]],
  [[0, -0.11, 0], [0, 0.0, 0.07], [0.2, 0.02, 0]],
  [[0, -0.11, 0], [-0.2, 0.02, 0], [0, 0.0, 0.07]],
  // Neck and head.
  [[0.19, -0.03, 0.004], [0.52, 0.44, 0], [0.09, 0.06, 0.03]],
  [[0.52, 0.45, 0], [0.66, 0.35, 0], [0.485, 0.39, 0.012]],
  // Tail.
  [[-0.19, -0.03, 0.004], [-0.09, 0.06, 0.03], [-0.6, 0.42, 0]],
];

function facets(triangles: Array<[Triangle, THREE.Color]>): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const position = new Float32Array(triangles.length * 9);
  const color = new Float32Array(triangles.length * 9);
  const uv = new Float32Array(triangles.length * 6);
  triangles.forEach(([tri, c], t) => tri.forEach((p, i) => {
    position.set(p, t * 9 + i * 3);
    c.toArray(color, t * 9 + i * 3);
    uv.set([p[0], p[2] + p[1]], t * 6 + i * 2);
  }));
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export class Crane {
  readonly root = new THREE.Group();
  private readonly wings: [THREE.Mesh, THREE.Mesh];

  constructor(base: THREE.ColorRepresentation, tip: THREE.ColorRepresentation) {
    const material = paper({ color: '#ffffff', vertexColors: true, doubleSided: true, relief: 0.25, nightLift: 0.1 });
    const plain = new THREE.Color(base);
    const accent = new THREE.Color(tip);
    const body = new THREE.Mesh(facets(BODY_HALF.flatMap((tri, i) => {
      const c = i === 5 ? accent : plain;
      return [[tri, c], [mirror(tri), c]] as Array<[Triangle, THREE.Color]>;
    })), material);
    const right = new THREE.Mesh(facets(WING.map(([tri, part]) => [tri, part ? accent : plain])), material);
    const left = new THREE.Mesh(facets(WING.map(([tri, part]) => [mirror(tri), part ? accent : plain])), material);
    right.position.set(0, 0.03, 0.04);
    left.position.set(0, 0.03, -0.04);
    this.wings = [right, left];
    this.root.add(body, right, left);
  }

  flap(angle: number): void {
    this.wings[0].rotation.x = -angle;
    this.wings[1].rotation.x = angle;
  }
}

export interface FlightPath {
  /** Control points of the entrance; the last one is where it hovers. */
  points: THREE.Vector3[];
  start: number;
  duration: number;
  scale: number;
  phase: number;
}

const forward = new THREE.Vector3();
const here = new THREE.Vector3();
const basis = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

/** Place a crane along its path. After arriving it hovers in a slow figure of eight. */
export function fly(crane: Crane, path: FlightPath, curve: THREE.CatmullRomCurve3, t: number): void {
  const k = clamp01((t - path.start) / path.duration);
  crane.root.visible = k > 0;
  if (k <= 0) return;
  const eased = 1 - (1 - k) ** 1.9;
  curve.getPoint(eased, here);
  curve.getTangent(Math.min(0.999, eased), forward);
  const rest = smooth(clamp01((k - 0.55) / 0.45));
  const w = t * 0.55 + path.phase;
  here.x += Math.sin(w) * 0.09 * rest;
  here.y += Math.sin(w * 1.7) * 0.05 * rest;
  here.z += Math.cos(w * 0.8) * 0.05 * rest;
  const settledHeading = path.points[path.points.length - 1]!.x > 0 ? -1 : 1;
  // Hover at three-quarter view, where the folded silhouette reads best.
  forward.lerp(new THREE.Vector3(settledHeading * 0.74, 0.06, 0.66), rest * 0.96).normalize();
  const side = new THREE.Vector3().crossVectors(forward, Y).normalize();
  const up = new THREE.Vector3().crossVectors(side, forward).normalize();
  basis.makeBasis(forward, up, side);
  crane.root.quaternion.setFromRotationMatrix(basis);
  crane.root.rotateOnAxis(X, Math.sin(w * 1.1) * 0.12);
  crane.root.position.copy(here);
  crane.root.scale.setScalar(path.scale * smooth(clamp01(k * 6)));
  const speed = 15 - 8.5 * rest;
  crane.flap(0.34 + 0.16 * rest + Math.sin(t * speed * 0.62 + path.phase * 3) * (0.62 - 0.27 * rest));
}

interface Flake {
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  sway: number;
  phase: number;
  spin: THREE.Vector3;
  size: number;
  delay: number;
}

/** Plum petals and gold leaf: a burst at daybreak that turns into slow falling. */
export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private readonly flakes: Flake[];

  constructor(kind: 'petal' | 'leaf', count: number, seed: number) {
    const rand = seeded(seed);
    const geometry = kind === 'petal' ? petal() : new THREE.PlaneGeometry(1, 1, 2, 2);
    const material = kind === 'petal'
      ? paper({ color: '#ffffff', doubleSided: true, relief: 0.1 })
      : foil('#f0bf5e', 0.26, 0.3);
    if (kind === 'leaf') material.side = THREE.DoubleSide;
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = kind === 'petal';
    const tones = [PALETTE.ume, '#ffd5d8', '#ffffff', '#ff9aa6'].map((c) => new THREE.Color(c));
    this.flakes = Array.from({ length: count }, (_, i) => {
      if (kind === 'petal') this.mesh.setColorAt(i, tones[i % tones.length]!);
      const a = rand() * TAU;
      const reach = 0.7 + rand() * 1.9;
      return {
        origin: new THREE.Vector3((rand() - 0.5) * 1.2, 0.9 + rand() * 0.6, 0.6 + rand() * 0.8),
        velocity: new THREE.Vector3(Math.cos(a) * reach, 1.3 + rand() * 2.3, Math.sin(a) * reach * 0.6 + 0.9),
        sway: 0.08 + rand() * 0.16,
        phase: rand() * TAU,
        spin: new THREE.Vector3(rand() * 2 + 0.6, rand() * 2 + 0.4, rand() * 1.4),
        size: kind === 'petal' ? 0.05 + rand() * 0.045 : 0.022 + rand() * 0.04,
        delay: rand() * 0.5,
      };
    });
  }

  /** `t` = seconds since the burst; `spread` widens it for landscape screens. */
  update(t: number, spread = 1): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    this.mesh.visible = t > 0;
    if (t <= 0) return;
    const ceiling = 4.3;
    this.flakes.forEach((f, i) => {
      const own = Math.max(0, t - f.delay);
      // Air drag: the burst spends itself, then everything sinks at its own pace.
      const drag = 1 - Math.exp(-own * 1.9);
      p.copy(f.velocity).multiplyScalar(drag * 0.78).add(f.origin);
      const fall = 0.17 + (f.size - 0.02) * 1.2;
      let y = p.y - own * fall;
      const wraps = Math.max(0, Math.ceil(-y / ceiling));
      y += wraps * ceiling;
      p.y = y;
      p.x += Math.sin(own * 0.9 + f.phase) * f.sway + (wraps ? Math.sin(f.phase * 5 + wraps) * 0.9 : 0);
      p.x *= spread;
      p.z += Math.cos(own * 0.7 + f.phase) * f.sway;
      e.set(own * f.spin.x + f.phase, own * f.spin.y, own * f.spin.z + f.phase);
      const fade = smooth(clamp01(own * 5)) * smooth(clamp01(y / 0.35)) * smooth(clamp01((ceiling - y) / 0.4));
      m.compose(p, q.setFromEuler(e), s.setScalar(fade < 0.06 ? 0 : f.size * fade));
      this.mesh.setMatrixAt(i, m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function petal(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.5);
  shape.bezierCurveTo(0.5, -0.3, 0.62, 0.32, 0.16, 0.5);
  shape.quadraticCurveTo(0, 0.4, -0.16, 0.5);
  shape.bezierCurveTo(-0.62, 0.32, -0.5, -0.3, 0, -0.5);
  const g = new THREE.ShapeGeometry(shape, 8);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, (p.getX(i) ** 2 + p.getY(i) ** 2) * 0.7);
  g.computeVertexNormals();
  return g;
}
