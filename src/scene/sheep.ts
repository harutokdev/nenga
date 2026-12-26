import * as THREE from 'three';
import { clamp01, spring, TAU } from '../lib/math.ts';
import { Honeycomb } from './honeycomb.ts';
import { PALETTE } from './palette.ts';
import { foil, paper } from './paper.ts';
import { dye, merge, oval, sheet, smoothOutline } from './shapes.ts';

export interface SheepLook {
  wool: THREE.ColorRepresentation;
  woolDeep: THREE.ColorRepresentation;
  face: THREE.ColorRepresentation;
  horns: boolean;
}

export interface SheepPose {
  /** 0 = folded flat inside the card, 1 = standing. */
  open: number;
  /** Height of the hop, in card units. */
  hop?: number;
  /** -1 = stretched, 1 = squashed. */
  squash?: number;
  /** 0 = upright, 1 = a full bow. */
  bow?: number;
  /** 0 = eyes open, 1 = closed. */
  blink?: number;
  /** Sideways tilt of the head, radians. */
  tilt?: number;
  turn?: number;
}

const FACE: Array<[number, number]> = [
  [0, 0.19], [0.1, 0.182], [0.163, 0.118], [0.176, 0.02], [0.152, -0.078], [0.098, -0.16], [0, -0.188],
  [-0.098, -0.16], [-0.152, -0.078], [-0.176, 0.02], [-0.163, 0.118], [-0.1, 0.182],
];

const EAR: Array<[number, number]> = [[0, 0.012], [0.05, 0.047], [0.12, 0.05], [0.178, 0.012], [0.128, -0.036], [0.052, -0.036], [0.004, -0.014]];

function ear(side: 1 | -1, scale: number, z: number): THREE.BufferGeometry {
  const g = sheet(smoothOutline(EAR, 30), { thickness: 0.022, bevel: 0.007, bevelSegments: 2 });
  g.scale(scale, scale, 1);
  g.rotateZ(-0.34);
  if (side < 0) {
    g.rotateY(Math.PI);
    g.translate(0, 0, 0.022);
  }
  g.translate(side * (0.148 + (1 - scale) * 0.02), 0.052 - (1 - scale) * 0.004, z);
  return g;
}

/** A rolled strip of gold paper: the ram's horn. */
function horn(side: 1 | -1): THREE.BufferGeometry {
  const points: THREE.Vector3[] = [];
  const turns = 1.42;
  for (let i = 0; i <= 44; i++) {
    const k = i / 44;
    const a = 2.05 - k * turns * TAU;
    const r = 0.1 * (1 - k) ** 0.8 + 0.012;
    // The curl leans forward and outward, so its tip ends clear of the face.
    points.push(new THREE.Vector3(side * (0.196 + k * 0.034 + Math.cos(a) * r), 0.108 + Math.sin(a) * r, 0.012 + k ** 1.4 * 0.115));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, 88, 1, 12);
  // Taper the tube towards the tip and add the growth rings.
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= 88; i++) {
    curve.getPointAt(i / 88, c);
    const radius = (0.036 - 0.024 * (i / 88)) * (1 + 0.07 * Math.sin(i * 1.4));
    for (let j = 0; j <= 12; j++) {
      const n = i * 13 + j;
      v.fromBufferAttribute(p, n).sub(c).multiplyScalar(radius).add(c);
      p.setXYZ(n, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

function smile(): THREE.BufferGeometry {
  const parts = [-1, 1].map((side) => {
    const arc = new THREE.EllipseCurve(side * 0.021, -0.107, 0.021, 0.018, Math.PI, TAU, false, 0);
    const curve = new THREE.CatmullRomCurve3(arc.getPoints(10).map((p) => new THREE.Vector3(p.x, p.y, 0.083)));
    return new THREE.TubeGeometry(curve, 12, 0.0048, 6);
  });
  return merge(parts);
}

function headGeometry(look: SheepLook): THREE.BufferGeometry {
  const at = (g: THREE.BufferGeometry, z: number, color: THREE.ColorRepresentation): THREE.BufferGeometry => dye(g.translate(0, 0, z), color);
  const inner = '#f3a29a';
  return merge([
    at(sheet(smoothOutline(FACE, 60), { thickness: 0.062, bevel: 0.022, bevelSegments: 5 }), 0, look.face),
    at(sheet(oval(0, -0.1, 0.092, 0.072), { thickness: 0.022, bevel: 0.009, bevelSegments: 3, curveSegments: 24 }), 0.057, '#fff6ea'),
    at(sheet(smoothOutline([[0, -0.092], [0.028, -0.066], [0.02, -0.053], [0, -0.056], [-0.02, -0.053], [-0.028, -0.066]], 24), { thickness: 0.016, bevel: 0.006 }), 0.074, '#de6f6c'),
    at(sheet(oval(0.122, -0.052, 0.031, 0.024), { thickness: 0.006, bevel: 0.002 }), 0.06, '#f59d92'),
    at(sheet(oval(-0.122, -0.052, 0.031, 0.024), { thickness: 0.006, bevel: 0.002 }), 0.06, '#f59d92'),
    at(ear(1, 1, 0), 0.012, look.face),
    at(ear(-1, 1, 0), 0.012, look.face),
    at(ear(1, 0.62, 0), 0.03, inner),
    at(ear(-1, 0.62, 0), 0.03, inner),
    at(smile(), 0, '#7d4138'),
  ]);
}

function legsGeometry(face: THREE.ColorRepresentation): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[-0.17, 0.16], [0.17, 0.16], [-0.16, -0.17], [0.16, -0.17]] as const) {
    parts.push(dye(new THREE.CylinderGeometry(0.046, 0.04, 0.24, 18).translate(x, 0.16, z), face));
    parts.push(dye(new THREE.CylinderGeometry(0.043, 0.047, 0.05, 18).translate(x, 0.025, z), '#5b3a33'));
  }
  return merge(parts);
}

/** A sheep whose wool is a honeycomb paper ball. Its feet stand on y = 0 and it looks towards +z. */
export class Sheep {
  readonly root = new THREE.Group();
  readonly wool: Honeycomb;
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly eyes: THREE.Mesh[] = [];
  private readonly lids: THREE.Mesh[] = [];
  private readonly forelock: Honeycomb;
  /** The bell on the collar; a string can be tied to it. */
  readonly bell = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 18), foil('#f0bd5a', 0.24, 0.2));

  constructor(look: SheepLook) {
    this.wool = new Honeycomb({ radius: [0.43, 0.37, 0.4], color: look.wool, deep: look.woolDeep, sheets: 60, rows: 22 });
    this.wool.mesh.position.y = 0.52;
    this.forelock = new Honeycomb({ radius: [0.13, 0.085, 0.1], color: look.wool, deep: look.woolDeep, sheets: 34, rows: 10 });
    this.forelock.mesh.position.set(0, 0.19, 0.035);

    const skin = paper({ color: '#ffffff', vertexColors: true, relief: 0.3 });
    const headMesh = new THREE.Mesh(headGeometry(look), skin);
    const legs = new THREE.Mesh(legsGeometry(look.face), skin);
    for (const m of [headMesh, legs]) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    this.head.position.set(0, 0.53, 0.37);
    this.head.add(headMesh, this.forelock.mesh);
    if (look.horns) {
      const horns = new THREE.Mesh(merge([horn(1), horn(-1)]), foil('#e7b358', 0.3, 0.2));
      horns.castShadow = true;
      this.head.add(horns);
    }
    this.addEyes();
    this.body.add(this.wool.mesh, legs, this.head, this.collar());
    this.root.add(this.body);
    this.pose({ open: 1 });
  }

  private addEyes(): void {
    const ink = new THREE.MeshStandardMaterial({ color: '#17100e', roughness: 0.18, metalness: 0, envMapIntensity: 1.6 });
    const spark = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const lid = paper({ color: '#5a2f28' });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), ink);
      eye.scale.set(0.0235, 0.031, 0.012);
      eye.position.set(side * 0.083, 0.022, 0.062);
      const glint = new THREE.Mesh(new THREE.CircleGeometry(0.28, 14), spark);
      glint.position.set(0.3, 0.42, 1.02);
      eye.add(glint);
      const arc = new THREE.EllipseCurve(0, 0, 0.03, 0.02, Math.PI * 0.06, Math.PI * 0.94, false, 0);
      const curve = new THREE.CatmullRomCurve3(arc.getPoints(12).map((p) => new THREE.Vector3(p.x, p.y, 0)));
      const closed = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0058, 6), lid);
      closed.position.set(side * 0.083, 0.012, 0.066);
      this.eyes.push(eye);
      this.lids.push(closed);
      this.head.add(eye, closed);
    }
  }

  private collar(): THREE.Group {
    const g = new THREE.Group();
    const cord = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.016, 10, 40, Math.PI), paper({ color: PALETTE.shu, roughness: 0.6 }));
    cord.rotation.set(-0.5, 0, Math.PI);
    const { bell } = this;
    bell.position.set(0, -0.17, 0.085);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.008, 0.02), new THREE.MeshBasicMaterial({ color: '#4a2a12' }));
    slit.position.set(0, -0.187, 0.125);
    for (const m of [cord, bell]) m.castShadow = true;
    g.add(cord, bell, slit);
    g.position.set(0, 0.46, 0.33);
    return g;
  }

  pose({ open, hop = 0, squash = 0, bow = 0, blink = 0, tilt = 0, turn = 0 }: SheepPose): void {
    this.root.visible = open > 0.001;
    if (!this.root.visible) return;
    this.wool.setOpen(clamp01(open));
    this.forelock.setOpen(clamp01(open * 1.2 - 0.2));
    const grown = Math.max(0.02, open);
    this.root.position.y = this.root.userData.floor ?? 0;
    this.body.position.y = hop;
    this.body.scale.set((1 + squash * 0.12) * (0.55 + 0.45 * grown), (1 - squash * 0.16) * grown, (1 + squash * 0.12) * grown);
    this.body.rotation.set(bow * 0.2, turn, 0);
    this.head.rotation.set(bow * 0.62, 0, tilt);
    this.head.position.y = 0.53 - bow * 0.07;
    const shut = blink > 0.5;
    for (const e of this.eyes) {
      e.visible = !shut;
      e.scale.y = 0.031 * (1 - clamp01(blink * 2) * 0.85);
    }
    for (const l of this.lids) l.visible = shut;
  }
}

/** Hop that starts at `at`: crouch, leap, land. Returns height and squash. */
export function hopAt(t: number, at: number, height: number, duration = 0.52): { hop: number; squash: number } {
  const k = (t - at) / duration;
  if (k < -0.3 || k > 2.4) return { hop: 0, squash: 0 };
  if (k < 0) return { hop: 0, squash: Math.sin(((k + 0.3) / 0.3) * Math.PI) * 0.7 };
  if (k < 1) return { hop: 4 * height * k * (1 - k), squash: -0.45 * Math.sin(k * Math.PI) };
  const settle = spring((k - 1) * duration, 3.2, 9);
  return { hop: 0, squash: (1 - settle) * 0.95 * Math.min(1, (k - 1) * 9) };
}
