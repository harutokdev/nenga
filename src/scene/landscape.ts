import * as THREE from 'three';
import { lerp, seeded, TAU } from '../lib/math.ts';
import { PALETTE } from './palette.ts';
import { foil, paper } from './paper.ts';
import { pinePrint, seigaihaTile } from './prints.ts';
import { branch, merge, oval, pill, sheet } from './shapes.ts';

/** One pop-up sheet. It is glued to the base page along x at `z` and stands up as the card opens. */
export interface Layer {
  object: THREE.Object3D;
  z: number;
  /** How far it trails behind the cover, in seconds. */
  lag: number;
}

export interface Landscape {
  layers: Layer[];
  ground: THREE.Object3D;
  blossoms: Blossoms;
  waves: THREE.Object3D[];
}

export interface Blossoms {
  /** 0 = closed buds, 1 = everything in flower. */
  setBloom: (k: number) => void;
}

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.z = z;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** A coloured sheet with a slightly larger gold sheet behind it, so every edge ends in a gold line. */
export function gilded(shape: THREE.Shape | THREE.Shape[], front: THREE.Material, gold: THREE.Material, outset = 0.011, curveSegments = 14): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(sheet(shape, { thickness: 0.008, bevel: 0.002, outset, curveSegments }), gold));
  g.add(mesh(sheet(shape, { thickness: 0.018, bevel: 0.004, curveSegments }), front, 0.008));
  return g;
}

const CARD_HALF = 1.13;

const FUJI_HEIGHT = 1.24;
const fujiHalfWidth = (y: number): number => 0.098 + 1.2 * (1 - y / FUJI_HEIGHT) ** 1.62 * 1.1;

export function fuji(gold: THREE.Material): THREE.Group {
  const right: Array<[number, number]> = [];
  for (let i = 0; i <= 26; i++) {
    const y = FUJI_HEIGHT * (i / 26);
    right.push([Math.min(CARD_HALF, fujiHalfWidth(y)), y]);
  }
  const crater: Array<[number, number]> = [[0.035, FUJI_HEIGHT - 0.022], [-0.012, FUJI_HEIGHT - 0.006], [-0.05, FUJI_HEIGHT - 0.026]];
  const outline = [...right, ...crater, ...right.slice().reverse().map(([x, y]) => [-x, y] as [number, number])];
  const body = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));

  // The snow line runs down the ridges in uneven tongues.
  const tongues: Array<[number, number]> = [
    [-1, 0.79], [-0.86, 0.66], [-0.72, 0.755], [-0.58, 0.585], [-0.42, 0.715], [-0.29, 0.615], [-0.15, 0.735],
    [0.02, 0.535], [0.17, 0.71], [0.31, 0.6], [0.43, 0.735], [0.6, 0.57], [0.74, 0.76], [0.87, 0.665], [1, 0.79],
  ];
  const inset = 0.965;
  const lower = tongues.map(([u, k]) => new THREE.Vector2(u * fujiHalfWidth(k * FUJI_HEIGHT) * inset, k * FUJI_HEIGHT));
  const upper: THREE.Vector2[] = [];
  for (let i = 1; i <= 10; i++) {
    const y = FUJI_HEIGHT * lerp(0.79, 0.992, i / 10);
    upper.push(new THREE.Vector2(fujiHalfWidth(y) * inset, y));
  }
  const rim = crater.map(([x, y]) => new THREE.Vector2(x, y - 0.006));
  const snow = new THREE.Shape([...lower, ...upper, ...rim, ...upper.slice().reverse().map((p) => new THREE.Vector2(-p.x, p.y))]);

  const g = gilded(body, paper({ color: '#1d3b86', bottom: '#8fb6d8', gradient: [0.12, 0.95] }), gold, 0.012);
  g.add(mesh(sheet(snow, { thickness: 0.02, bevel: 0.006 }), paper({ color: '#ffffff' }), 0.034));
  return g;
}

/** Genji clouds: bars with round ends, overlapped into one bank. */
export function cloud(bars: Array<[number, number, number, number]>, material: THREE.Material, thickness = 0.016): THREE.Mesh {
  return mesh(merge(bars.map(([x0, x1, y, h]) => sheet(pill(x0, x1, y, h), { thickness, bevel: 0.005, curveSegments: 18 }))), material);
}

const WAVE_R = 0.125;

function wave(height: number, tile: THREE.Texture, shift: number, bottom: string, gold: THREE.Material): THREE.Group {
  const scales = 11;
  const x0 = -scales * WAVE_R;
  const s = new THREE.Shape();
  s.moveTo(x0, 0);
  s.lineTo(x0 + scales * WAVE_R * 2, 0);
  s.lineTo(x0 + scales * WAVE_R * 2, height - WAVE_R);
  for (let i = scales - 1; i >= 0; i--) s.absarc(x0 + (i * 2 + 1) * WAVE_R, height - WAVE_R, WAVE_R, 0, Math.PI, false);
  s.lineTo(x0, 0);
  const map = tile.clone();
  // One tile spans two scales across; its top edge must meet the crests.
  map.repeat.set(1 / (WAVE_R * 2), 1 / WAVE_R);
  map.offset.set(-x0 / (WAVE_R * 2) + 0.5, 1 - (height % WAVE_R) / WAVE_R);
  map.needsUpdate = true;
  const g = gilded(s, paper({ color: '#ffffff', bottom, gradient: [0, height * 0.7], map, relief: 0.25 }), gold, 0.008);
  g.position.x = shift;
  return g;
}

function pine(gold: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const trunk = merge([
    sheet(branch([[0.02, 0, 0.13], [-0.03, 0.26, 0.092], [0.06, 0.52, 0.074], [0.0, 0.82, 0.05], [0.05, 1.02, 0.03]]), { thickness: 0.03, bevel: 0.009 }),
    sheet(branch([[0.02, 0.42, 0.055], [0.17, 0.52, 0.04], [0.29, 0.55, 0.026]]), { thickness: 0.024, bevel: 0.007 }),
    sheet(branch([[0.0, 0.6, 0.05], [-0.14, 0.7, 0.036], [-0.23, 0.72, 0.024]]), { thickness: 0.024, bevel: 0.007 }),
  ]);
  g.add(mesh(trunk, paper({ color: '#6a4436', bottom: PALETTE.eda, gradient: [0, 0.8] })));

  const crown = new THREE.Shape();
  crown.moveTo(-0.5, 0);
  crown.bezierCurveTo(-0.62, 0.06, -0.55, 0.22, -0.4, 0.2);
  crown.bezierCurveTo(-0.38, 0.36, -0.17, 0.42, -0.08, 0.31);
  crown.bezierCurveTo(0.0, 0.47, 0.26, 0.43, 0.27, 0.27);
  crown.bezierCurveTo(0.42, 0.34, 0.6, 0.18, 0.5, 0);
  crown.bezierCurveTo(0.3, -0.035, -0.3, -0.035, -0.5, 0);
  const map = pinePrint();
  map.offset.set(0.5, 0.04);
  map.repeat.set(0.92, 2.1);
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const tones: Array<[string, string]> = [['#2c7355', '#154836'], ['#3a8a60', '#1b5641'], ['#256449', '#123f30']];
  const crowns: Array<[number, number, number, number, number]> = [
    // x, y, width, depth offset, tone
    [0.03, 0.94, 0.5, 0.05, 1],
    [-0.25, 0.69, 0.46, 0.075, 0],
    [0.3, 0.53, 0.48, 0.06, 0],
    [0.06, 0.73, 0.42, 0.095, 2],
  ];
  for (const [x, y, w, z, tone] of crowns) {
    const [top, bottom] = tones[tone]!;
    const c = gilded(crown, paper({ color: top, bottom, gradient: [0, 0.38], map, relief: 0.3 }), gold, 0.02);
    c.scale.set(w, w, 1);
    c.position.set(x, y, z);
    g.add(c);
  }
  return g;
}

function petalDisc(): THREE.BufferGeometry {
  const rings = 4;
  const steps = 50;
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const inner = new THREE.Color('#ff8f9c');
  const outer = new THREE.Color('#ffffff');
  const c = new THREE.Color();
  for (let r = 0; r <= rings; r++) {
    for (let s = 0; s < steps; s++) {
      const a = (s / steps) * TAU;
      const lobe = Math.abs(Math.cos(a * 2.5));
      const reach = (0.6 + 0.4 * lobe ** 0.55) * (r / rings);
      const cup = 0.34 * reach * reach + 0.1 * (1 - lobe) * reach;
      position.push(Math.sin(a) * reach, Math.cos(a) * reach, cup);
      c.copy(inner).lerp(outer, Math.min(1, reach * 1.5)).toArray(color, color.length);
      if (r < rings) {
        const n = (s + 1) % steps;
        const i = r * steps;
        index.push(i + s, i + n, i + steps + s, i + n, i + steps + n, i + steps + s);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** [x, y, size, colour index] on the plum tree; the first ones to open come first. */
const FLOWERS: Array<[number, number, number, number]> = [
  [-0.12, 0.56, 0.085, 0], [0.09, 0.66, 0.08, 1], [-0.3, 0.72, 0.09, 0], [-0.03, 0.86, 0.082, 2], [0.16, 0.92, 0.085, 0],
  [-0.46, 0.82, 0.07, 1], [-0.19, 0.98, 0.086, 0], [0.07, 1.1, 0.078, 1], [-0.38, 1.02, 0.07, 2], [0.2, 1.22, 0.07, 0],
  [-0.56, 0.93, 0.055, 0], [-0.08, 1.2, 0.068, 2], [0.1, 0.42, 0.062, 2], [-0.27, 0.5, 0.055, 1], [0.04, 1.33, 0.055, 0],
  [-0.24, 1.13, 0.05, 1], [0.23, 0.76, 0.055, 2], [-0.42, 0.64, 0.05, 0], [0.18, 1.08, 0.05, 1], [-0.11, 0.73, 0.05, 1],
];

function plum(): { tree: THREE.Group; blossoms: Blossoms } {
  const tree = new THREE.Group();
  const wood = merge([
    sheet(branch([[0.1, 0, 0.15], [0.02, 0.2, 0.105], [0.11, 0.42, 0.085], [0.02, 0.66, 0.062], [0.12, 0.92, 0.044], [0.06, 1.2, 0.026], [0.1, 1.38, 0.014]]), { thickness: 0.032, bevel: 0.01 }),
    sheet(branch([[0.07, 0.4, 0.07], [-0.1, 0.52, 0.052], [-0.22, 0.68, 0.04], [-0.44, 0.78, 0.027], [-0.6, 0.94, 0.013]]), { thickness: 0.028, bevel: 0.008 }),
    sheet(branch([[0.03, 0.68, 0.045], [-0.1, 0.86, 0.034], [-0.2, 1.0, 0.024], [-0.4, 1.06, 0.012]]), { thickness: 0.024, bevel: 0.007 }),
    sheet(branch([[-0.2, 0.98, 0.022], [-0.24, 1.14, 0.013], [-0.2, 1.26, 0.008]]), { thickness: 0.018, bevel: 0.004 }),
    sheet(branch([[0.11, 0.88, 0.032], [0.2, 1.06, 0.022], [0.19, 1.28, 0.011]]), { thickness: 0.022, bevel: 0.006 }),
    sheet(branch([[0.07, 0.56, 0.035], [0.2, 0.7, 0.024], [0.26, 0.84, 0.012]]), { thickness: 0.022, bevel: 0.006 }),
    sheet(branch([[-0.1, 0.52, 0.028], [-0.28, 0.5, 0.016], [-0.36, 0.55, 0.01]]), { thickness: 0.018, bevel: 0.004 }),
  ]);
  tree.add(mesh(wood, paper({ color: '#5d3a33', bottom: '#33201e', gradient: [0, 1.0], relief: 0.8 })));

  const petals = new THREE.InstancedMesh(petalDisc(), paper({ color: '#ffffff', vertexColors: true, doubleSided: true, relief: 0.15 }), FLOWERS.length);
  const hearts = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 8), foil('#f3c14d', 0.4), FLOWERS.length);
  const tones = [PALETTE.ume, '#ffffff', '#ff9fa9'].map((c) => new THREE.Color(c));
  FLOWERS.forEach(([, , , tone], i) => petals.setColorAt(i, tones[tone]!));
  petals.castShadow = true;
  petals.receiveShadow = true;
  tree.add(petals, hearts);

  const rand = seeded(77);
  const looks = FLOWERS.map(() => new THREE.Euler((rand() - 0.62) * 0.7, (rand() - 0.5) * 0.9, rand() * TAU));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const setBloom = (k: number): void => {
    FLOWERS.forEach(([x, y, size], i) => {
      const own = Math.min(1, Math.max(0, k * 2.4 - (i / FLOWERS.length) * 1.4));
      const over = own === 0 ? 0.0001 : own * (1 + 0.35 * Math.sin(own * Math.PI));
      q.setFromEuler(looks[i]!);
      p.set(x, y, 0.045 + (i % 3) * 0.012);
      m.compose(p, q, s.setScalar(size * over));
      petals.setMatrixAt(i, m);
      p.z += size * 0.12 * over;
      m.compose(p, q, s.setScalar(size * over));
      hearts.setMatrixAt(i, m);
    });
    petals.instanceMatrix.needsUpdate = true;
    hearts.instanceMatrix.needsUpdate = true;
  };
  setBloom(0);
  return { tree, blossoms: { setBloom } };
}

/** Contour sheets stacked on the base page: the hill the sheep stand on. */
function hill(gold: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const steps: Array<[number, number, number, number, string]> = [
    [0, 2.06, 1.1, 0.6, '#1e5a44'],
    [-0.05, 2.1, 0.95, 0.47, '#3d8259'],
    [0.02, 2.14, 0.79, 0.345, '#86b368'],
  ];
  steps.forEach(([x, z, rx, rz, color], i) => {
    const level = gilded(oval(x, -z, rx, rz), paper({ color, relief: 0.45 }), gold, 0.012, 48);
    level.rotation.x = -Math.PI / 2;
    level.position.y = 0.024 + i * 0.034;
    g.add(level);
  });
  return g;
}

/** Fukujusō, the yellow New Year flower, tucked at the front of the hill. */
export function adonis(x: number, z: number, size: number): THREE.Group {
  const g = new THREE.Group();
  const petal = sheet(oval(0, 0.56, 0.2, 0.46), { thickness: 0.05, bevel: 0.02, curveSegments: 8, bevelSegments: 1 });
  const yellow = paper({ color: '#ffd23f', bottom: '#f3a21c', gradient: [0.1, 0.8] });
  for (let i = 0; i < 16; i++) {
    const leaf = new THREE.Mesh(petal, yellow);
    const outer = i < 9;
    leaf.rotation.set(outer ? 0.55 : 0.95, 0, 0);
    const turn = new THREE.Group();
    turn.rotation.y = (i / (outer ? 9 : 7)) * TAU + (outer ? 0 : 0.3);
    leaf.rotation.x = -(Math.PI / 2 - (outer ? 0.42 : 0.86));
    leaf.scale.setScalar(outer ? 1 : 0.74);
    leaf.castShadow = true;
    turn.add(leaf);
    turn.position.y = outer ? 0 : 0.04;
    g.add(turn);
  }
  const heart = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), paper({ color: '#e7a713' }));
  heart.position.y = 0.16;
  g.add(heart);
  g.position.set(x, 0.12, z);
  g.scale.setScalar(size);
  return g;
}

export function buildLandscape(): Landscape {
  const gold = foil();
  const { tree, blossoms } = plum();

  const farCloud = cloud([[-1.2, -0.44, 0.46, 0.11], [-1.0, -0.16, 0.37, 0.11], [-1.2, -0.5, 0.28, 0.11]], foil('#efc676', 0.4));
  const nearCloud = cloud([[0.32, 1.2, 0.36, 0.1], [0.1, 0.94, 0.275, 0.1], [0.46, 1.22, 0.19, 0.1]], paper({ color: '#fffaf0', bottom: '#f7d9cf', gradient: [0.14, 0.4] }));

  const deep = seigaihaTile('#1c3a80', '#c9dcf0', 4, 0.05);
  const mid = seigaihaTile('#3468ae', '#f2f7fb', 4, 0.055);
  const near = seigaihaTile('#7db2d3', '#ffffff', 4, 0.06);
  const waves = [
    wave(0.45, deep, 0, '#8fa8d8', gold),
    wave(0.345, mid, WAVE_R, '#9fb4dc', gold),
    wave(0.235, near, 0, '#9fc0dd', gold),
  ];

  const pineTree = pine(gold);
  pineTree.position.x = -0.86;
  tree.position.x = 0.88;

  const flowers = new THREE.Group();
  flowers.add(adonis(-0.76, 2.37, 0.095), adonis(-0.61, 2.46, 0.072), adonis(0.83, 2.31, 0.075));
  // A few berries of nandina to balance the yellow.
  const berry = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 12, 10), paper({ color: '#d8261c', roughness: 0.45 }), 9);
  const m = new THREE.Matrix4();
  const rand = seeded(8);
  for (let i = 0; i < 9; i++) berry.setMatrixAt(i, m.makeTranslation(0.67 + rand() * 0.13, 0.12 + rand() * 0.06, 2.42 + rand() * 0.09));
  berry.castShadow = true;
  flowers.add(berry);

  const ground = new THREE.Group();
  ground.add(hill(gold), flowers);

  const layers: Layer[] = [
    { object: fuji(gold), z: 0.8, lag: 0.05 },
    { object: farCloud, z: 0.95, lag: 0.09 },
    { object: nearCloud, z: 1.0, lag: 0.11 },
    { object: waves[0]!, z: 1.1, lag: 0.13 },
    { object: waves[1]!, z: 1.24, lag: 0.17 },
    { object: waves[2]!, z: 1.38, lag: 0.21 },
    { object: tree, z: 1.52, lag: 0.25 },
    { object: pineTree, z: 1.54, lag: 0.28 },
  ];
  return { layers, ground, blossoms, waves };
}

