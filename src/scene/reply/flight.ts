import * as THREE from 'three';
import { bump, clamp01, lerp, smooth, span } from '../../lib/math.ts';
import { BEAT, CUE } from './cues.ts';

/** How far everybody rises: from the meadow to above the clouds. */
export const RISE = 8;
export const GROUND = 0.1;
/** Thickness of the cloud the sheep ride on. */
const CLOUD = 0.32;
/** Top of the clouds up there. */
export const ALOFT = GROUND + CLOUD + RISE;

/** Where the kite waits, and where it stays above the clouds. */
export const WAITING = new THREE.Vector3(0.02, 2.02, 1.0);
export const HIGH = new THREE.Vector3(0.02, ALOFT + 2.5, 0.75);

const smoother = (x: number): number => x * x * x * (x * (x * 6 - 15) + 10);
const rising = (t: number, from: number, to: number): number => smoother(span(t, from, to));

/** The kite leads, the cloud follows it, the camera keeps both in view. */
export const cameraLift = (t: number): number => RISE * rising(t, CUE.lift + 0.1, CUE.arrive + 0.2);
const kiteLift = (t: number): number => rising(t, CUE.lift - 0.25, CUE.arrive);

/** 0 = no cloud yet, 1 = large enough to carry both sheep. */
export function cloudGrown(t: number): number {
  const k = span(t, CUE.gather, CUE.gather + 0.55);
  return k < 1 ? smooth(k) * (1 + 0.28 * Math.sin(k * Math.PI)) : 1;
}

/** Height of the cloud top under the sheep. */
export function rideHeight(t: number, clock: number): number {
  const afloat = bump(t, CUE.lift, CUE.arrive + 0.6) * Math.sin(clock * 5) * 0.03;
  return GROUND + CLOUD * cloudGrown(t) + RISE * rising(t, CUE.lift + 0.12, CUE.arrive + 0.15) + afloat;
}

/** Turning points of its way up as [second, x]. Between them it swings like a pendulum. */
const SWINGS: Array<[number, number]> = [[0.1, 0], [0.55, -0.12], [1.2, 0.4], [2.0, -0.42], [2.75, 0.3], [CUE.arrive + 0.15, 0]];

function swing(t: number): number {
  if (t <= SWINGS[0]![0]) return 0;
  for (let i = 1; i < SWINGS.length; i++) {
    const [t1, x1] = SWINGS[i]!;
    const [t0, x0] = SWINGS[i - 1]!;
    if (t < t1) return lerp(x0, x1, smooth((t - t0) / (t1 - t0)));
  }
  return 0;
}

export interface KitePose {
  position: THREE.Vector3;
  turn: THREE.Quaternion;
  /** 1 = the picture faces the reader, -1 = the letter does. */
  facing: number;
}

/** The kite `t` seconds after the tap; `clock` keeps the wind blowing for as long as anybody looks. */
export function kiteAt(t: number, clock: number): KitePose {
  const k = kiteLift(t);
  const flying = smooth(span(t, 0.3, 0.9));
  const aloft = smooth(span(t, CUE.arrive, CUE.settled));
  const sway = 0.5 + 0.5 * flying + 0.45 * smooth(span(t, CUE.end, CUE.end + 1));
  const position = WAITING.clone().lerp(HIGH, k);
  position.x += swing(t) + Math.sin(clock * 0.83) * 0.028 * sway;
  // The first gust presses it down before it takes off.
  position.y += Math.sin(clock * 1.27) * 0.03 * sway - bump(t, 0.05, 0.5) * 0.12;

  const speed = (swing(t + 0.04) - swing(t - 0.04)) / 0.08;
  const roll = THREE.MathUtils.clamp(-speed * 0.3, -0.42, 0.42) + Math.sin(clock * 0.95 + 0.6) * 0.022 * sway + 0.03 * (1 - flying);
  const pitch = -0.05 + 0.16 * bump(t, 0.5, CUE.arrive + 0.2) + Math.sin(clock * 1.1) * 0.014 * sway;
  const round = smooth(span(t, CUE.turn, CUE.turned));
  const swingBack = Math.sin(Math.max(0, t - CUE.turned) * 6.5) * 0.17 * Math.exp(-Math.max(0, t - CUE.turned) * 2.6);
  const idle = Math.sin(clock * 0.62) * 0.05 * sway - 0.08 * (1 - aloft);
  const yaw = round * Math.PI + swingBack + idle + THREE.MathUtils.clamp(speed * 0.35, -0.4, 0.4);
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'ZXY'));
  return { position, turn, facing: Math.cos(yaw) };
}

/** Beats since the melody began. */
export const beatAt = (t: number): number => (t - CUE.downbeat) / BEAT;

/** How strongly the wind pulls at paper and tails, 0..1. */
export const windAt = (t: number): number => clamp01(0.3 + bump(t, CUE.gust, CUE.arrive + 0.9) * 0.9);
