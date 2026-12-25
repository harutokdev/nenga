import * as THREE from 'three';
import { clamp01, easeIn, lerp, TAU } from '../lib/math.ts';
import { foil, paper, type PaperMaterial } from './paper.ts';

const SCALE = 0.49;
const CENTER_Y = -0.23;
const CORD_GAP = 0.0345;
/** A little more than half the gap, so that nothing shows through between two cords. */
const CORD_RADIUS = 0.0179;
/** Five cords lie side by side: gold, white, gold, white, gold. */
const GOLD = [-2, 0, 2];
const WHITE = [-1, 1];
const RINGS = 230;
const SIDES = 7;

/** Samples along the tied part of a strand. */
const SAMPLES = 520;
/** Length of the way the cords fly after they have left the card. */
const FLIGHT = 4.6;
/** The part that wraps round the edge of the card takes no part in the weave. */
const WRAPPED = 40;
const RAMP = 34;

/** Heights of the cords above the card where they lie flat, pass over and pass under. */
const REST = 0.03;
const OVER = 0.0255;
const UNDER = -0.012;

type Point = [number, number, number];

/** The round part of the strand, from its upper left clockwise to its lower left. */
const LOOP: Point[] = Array.from({ length: 11 }, (_, i) => {
  const angle = THREE.MathUtils.degToRad(140 - i * 28);
  return [0.36 + 0.8 * Math.cos(angle), 0.76 * Math.sin(angle), 0];
});

/**
 * Half of an awaji-musubi, the abalone knot tied for lasting good wishes. This strand comes
 * from the left edge, loops through the right-hand side and ends at the upper left.
 * The other half is its mirror image. The three places where bands cross on either side are
 * kept apart, so that no more than two bands ever lie on top of each other.
 */
const STRAND: Point[] = [
  [-1.8, -0.5, -0.15], [-2.34, -0.5, -0.08], [-2.3, -0.5, 0.0], [-1.72, -0.5, 0], [-1.28, -0.42, 0], [-0.94, -0.245, 0],
  [-0.684, 0, 0], [-0.468, 0.244, 0], ...LOOP, [-0.468, -0.244, 0], [-0.684, 0, 0],
  [-0.92, 0.27, 0], [-1.14, 0.565, 0], [-1.33, 0.9, 0], [-1.48, 1.255, 0.005], [-1.6, 1.62, 0.02],
];

/** A line of points in space; two neighbours are `step` apart. */
interface Path {
  points: THREE.Vector3[];
  step: number;
}

/** A place where two strands (or two parts of one) cross: index on the own and on the other path. */
interface Crossing {
  own: number;
  other: number;
  otherPath: 0 | 1;
  over: boolean;
}

function strandPath(mirror: 1 | -1): Path {
  const curve = new THREE.CatmullRomCurve3(
    STRAND.map(([x, y, z]) => new THREE.Vector3(x * SCALE * mirror, y * SCALE + CENTER_Y, z * SCALE)),
    false,
    'centripetal',
  );
  curve.arcLengthDivisions = 600;
  const points = curve.getSpacedPoints(SAMPLES);
  const step = curve.getLength() / SAMPLES;
  // Past its end the way whips up and towards the viewer.
  const end = points[SAMPLES]!;
  const total = SAMPLES * 2 + Math.ceil(FLIGHT / step);
  for (let i = SAMPLES + 1; i <= total; i++) {
    const over = (i - SAMPLES) * step;
    points.push(new THREE.Vector3(end.x - mirror * (over * 0.32 + over * over * 0.16), end.y + over * 0.9, end.z + over * over * 0.34));
  }
  return { points, step };
}

function crossingOf(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): { t: number; u: number } | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const det = rx * sy - ry * sx;
  if (Math.abs(det) < 1e-12) return null;
  return { t: ((c.x - a.x) * sy - (c.y - a.y) * sx) / det, u: ((c.x - a.x) * ry - (c.y - a.y) * rx) / det };
}

const inside = (x: number): boolean => x >= 0 && x < 1;

/** Crossings along one strand, in order; it passes over and under in turn. */
function crossingsOf(own: Path, other: Path, ownIndex: 0 | 1, firstOver: boolean): Crossing[] {
  const found: Array<Omit<Crossing, 'over'>> = [];
  for (const [line, otherPath] of [[own, ownIndex], [other, (1 - ownIndex) as 0 | 1]] as const) {
    for (let i = WRAPPED; i < SAMPLES; i++) {
      for (let j = WRAPPED; j < SAMPLES; j++) {
        if (line === own && Math.abs(i - j) < 12) continue;
        const hit = crossingOf(own.points[i]!, own.points[i + 1]!, line.points[j]!, line.points[j + 1]!);
        if (hit && inside(hit.t) && inside(hit.u)) found.push({ own: i + hit.t, other: j + hit.u, otherPath });
      }
    }
  }
  return found.sort((a, b) => a.own - b.own).map((c, i) => ({ ...c, over: (i % 2 === 0) === firstOver }));
}

/** The way of a single cord, beside the middle of its band. The bands fan out towards their ends. */
function cordPath({ points, step }: Path, cord: number): Path {
  const t = new THREE.Vector3();
  const out = points.map((p, i) => {
    t.subVectors(points[Math.min(points.length - 1, i + 1)]!, points[Math.max(0, i - 1)]!);
    const flat = Math.hypot(t.x, t.y) || 1;
    const fan = clamp01((i / SAMPLES - 0.86) / 0.14);
    const offset = cord * CORD_GAP * (1 + fan * 0.85);
    return new THREE.Vector3(p.x - (t.y / flat) * offset, p.y + (t.x / flat) * offset, p.z);
  });
  return { points: out, step };
}

/** Exact place on `own` where two cords cross, starting from where the middles of their bands do. */
function refine(own: Path, other: Path, start: Crossing): number {
  let i = start.own;
  let j = start.other;
  for (let pass = 0; pass < 5; pass++) {
    const a = Math.min(SAMPLES - 1, Math.max(0, Math.floor(i)));
    const b = Math.min(SAMPLES - 1, Math.max(0, Math.floor(j)));
    const hit = crossingOf(own.points[a]!, own.points[a + 1]!, other.points[b]!, other.points[b + 1]!);
    if (!hit) break;
    i = a + Math.min(30, Math.max(-30, hit.t));
    j = b + Math.min(30, Math.max(-30, hit.u));
  }
  return i;
}

/** Lift the cord wherever it passes over another one and lower it where it passes under. */
function weave(cord: Path, bands: [Path[], Path[]], crossings: Crossing[]): void {
  const reach = (CORD_RADIUS * 1.6) / cord.step;
  const spots = crossings
    .flatMap((c) => bands[c.otherPath].map((other) => ({ at: refine(cord, other, c), height: c.over ? OVER : UNDER })))
    .sort((a, b) => a.at - b.at);
  const marks: Array<[number, number]> = [];
  spots.forEach(({ at, height }, k) => {
    const room = (neighbour: number): number => Math.min(reach, Math.abs(neighbour - at) * 0.42);
    marks.push([at - room(spots[k - 1]?.at ?? -Infinity), height], [at + room(spots[k + 1]?.at ?? Infinity), height]);
  });
  marks.unshift([marks[0]![0] - RAMP, 0]);
  marks.push([marks[marks.length - 1]![0] + RAMP, 0]);
  let k = 0;
  cord.points.forEach((p, i) => {
    while (k < marks.length - 2 && i > marks[k + 1]![0]) k++;
    const [i0, z0] = marks[k]!;
    const [i1, z1] = marks[k + 1]!;
    p.z += REST + lerp(z0, z1, 0.5 - 0.5 * Math.cos(Math.PI * clamp01((i - i0) / Math.max(1e-6, i1 - i0))));
  });
}

function tieKnot(): [Path[], Path[]] {
  const strands: [Path, Path] = [strandPath(1), strandPath(-1)];
  const cords = [...GOLD, ...WHITE].sort((a, b) => a - b);
  const bands: [Path[], Path[]] = [cords.map((c) => cordPath(strands[0], c)), cords.map((c) => cordPath(strands[1], c))];
  const crossings = [crossingsOf(strands[0], strands[1], 0, true), crossingsOf(strands[1], strands[0], 1, false)];
  bands.forEach((band, s) => band.forEach((cord) => weave(cord, bands, crossings[s]!)));
  return bands;
}

interface Part {
  mesh: THREE.Mesh<THREE.BufferGeometry, PaperMaterial>;
  cords: Array<{ path: Path; length: number }>;
}

export class Mizuhiki {
  readonly root = new THREE.Group();
  private readonly parts: Part[];
  private pulled = -1;

  constructor() {
    const bands = tieKnot();
    const white = paper({ color: '#fffdf7', roughness: 0.42, relief: 0.12, nightLift: 1 });
    this.parts = [this.build(bands, GOLD, foil('#efbe5f', 0.27, 1)), this.build(bands, WHITE, white)];
    for (const { mesh } of this.parts) this.root.add(mesh);
    this.pull(0);
  }

  private build(bands: [Path[], Path[]], which: number[], material: PaperMaterial): Part {
    const cords = bands.flatMap((band) =>
      which.map((c) => {
        const path = band[c + 2]!;
        // Each cord is cut a little differently, as they are on a real envelope.
        return { path, length: SAMPLES * path.step - 0.012 * Math.abs(c) - (c > 0 ? 0.01 : 0) };
      }),
    );
    const count = cords.length * (RINGS + 1) * (SIDES + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const uv = new Float32Array(count * 2);
    const index: number[] = [];
    let v = 0;
    for (let tube = 0; tube < cords.length; tube++) {
      for (let i = 0; i <= RINGS; i++) {
        for (let j = 0; j <= SIDES; j++) {
          uv[v * 2] = i * 0.05;
          uv[v * 2 + 1] = j / SIDES;
          if (i < RINGS && j < SIDES) index.push(v, v + 1, v + SIDES + 1, v + 1, v + SIDES + 2, v + SIDES + 1);
          v++;
        }
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return { mesh, cords };
  }

  /** 0 = tied, 1 = both cords have been pulled free along their own path. */
  pull(value: number): void {
    const k = clamp01(value);
    this.root.visible = k < 1;
    if (!this.root.visible || Math.abs(k - this.pulled) < 1e-5) return;
    this.pulled = k;
    const p = new THREE.Vector3();
    const t = new THREE.Vector3();
    const n = new THREE.Vector3();
    const up = new THREE.Vector3(0, 0, 1);
    for (const { mesh, cords } of this.parts) {
      const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const normal = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
      let v = 0;
      for (const { path, length } of cords) {
        const { points, step } = path;
        const travel = easeIn(k) * (SAMPLES * step + FLIGHT - 0.4) + k * 0.25;
        for (let i = 0; i <= RINGS; i++) {
          const f = Math.min(points.length - 1.001, ((i / RINGS) * length + travel) / step);
          const from = points[Math.floor(f)]!;
          const to = points[Math.floor(f) + 1]!;
          p.lerpVectors(from, to, f % 1);
          n.crossVectors(up, t.subVectors(to, from)).normalize();
          for (let j = 0; j <= SIDES; j++) {
            const a = (j / SIDES) * TAU;
            const ca = Math.cos(a);
            const nz = n.z * ca + Math.sin(a);
            position.setXYZ(v, p.x + n.x * ca * CORD_RADIUS, p.y + n.y * ca * CORD_RADIUS, p.z + nz * CORD_RADIUS);
            normal.setXYZ(v, n.x * ca, n.y * ca, nz);
            v++;
          }
        }
      }
      position.needsUpdate = true;
      normal.needsUpdate = true;
    }
  }
}

export const KNOT_CENTER = new THREE.Vector3(0, CENTER_Y, 0);
