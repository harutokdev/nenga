import * as THREE from 'three';
import { clamp01, lerp } from '../lib/math.ts';

/** Parts of the screen covered by controls, in CSS pixels. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface View {
  width: number;
  height: number;
  insets: Insets;
}

interface Direction {
  /** Radians to the reader's right of the card's centre line. */
  azimuth: number;
  /** Radians above the horizon. */
  elevation: number;
}

/** Look at a point with a rectangle of this half-size in view. */
export interface AimedShot extends Direction {
  target: [number, number, number];
  halfWidth: number;
  halfHeight: number;
}

/** Back away until all of these points are in view, whatever the shape of the screen. */
interface FittedShot extends Direction {
  points: THREE.Vector3[];
  /** Share of the screen kept free around them. */
  margin: number;
}

export type Shot = AimedShot | FittedShot;
export type KeyShot = Shot & { t: number };

/** [x, y, z, azimuth, elevation, log distance] */
export type Pose = [number, number, number, number, number, number];

const FOV = 30;
const tanHalf = Math.tan(THREE.MathUtils.degToRad(FOV / 2));

function axes(azimuth: number, elevation: number): { back: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3 } {
  const ca = Math.cos(azimuth);
  const sa = Math.sin(azimuth);
  const ce = Math.cos(elevation);
  const se = Math.sin(elevation);
  return {
    back: new THREE.Vector3(sa * ce, se, ca * ce),
    right: new THREE.Vector3(ca, 0, -sa),
    up: new THREE.Vector3(-sa * se, ce, -ca * se),
  };
}

export function resolveShot(shot: Shot, view: View): Pose {
  const freeWidth = Math.max(80, view.width - view.insets.left - view.insets.right);
  const freeHeight = Math.max(80, view.height - view.insets.top - view.insets.bottom);
  const tanX = tanHalf * (freeWidth / view.height);
  const tanY = tanHalf * (freeHeight / view.height);
  if ('target' in shot) {
    const distance = Math.max(shot.halfWidth / tanX, shot.halfHeight / tanY);
    return [...shot.target, shot.azimuth, shot.elevation, Math.log(distance)];
  }
  const { back, right, up } = axes(shot.azimuth, shot.elevation);
  const target = new THREE.Vector3();
  for (const p of shot.points) target.addScaledVector(p, 1 / shot.points.length);
  const d = new THREE.Vector3();
  let distance = 10;
  for (let pass = 0; pass < 12; pass++) {
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of shot.points) {
      d.subVectors(p, target);
      const depth = Math.max(0.5, distance - d.dot(back));
      const u = d.dot(right) / (depth * tanX);
      const v = d.dot(up) / (depth * tanY);
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    target.addScaledVector(right, ((u0 + u1) / 2) * tanX * distance).addScaledVector(up, ((v0 + v1) / 2) * tanY * distance);
    distance *= Math.max((u1 - u0) / 2, (v1 - v0) / 2) / (1 - shot.margin);
  }
  return [target.x, target.y, target.z, shot.azimuth, shot.elevation, Math.log(distance)];
}

/** Smooth path through key shots: cubic Hermite with harmonic tangents, so holds never overshoot. */
export class CameraPath {
  private readonly shots: KeyShot[];
  private poses: Pose[] = [];
  private signature = '';

  constructor(shots: KeyShot[]) {
    this.shots = shots;
  }

  at(t: number, view: View): Pose {
    const { top, right, bottom, left } = view.insets;
    const signature = [view.width, view.height, top, right, bottom, left].map((n) => n.toFixed(1)).join();
    if (signature !== this.signature) {
      this.poses = this.shots.map((s) => resolveShot(s, view));
      this.signature = signature;
    }
    const { shots, poses } = this;
    const last = shots.length - 1;
    if (t <= shots[0]!.t) return poses[0]!;
    if (t >= shots[last]!.t) return poses[last]!;
    let i = 0;
    while (t > shots[i + 1]!.t) i++;
    const t0 = shots[i]!.t;
    const span = shots[i + 1]!.t - t0;
    const k = clamp01((t - t0) / span);
    const slopeOf = (n: number, from: number): number =>
      (poses[from + 1]![n]! - poses[from]![n]!) / (shots[from + 1]!.t - shots[from]!.t);
    const tangent = (a: number, b: number): number => (a * b <= 0 ? 0 : (2 * a * b) / (a + b));
    return poses[i]!.map((a, n) => {
      const b = poses[i + 1]![n]!;
      const slope = slopeOf(n, i);
      const m0 = i > 0 ? tangent(slopeOf(n, i - 1), slope) : 0;
      const m1 = i + 1 < last ? tangent(slope, slopeOf(n, i + 1)) : 0;
      const kk = k * k;
      const kkk = kk * k;
      return (2 * kkk - 3 * kk + 1) * a + (kkk - 2 * kk + k) * span * m0 + (3 * kk - 2 * kkk) * b + (kkk - kk) * span * m1;
    }) as Pose;
  }
}

export const mixPose = (a: Pose, b: Pose, k: number): Pose => a.map((v, i) => lerp(v, b[i]!, k)) as Pose;

/** Put the camera in place; the subject is centred in the part of the screen not covered by controls. */
export function applyPose(camera: THREE.PerspectiveCamera, pose: Pose, view: View, sway: { x: number; y: number }, inFront = 7): void {
  const [x, y, z, azimuth, elevation, logDistance] = pose;
  const distance = Math.exp(logDistance);
  const { back } = axes(azimuth + sway.x, Math.max(0.015, elevation + sway.y));
  camera.fov = FOV;
  camera.position.set(x, y, z).addScaledVector(back, distance);
  camera.lookAt(x, y, z);
  camera.near = Math.max(0.15, distance - inFront);
  camera.far = distance + 30;
  const { top, right, bottom, left } = view.insets;
  camera.setViewOffset(view.width, view.height, (right - left) / 2, (bottom - top) / 2, view.width, view.height);
}
