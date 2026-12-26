import * as THREE from 'three';
import { lerp } from '../../lib/math.ts';
import { nameColumns, Writing, type Column } from '../calligraphy.ts';
import { PALETTE } from '../palette.ts';
import { paper } from '../paper.ts';
import type { Print } from '../prints.ts';
import { merge } from '../shapes.ts';
import type { Names } from '../show.ts';
import { kiteAt, windAt, type KitePose } from './flight.ts';
import { letterPrint, picturePrint, STRIP } from './prints.ts';
import { Ribbon } from './ribbon.ts';

export const WIDTH = 1.86;
export const HEIGHT = 2.3;
const SCALE = 0.94;
/** Pixels of the writing per unit. */
const PIXELS = 560;
/** How far the paper bellies in the wind. */
const BELLY = 0.17;

/** [place along the lower edge, length, colour] */
const TAILS: Array<[number, number, string]> = [[-1, 2.0, '#ffffff'], [1, 2.0, '#ffffff'], [-0.62, 1.45, '#d8321f'], [0.62, 1.45, '#d8321f']];
const TAIL_STEPS = 34;
/** The end of a tail is where the kite was this many seconds ago. */
const TAIL_LAG = 0.34;
const PAST = 7;

/** Paper, canes and writing keep their flat shape here and are bent together. */
interface Bent {
  attribute: THREE.BufferAttribute;
  flat: Float32Array;
}

export class Kite {
  readonly root = new THREE.Group();
  /** Tails and string move freely in the scene, not with the kite. */
  readonly loose = new THREE.Group();
  readonly message: Writing;
  readonly seal = new Writing(0.21, 0.21, 640, '#cf2410', 1);
  private readonly names: Writing;
  private readonly sheet: THREE.BufferGeometry;
  private readonly bent: Bent[] = [];
  private readonly tails: Ribbon[];
  private readonly string = new Ribbon(28, 0.014, paper({ color: '#ffffff', doubleSided: true, relief: 0 }));
  private bend = 1;
  private flutter = 0;
  private clock = 0;

  constructor() {
    this.root.scale.setScalar(SCALE);
    this.sheet = new THREE.PlaneGeometry(WIDTH, HEIGHT, 24, 10);
    // The same corners seen from behind, where left and right change places.
    const reverse = this.sheet.clone();
    for (const name of ['position', 'normal']) reverse.setAttribute(name, this.sheet.getAttribute(name));
    const uv = reverse.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    this.track(this.sheet);

    const aspect = WIDTH / HEIGHT;
    this.addSide(this.sheet, picturePrint(aspect), THREE.FrontSide);
    this.addSide(reverse, letterPrint(aspect), THREE.BackSide);
    this.names = this.addWriting(this.sheet, THREE.FrontSide);
    this.message = this.addWriting(reverse, THREE.BackSide);
    this.addCanes();
    this.root.add(this.seal.mesh);

    this.tails = TAILS.map(([, , color]) => new Ribbon(TAIL_STEPS, 0.105, paper({ color, doubleSided: true, relief: 0.3 })));
    this.loose.add(...this.tails.map((tail) => tail.mesh), this.string.mesh);
    this.string.mesh.castShadow = false;
  }

  private track(geometry: THREE.BufferGeometry): void {
    const attribute = geometry.getAttribute('position') as THREE.BufferAttribute;
    attribute.setUsage(THREE.DynamicDrawUsage);
    this.bent.push({ attribute, flat: Float32Array.from(attribute.array) });
  }

  private addSide(geometry: THREE.BufferGeometry, print: Print, side: THREE.Side): void {
    const material = paper({ color: '#ffffff', map: print.color, surface: print.surface, relief: 0.4 });
    material.side = side;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  private addWriting(geometry: THREE.BufferGeometry, side: THREE.Side): Writing {
    const writing = new Writing(WIDTH, HEIGHT, PIXELS, PALETTE.sumi, 1);
    const { mesh } = writing;
    mesh.geometry.dispose();
    mesh.geometry = geometry;
    Object.assign(mesh.material, { side, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
    this.root.add(mesh);
    return writing;
  }

  private addCanes(): void {
    const [w, h] = [WIDTH / 2, HEIGHT / 2];
    const cane = (from: [number, number], to: [number, number], radius: number): THREE.BufferGeometry => {
      const points = Array.from({ length: 5 }, (_, i) => new THREE.Vector3(lerp(from[0], to[0], i / 4), lerp(from[1], to[1], i / 4), 0));
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 18, radius, 7);
    };
    const geometry = merge([
      cane([-w * 1.03, -h], [w * 1.03, -h], 0.02), cane([-w * 1.03, h], [w * 1.03, h], 0.02),
      cane([-w, -h - 0.05], [-w, h + 0.05], 0.017), cane([w, -h - 0.05], [w, h + 0.05], 0.017),
    ]);
    this.track(geometry);
    const mesh = new THREE.Mesh(geometry, paper({ color: '#d9ad62', roughness: 0.6 }));
    mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  /** Height of the paper above the flat sheet: its belly, and the ripples that run down it. */
  private depth(x: number, y: number): number {
    const [u, v] = [x / (WIDTH / 2), y / (HEIGHT / 2)];
    const ripple = Math.sin(v * 3.4 + u * 1.7 + this.clock * 7.5) * (0.25 + 0.75 * u * u);
    return this.bend * BELLY * (1 - u * u) * (1 - 0.3 * v * v) + ripple * this.flutter;
  }

  writeNames({ to, from }: Names): void {
    const p = PIXELS;
    const centre = (STRIP.x + STRIP.w / 2) * WIDTH;
    const [top, height] = [STRIP.y * HEIGHT, STRIP.h * HEIGHT];
    this.names.write([
      ...nameColumns({ text: to ? `${to}へ` : 'お返し', size: 0.17 * p, x: (centre + (from ? 0.05 : 0)) * p, y: (top + height * 0.47) * p, align: 'center', max: height * 0.82 * p, tracking: 1.05 }, 0.27 * p),
      ...(from ? nameColumns({ text: from, size: 0.094 * p, x: (centre - 0.19) * p, y: (top + height * 0.95) * p, align: 'bottom', max: height * 0.7 * p, tracking: 1.05 }, 0.13 * p) : []),
    ]);
  }

  writeLetter(columns: (unit: number) => Column[]): void {
    this.message.write(columns(PIXELS));
  }

  /** Everything hangs together: the kite, the tails behind it and the string down to `hand`. */
  pose(t: number, clock: number, hand: THREE.Vector3): void {
    const now = kiteAt(t, clock);
    const wind = windAt(t);
    this.root.position.copy(now.position);
    this.root.quaternion.copy(now.turn);
    this.bend = now.facing;
    this.flutter = 0.007 + 0.022 * Math.max(0, wind - 0.3);
    this.clock = clock;
    for (const { attribute, flat } of this.bent) {
      for (let i = 0; i < attribute.count; i++) attribute.setZ(i, flat[i * 3 + 2]! + this.depth(flat[i * 3]!, flat[i * 3 + 1]!));
      attribute.needsUpdate = true;
    }
    this.sheet.computeVertexNormals();
    this.trail(t, clock, wind);
    this.hold(now, hand);
  }

  /** `press`: 0 = the seal is still in the air, 1 = on the paper. */
  stampAt(press: number): void {
    const { mesh } = this.seal;
    const [x, y] = [WIDTH * 0.351, -HEIGHT * 0.345];
    const slope = (this.depth(x + 0.05, y) - this.depth(x - 0.05, y)) / 0.1;
    mesh.position.set(x, y, this.depth(x, y) - 0.012 - (1 - press) * 0.22);
    mesh.rotation.y = Math.PI - Math.atan(slope);
  }

  /** The tails follow the way the kite has come, and ripple in the wind. */
  private trail(t: number, clock: number, wind: number): void {
    const past = Array.from({ length: PAST }, (_, j) => {
      const ago = (j / (PAST - 1)) * TAIL_LAG;
      const { position, turn } = kiteAt(t - ago, clock - ago);
      return new THREE.Matrix4().compose(position, turn, new THREE.Vector3(SCALE, SCALE, SCALE));
    });
    const goal = new THREE.Vector3();
    const before = new THREE.Vector3();
    const way = new THREE.Vector3();
    this.tails.forEach((tail, n) => {
      const [place, length] = TAILS[n]!;
      const corner = new THREE.Vector3((place * WIDTH) / 2, -HEIGHT / 2, 0);
      corner.z = this.depth(corner.x, corner.y);
      const anchors = past.map((matrix) => corner.clone().applyMatrix4(matrix));
      const { points } = tail;
      points[0]!.copy(anchors[0]!);
      before.copy(anchors[0]!);
      const step = length / TAIL_STEPS;
      for (let i = 1; i <= TAIL_STEPS; i++) {
        const s = i / TAIL_STEPS;
        const j = Math.min(PAST - 2, Math.floor(s * (PAST - 1)));
        goal.copy(anchors[j]!).lerp(anchors[j + 1]!, s * (PAST - 1) - j);
        const loose = s ** 0.8;
        goal.x += Math.sin(s * 6.2 - clock * 4.3 + n * 1.9) * 0.12 * loose + (0.1 + 0.16 * wind) * s;
        goal.y -= length * s;
        goal.z += Math.cos(s * 5.1 - clock * 3.6 + n * 2.3) * 0.1 * loose;
        // Paper does not stretch: every step is equally long, and always leads downwards.
        way.subVectors(goal, before);
        way.y = Math.min(way.y, -0.4 * step);
        points[i]!.copy(points[i - 1]!).add(way.setLength(step));
        before.copy(goal);
      }
      tail.bend((i) => Math.sin(i * 0.2 - clock * 2.4 + n) * 0.95 * Math.min(1, i / 9));
    });
  }

  /** The string leaves upwards and disappears behind the kite. */
  private hold({ position }: KitePose, hand: THREE.Vector3): void {
    const end = new THREE.Vector3(position.x + 0.06, position.y, position.z - 0.45);
    const way = (k: number, back: number): THREE.Vector3 => new THREE.Vector3(lerp(hand.x, end.x, k) + 0.07 * Math.sin(k * Math.PI), lerp(hand.y, end.y, k) - 0.05 * Math.sin(k * Math.PI), lerp(hand.z, end.z, back));
    const curve = new THREE.CatmullRomCurve3([hand, way(0.2, 0.36), way(0.42, 0.88), end]);
    const { points } = this.string;
    points.forEach((p, i) => curve.getPoint(i / (points.length - 1), p));
    this.string.bend();
  }
}
