import * as THREE from 'three';
import { bump, clamp01, easeOut, lerp, smooth, span } from '../../lib/math.ts';
import { nameColumns, type Column } from '../calligraphy.ts';
import { CameraPath, type AimedShot, type Insets } from '../camera.ts';
import { Confetti } from '../flyers.ts';
import { PALETTE } from '../palette.ts';
import { dawn } from '../paper.ts';
import { hopAt, Sheep } from '../sheep.ts';
import { Show, type Names, type NameSpot } from '../show.ts';
import type { StageLook } from '../stage.ts';
import { CUE } from './cues.ts';
import { ALOFT, beatAt, cameraLift, cloudGrown, GROUND, HIGH, RISE, rideHeight, WAITING, windAt } from './flight.ts';
import { HEIGHT, Kite, WIDTH } from './kite.ts';
import { HORIZON, Sky } from './sky.ts';

/** Colour at the upper edge of the screen, for the browser's own bars. */
const UPPER_SKY = '#4b9bdb';
/** A bright day: everything is lit, nothing waits for a sunrise. */
const DAYTIME: StageLook = { ground: HORIZON, night: HORIZON, cardShade: 0, reflection: '#7aa6c4', bounce: '#d9ecf7' };

/** The sheep stand on either side of the kite, then come together on their cloud. */
const RAM = { waiting: -0.76, home: -0.46, z: 1.95, hop: 0.26, length: 0.46 };
const LAMB = { waiting: 0.74, home: 0.5, z: 2.15, hop: 0.36, length: 0.42 };
/** After the end the lamb still hops for joy every now and then. */
const ENCORE = 4.6;

const CLOSE_UPS: Record<NameSpot, AimedShot> = {
  to: { target: [0.08, WAITING.y + 0.1, WAITING.z], azimuth: 0, elevation: 0.05, halfWidth: 0.72, halfHeight: 0.84 },
  from: { target: [-0.06, WAITING.y - 0.42, WAITING.z], azimuth: 0, elevation: 0.05, halfWidth: 0.62, halfHeight: 0.66 },
};

interface Hop {
  hop: number;
  squash: number;
}
const total = (hops: Hop[]): Hop => hops.reduce((sum, h) => ({ hop: sum.hop + h.hop, squash: sum.squash + h.squash }));

/** A kite carries the names up through the clouds, turns round and shows a letter of thanks. */
export class ReplyWorld extends Show {
  readonly moments = CUE;
  protected readonly closeUps = CLOSE_UPS;
  protected readonly homeward = 3.5;
  /** On a small phone the bright ground is seen almost up to the camera. */
  protected override readonly inFront = 16;
  protected readonly samples = [0.01, 1.5, 2.3, CUE.turn, CUE.settled, CUE.end + 1];
  protected readonly path: CameraPath;
  protected readonly ram = new Sheep({ wool: '#ffffff', woolDeep: '#bdb4c6', face: PALETTE.hada, horns: true });
  protected readonly lamb = new Sheep({ wool: '#ffe3df', woolDeep: '#e58e92', face: '#fbe3cc', horns: false });
  private readonly sky = new Sky();
  private readonly kite = new Kite();
  private readonly petals = new Confetti('petal', 74, 3);
  private readonly leaves = new Confetti('leaf', 90, 9);
  private readonly light: { key: number; target: number };
  private readonly hand = new THREE.Vector3();
  private readonly sight = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    super(canvas, DAYTIME);
    dawn.uWave.value = 1000;
    this.ram.root.scale.setScalar(0.86);
    this.lamb.root.scale.setScalar(0.52);
    this.stage.scene.add(this.sky.root, this.sky.ride, this.kite.root, this.kite.loose, this.ram.root, this.lamb.root, this.petals.mesh, this.leaves.mesh);
    const { key } = this.stage;
    this.light = { key: key.position.y, target: key.target.position.y };
    // Seen from the sun the kite and both sheep fit into this, down on the meadow and up there.
    Object.assign(key.shadow.camera, { left: -3.4, right: 3.8, top: 4.2, bottom: -3.4 });
    key.shadow.camera.updateProjectionMatrix();

    const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    const waiting = [v(-1.1, 0.05, 2), v(1.1, 0.05, 2), v(-1.02, 3.3, 1), v(1.02, 3.3, 1)];
    const cloud = ALOFT - RISE;
    const home = [v(-0.98, cloud - 0.05, 2.2), v(0.98, cloud - 0.05, 2.2), v(-0.95, cloud + 3.8, HIGH.z), v(0.95, cloud + 3.8, HIGH.z)];
    this.path = new CameraPath([
      { t: 0, points: waiting, margin: 0.04, azimuth: 0.05, elevation: 0.06 },
      { t: 0.6, points: waiting, margin: 0.07, azimuth: 0.04, elevation: 0.06 },
      { t: 1.5, target: [0.02, 2.25, 1.2], azimuth: -0.12, elevation: 0.03, halfWidth: 1.5, halfHeight: 2.35 },
      { t: 2.5, target: [0.02, 2.2, 1.2], azimuth: 0.1, elevation: 0.05, halfWidth: 1.45, halfHeight: 2.25 },
      { t: CUE.settled, points: home, margin: 0.035, azimuth: 0, elevation: 0.09 },
    ]);
  }

  protected override risen(t: number): number {
    return cameraLift(t);
  }

  writeCover(names: Names): void {
    this.kite.writeNames(names);
  }

  writeMessage({ to, from }: Names): void {
    const at = (t: number): number => (t - CUE.message) / (CUE.seal - CUE.message);
    const line = (CUE.greeting - CUE.message) / 3;
    const wish = CUE.signature - CUE.greeting;
    // Measured from the upper left corner of the letter.
    this.kite.writeLetter((p) => {
      const thanks = { size: 0.232 * p };
      const kind = { size: 0.124 * p };
      const columns: Column[] = [
        { ...thanks, text: '年賀状を', x: 1.313 * p, y: 0.4 * p, from: at(CUE.message), to: at(CUE.message + line) },
        { ...thanks, text: 'ありがとう', x: 1.064 * p, y: 0.46 * p, from: at(CUE.message + line), to: at(CUE.message + line * 2) },
        { ...thanks, text: 'ございます', x: 0.815 * p, y: 0.52 * p, from: at(CUE.message + line * 2), to: at(CUE.message + line * 3) },
        { ...kind, text: '本年もどうぞよろしく', x: 0.61 * p, y: 0.42 * p, from: at(CUE.greeting), to: at(CUE.greeting + wish * 0.56) },
        { ...kind, text: 'お願いいたします', x: 0.472 * p, y: 0.54 * p, from: at(CUE.greeting + wish * 0.56), to: at(CUE.signature) },
      ];
      if (to) columns.unshift(...nameColumns({ text: to, size: 0.15 * p, x: 1.564 * p, y: 0.38 * p, max: 1.45 * p, from: 0, to: 0.02 }, 0.25 * p));
      if (from) columns.push(...nameColumns({ text: from, size: 0.14 * p, x: 0.276 * p, y: (HEIGHT * 0.845 - 0.17) * p, align: 'bottom', max: 1.05 * p, from: at(CUE.signature), to: 0.97 }, 0.2 * p));
      return columns;
    });
    this.kite.seal.stamp('寿');
  }

  update(t: number, clock: number, insets: Insets, sway = { x: 0, y: 0 }): void {
    dawn.uClock.value = clock;
    const height = cameraLift(t);
    const { key } = this.stage;
    key.position.y = this.light.key + height;
    key.target.position.y = this.light.target + height;

    this.sky.pose(t, clock, height);
    this.sky.poseRide(cloudGrown(t), rideHeight(t, clock));
    this.poseAnimals(t, clock);
    this.ram.bell.getWorldPosition(this.hand);
    this.kite.pose(t, clock, this.hand);
    this.poseWriting(t);
    this.poseConfetti(t);
    this.moveCamera(t, insets, sway);
    this.pullFocus(t);
  }

  private poseWriting(t: number): void {
    const { message, seal } = this.kite;
    message.reveal = clamp01((t - CUE.message) / (CUE.seal - CUE.message));
    const stamp = span(t, CUE.seal, CUE.seal + 0.16);
    seal.mesh.visible = stamp > 0;
    seal.mesh.scale.setScalar(1 + (1 - easeOut(stamp)) * 1.2);
    this.kite.stampAt(stamp);
  }

  /** Petals when the kite turns, gold when the letter is sealed. A breeze keeps both off the writing. */
  private poseConfetti(t: number): void {
    const spread = Math.min(2.8, Math.max(1.1, (this.size.width / this.size.height) * 1.7));
    this.petals.update(t - CUE.bloom, spread);
    this.leaves.update(t - CUE.seal, spread * 1.15);
    this.petals.mesh.position.set(0, ALOFT + 0.5, -2.4 * smooth(span(t, CUE.bloom + 0.7, CUE.greeting)));
    this.leaves.mesh.position.set(0, ALOFT + 0.9, -1.9);
  }

  private poseAnimals(t: number, clock: number): void {
    const floor = rideHeight(t, clock);
    for (const sheep of [this.ram, this.lamb]) sheep.root.userData.floor = t <= 0 ? GROUND : floor;
    const bow = smooth(span(t, CUE.bow, CUE.bow + 0.5)) - smooth(span(t, CUE.bowEnd - 0.5, CUE.bowEnd));
    const lambBow = smooth(span(t, CUE.bow + 0.2, CUE.bow + 0.7)) - smooth(span(t, CUE.bowEnd - 0.3, CUE.bowEnd + 0.2));
    // They look up to the kite, then turn to the reader.
    const watching = lerp(0.3, 1, smooth(span(t, 0.1, 0.7))) * (1 - smooth(span(t, CUE.bow - 0.7, CUE.bow))) * 0.62;
    // They rock to the tune while it is written, and go on when it has ended.
    const swing = smooth(span(t, CUE.settled, CUE.settled + 1)) * (1 - bow);
    const beat = beatAt(t) * Math.PI;
    const blinkAt = (offset: number): number => ((clock + offset) % 3.7 < 0.16 ? 1 : 0);
    const encore = t > CUE.end + 0.7 ? (t - CUE.end - 0.7) % ENCORE : -9;

    const ram = total([hopAt(t, RAM.hop, 0.3, RAM.length), hopAt(t, CUE.turn + 0.5, 0.16, 0.5), hopAt(t, CUE.end, 0.17, 0.5), hopAt(clock, this.pokes.ram, 0.2, 0.5)]);
    const lamb = total([hopAt(t, LAMB.hop, 0.42, LAMB.length), hopAt(t, CUE.turn + 0.3, 0.24, 0.44), hopAt(t, CUE.turn + 0.84, 0.2, 0.42), hopAt(t, CUE.end + 0.1, 0.26, 0.46), hopAt(encore, 2.2, 0.2, 0.44), hopAt(clock, this.pokes.lamb, 0.24, 0.44)]);
    const placeOf = ({ waiting, home, hop, length }: typeof RAM): number => lerp(waiting, home, smooth(span(t, hop, hop + length)));
    const { x } = this.kite.root.position;
    this.ram.root.position.set(placeOf(RAM), 0, RAM.z);
    this.lamb.root.position.set(placeOf(LAMB), 0, LAMB.z);
    const towards = (from: number): number => THREE.MathUtils.clamp((x - from) * 0.6, -0.6, 0.6) * watching;
    this.ram.pose({
      open: 1,
      hop: ram.hop,
      squash: ram.squash + Math.sin(clock * 1.7) * 0.05 + Math.abs(Math.sin(beat / 2)) * 0.13 * swing,
      bow: bow - watching,
      blink: bow > 0.3 ? 1 : blinkAt(0),
      tilt: Math.sin(clock * 0.8) * 0.04 * (1 - swing) + Math.sin(beat / 2) * 0.1 * swing,
      turn: 0.14 + towards(RAM.home),
    });
    this.lamb.pose({
      open: 1,
      hop: lamb.hop,
      squash: lamb.squash + Math.sin(clock * 2.1 + 1) * 0.05,
      bow: lambBow - watching * 1.1,
      blink: lambBow > 0.6 ? 1 : blinkAt(1.7),
      tilt: Math.sin(clock * 1.1 + 2) * 0.07 * (1 - swing) - Math.sin(beat / 2) * 0.14 * swing,
      turn: -0.26 + towards(LAMB.home),
    });
  }

  tapSpot(): { x: number; y: number } {
    const p = this.sight.copy(WAITING).project(this.stage.camera);
    return { x: ((p.x + 1) / 2) * this.size.width, y: ((1 - p.y) / 2) * this.size.height };
  }

  skyAt(): string {
    return UPPER_SKY;
  }

  /** The lens stays on the kite and the sheep; the letter is read with almost everything in focus. */
  private pullFocus(t: number): void {
    const { camera } = this.stage;
    this.sight.set(0, this.kite.root.position.y - WIDTH / 3, lerp(this.kite.root.position.z, RAM.z, 0.4));
    const distance = this.sight.sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()));
    const amount = lerp(0.8, 0.5, smooth(span(t, CUE.arrive, CUE.settled))) - 0.15 * bump(t, CUE.lift, CUE.arrive) * windAt(t);
    dawn.uFocus.value.set(distance, 1.2, 3.6, amount);
  }
}
