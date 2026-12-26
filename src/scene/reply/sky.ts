import * as THREE from 'three';
import { easeOut, span } from '../../lib/math.ts';
import { adonis, cloud, fuji, gilded, mesh } from '../landscape.ts';
import { foil, paper, type PaperMaterial } from '../paper.ts';
import { oval, sheet } from '../shapes.ts';
import { CUE } from './cues.ts';
import { ALOFT, GROUND } from './flight.ts';

/** Colour of the air at the horizon, of the sea below and of the backdrop. */
export const HORIZON = '#c3e9fa';
const ZENITH = '#2f87d2';
const SKY_HEIGHT = 18;

type Bars = Array<[number, number, number, number]>;
/** [x, y, z, size] of a heap of cloud. */
type Heap = [number, number, number, number];

/** [x, z, radius, flatness]: discs of one heap; their tops all reach y = 0. */
const HEAP: Array<[number, number, number, number]> = [
  [0.08, 0.2, 0.54, 0.6], [-0.45, 0.16, 0.48, 0.62], [0.6, 0.12, 0.47, 0.62], [-0.9, 0, 0.36, 0.7], [1, -0.02, 0.34, 0.7], [-0.2, -0.3, 0.46, 0.62],
  [0.4, -0.3, 0.44, 0.62], [-0.72, 0.36, 0.3, 0.7], [0.36, 0.48, 0.34, 0.68], [0.85, 0.34, 0.28, 0.7], [-0.2, 0.5, 0.32, 0.68],
];

const white = (from: number, to: number): PaperMaterial => paper({ color: '#ffffff', bottom: '#d6ecfa', gradient: [from, to] });

/** Heaps of round paper clouds, soft enough to land on. */
export function heaps(places: Heap[], shaded = true): THREE.InstancedMesh {
  const puff = paper({ color: '#fbfeff', bottom: '#8fcbee', gradient: [-0.95, 0.8], relief: 0.5 });
  const out = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 22, 12), puff, places.length * HEAP.length);
  const m = new THREE.Matrix4();
  places.forEach(([x, y, z, size], n) => HEAP.forEach(([dx, dz, r, flat], i) => {
    m.makeScale(r * size, r * flat * size, r * size).setPosition(x + dx * size, y - r * flat * size, z + dz * size);
    out.setMatrixAt(n * HEAP.length + i, m);
  }));
  out.castShadow = out.receiveShadow = shaded;
  out.frustumCulled = false;
  return out;
}

function bank(bars: Bars, material: THREE.Material, y: number, z: number): THREE.Mesh {
  const c = cloud(bars, material, 0.04);
  c.position.set(0, y, z);
  c.castShadow = c.receiveShadow = false;
  return c;
}

/** Another kite, far away. */
function neighbour(color: string, size: number): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape([[0, 0.5], [0.4, 0.06], [0, -0.5], [-0.4, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)));
  g.add(gilded(shape, paper({ color, bottom: '#ffffff', gradient: [-0.5, 0.3] }), foil()));
  const tail = new THREE.Shape();
  tail.moveTo(-0.035, -0.48);
  tail.bezierCurveTo(0.16, -0.8, -0.2, -1.05, 0.06, -1.5);
  tail.lineTo(0.12, -1.47);
  tail.bezierCurveTo(-0.1, -1.05, 0.24, -0.8, 0.035, -0.48);
  g.add(mesh(sheet(tail, { thickness: 0.008, bevel: 0.002 }), paper({ color, bottom: '#ffffff', gradient: [-1.6, -0.6] })));
  g.scale.setScalar(size);
  g.traverse((o) => (o.castShadow = o.receiveShadow = false));
  return g;
}

/** [colour, size, x, height above the clouds, second at which it comes up] */
const NEIGHBOURS: Array<[string, number, number, number, number]> = [
  ['#f3b32a', 0.38, -0.98, 1.3, 0], ['#e2465c', 0.32, 1.02, 1.62, 0],
  // These come up with the last notes, so that the sky fills when the letter is finished.
  ['#3f9a6f', 0.36, -1.3, 2.5, CUE.greeting], ['#f3b32a', 0.34, 1.36, 2.95, CUE.signature - 0.5],
  ['#7a5bb5', 0.3, 1.12, 0.92, CUE.signature], ['#e2465c', 0.36, -1.24, 3.5, CUE.seal - 0.35], ['#ef8f3a', 0.32, 1.3, 3.75, CUE.end - 0.35],
  ['#2f7fc4', 0.4, -2.3, 1.7, CUE.signature], ['#e2465c', 0.42, 2.5, 2.2, CUE.seal], ['#3f9a6f', 0.36, 2.9, 3.4, CUE.end], ['#f3b32a', 0.4, -2.9, 3.0, CUE.end + 0.2],
];

function meadow(gold: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const steps: Array<[number, number, number, number, string]> = [
    [0, 1.1, 2.9, 2.0, '#3f9a5f'],
    [-0.08, 1.25, 2.5, 1.72, '#6bb865'],
    [0.05, 1.4, 2.1, 1.42, '#a3d472'],
  ];
  steps.forEach(([x, z, rx, rz, color], i) => {
    const level = gilded(oval(x, -z, rx, rz), paper({ color, relief: 0.45 }), gold, 0.014, 64);
    level.rotation.x = -Math.PI / 2;
    level.position.y = i * 0.036;
    g.add(level);
  });
  for (const [x, z, size] of [[-1.05, 2.25, 0.1], [-0.86, 2.4, 0.075], [0.98, 2.35, 0.085], [0.12, 2.6, 0.07], [1.5, 1.7, 0.09], [-1.6, 1.6, 0.09]] as const) g.add(adonis(x, z, size));
  return g;
}

function mountain(gold: THREE.Material, scale: [number, number, number], at: [number, number, number]): THREE.Group {
  const g = fuji(gold);
  g.scale.set(...scale);
  g.position.set(...at);
  g.traverse((o) => (o.castShadow = o.receiveShadow = false));
  return g;
}

const ON_THE_SEA: Heap[] = [
  [0, 0, 1.75, 1], [0.2, -0.57, 2.7, 1.25], [-1.75, -0.12, 0.3, 0.9], [1.8, -0.08, 0.25, 0.95],
  [-3.4, -0.3, 1.2, 1.2], [3.5, -0.3, 1.1, 1.2], [-2.6, -0.75, 2.5, 1.2], [3.0, -0.75, 2.5, 1.2],
];
const FAR_SEA: Heap[] = [
  [0.1, -0.14, -0.5, 0.9], [-0.95, 0.1, -0.9, 0.85], [1.05, 0.14, -0.95, 0.9], [-2.0, 0.4, -1.5, 0.9], [2.1, 0.48, -1.6, 0.95],
  [-3.6, 0.2, -1.4, 1.1], [3.8, 0.26, -1.5, 1.1], [-5.4, 0.3, -1.6, 1.2], [5.6, 0.3, -1.6, 1.2],
];
/** On the way up, one of them right in front of the camera. */
const PASSING: Heap[] = [
  [-1.35, 4.3, 0.1, 0.8], [1.5, 5.1, -0.7, 1.05], [-1.15, 6.1, 2.6, 0.75], [1.35, 6.9, 2.9, 0.8], [-0.3, 7.3, -1.4, 1.5], [0.3, 6.7, 4.9, 0.85],
  [-3.4, 5.3, -0.8, 1.2], [3.6, 6.3, -0.6, 1.2],
];

/** The meadow, the way up through the clouds, and the bright air above them. */
export class Sky {
  readonly root = new THREE.Group();
  /** The cloud that carries the sheep; its top is at y = 0. */
  readonly ride = heaps([[0, 0, 1.75, 1]]);
  private readonly dome: THREE.Mesh;
  private readonly below = new THREE.Group();
  private readonly between: THREE.InstancedMesh;
  private readonly above = new THREE.Group();
  private readonly banks: THREE.Mesh[];
  private readonly neighbours: THREE.Group[];

  constructor() {
    const gold = foil();
    const leaf = foil('#efc676', 0.4);
    this.dome = mesh(new THREE.PlaneGeometry(46, SKY_HEIGHT), paper({ color: ZENITH, bottom: HORIZON, gradient: [-2.2, 3.3], relief: 0.3 }), -3.5);
    this.dome.castShadow = this.dome.receiveShadow = false;

    const low: THREE.Mesh[] = [
      // Mist along the foot of the mountain.
      bank([[-3.0, 3.3, 0.34, 0.26], [-3.5, 3.6, 0.14, 0.28], [-3.1, 3.1, -0.04, 0.24]], paper({ color: '#f4fbff', bottom: HORIZON, gradient: [-0.05, 0.42] }), 0, -1.95),
      bank([[-3.4, -1.4, 0.92, 0.24], [-2.9, -0.8, 0.72, 0.22], [-3.6, -1.6, 0.52, 0.22]], white(0.5, 1.1), 0, -1.9),
      bank([[1.0, 3.2, 0.84, 0.22], [0.5, 2.4, 0.65, 0.2], [1.5, 3.4, 0.47, 0.2]], leaf, 0, -1.9),
      bank([[-2.6, -0.8, 3.7, 0.2], [-2.2, -0.4, 3.52, 0.18]], white(3.4, 3.9), 0, -1.9),
    ];
    const distant = [neighbour('#f3b32a', 0.42), neighbour('#e2465c', 0.32)];
    distant[0]!.position.set(-1.22, 3.5, -1.5);
    distant[1]!.position.set(1.36, 3.05, -1.5);
    this.below.add(mountain(gold, [2.6, 1.9, 1.6], [0.2, -0.02, -2.3]), meadow(gold), ...low, ...distant);

    this.between = heaps(PASSING, false);
    const high = [
      bank([[0.75, 2.6, 1.25, 0.17], [1.1, 2.9, 1.1, 0.16]], leaf, ALOFT, -2.1),
      bank([[-2.7, -0.75, 1.5, 0.17], [-2.3, -0.95, 1.35, 0.16]], white(1.3, 1.7), ALOFT, -2.1),
      bank([[-2.7, -1.0, 3.5, 0.2], [-2.3, -0.7, 3.32, 0.18]], white(3.2, 3.7), ALOFT, -2.1),
      bank([[1.3, 3.1, 3.05, 0.18], [1.7, 3.5, 2.88, 0.17]], white(2.8, 3.3), ALOFT, -2.1),
    ];
    this.neighbours = NEIGHBOURS.map(([color, size]) => neighbour(color, size));
    const near = heaps(ON_THE_SEA);
    const far = heaps(FAR_SEA, false);
    near.position.y = far.position.y = ALOFT;
    this.above.add(mountain(gold, [1.7, 1.5, 1.6], [-0.02, ALOFT - 0.72, -2.3]), near, far, ...high, ...this.neighbours);
    this.banks = [...low, ...high];
    this.root.add(this.dome, this.below, this.between, this.above);
  }

  /** `height`: how far the camera has risen. */
  pose(t: number, clock: number, height: number): void {
    // The air is palest at the horizon, wherever the reader is.
    this.dome.position.y = height + 3.6;
    this.below.visible = height < 5;
    this.above.visible = height > 1.5;
    this.between.visible = height > 0.4 && height < ALOFT - 0.6;
    this.banks.forEach((c, i) => c.position.setX(Math.sin(clock * 0.16 + i * 2) * 0.16));
    this.neighbours.forEach((kite, i) => {
      const [, , x, y, from] = NEIGHBOURS[i]!;
      const up = from === 0 ? 1 : easeOut(span(t, from, from + 1.9));
      const w = clock * (0.8 + (i % 3) * 0.17) + i * 1.7;
      kite.visible = up > 0;
      kite.position.set(x + Math.sin(w) * 0.09 + (1 - up) * (x > 0 ? 0.4 : -0.4), ALOFT + y * up - 1.3 * (1 - up) + Math.sin(w * 1.4) * 0.07, -1.7);
      kite.rotation.z = Math.cos(w) * 0.2 + (x > 0 ? -0.16 : 0.16);
    });
  }

  /** The little cloud gathers on the meadow and later joins the others. */
  poseRide(grown: number, height: number): void {
    this.ride.visible = grown > 0.01;
    this.ride.position.set(0, Math.max(GROUND, height), 1.75 * (1 - grown));
    this.ride.scale.setScalar(Math.max(0.01, grown));
  }
}
