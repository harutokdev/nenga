import * as THREE from 'three';
import type { Quality } from '../lib/quality.ts';
import { bump, clamp01, easeInOut, easeOut, lerp, smooth, span, spring } from '../lib/math.ts';
import { nameColumns, Writing, type Column } from './calligraphy.ts';
import { applyPose, CameraPath, mixPose, resolveShot, type AimedShot, type Insets, type Pose, type View } from './camera.ts';
import { Card, CARD } from './card.ts';
import { BEAT, CUE } from './cues.ts';
import { Daybreak } from './daybreak.ts';
import { Confetti, Crane, fly, type FlightPath } from './flyers.ts';
import { Honeycomb } from './honeycomb.ts';
import { buildLandscape, type Landscape } from './landscape.ts';
import { KNOT_CENTER, Mizuhiki } from './mizuhiki.ts';
import { PALETTE } from './palette.ts';
import { dawn, foil, paper } from './paper.ts';
import { hopAt, Sheep } from './sheep.ts';
import { roundedRect, sheet } from './shapes.ts';
import { Stage } from './stage.ts';

export interface Names {
  /** Already carries its honorific, e.g. "ゆきこさん". */
  to: string;
  from: string;
}

/** Top of Mt. Fuji on its sheet. */
const SUMMIT = new THREE.Vector3(0, 1.26, 0.86);

/** Centre of the closed card, standing upright before it is opened. */
const COVER_CENTER = new THREE.Vector3(0, CARD.height / 2 + 0.06, 1.33);
const CLOSE_UP: Record<'to' | 'from', AimedShot> = {
  to: { target: [0, COVER_CENTER.y + 0.9, COVER_CENTER.z], azimuth: 0, elevation: 0.04, halfWidth: 0.7, halfHeight: 0.8 },
  from: { target: [0, COVER_CENTER.y - 1.0, COVER_CENTER.z], azimuth: 0, elevation: 0.1, halfWidth: 0.7, halfHeight: 0.78 },
};

/** From this free height on, the letters are large enough and the camera leans in less. */
const ROOMY_HEIGHT = 420;
const MOST_ROOM = 1.75;

function closeUp(spot: 'to' | 'from', view: View): Pose {
  const free = view.height - view.insets.top - view.insets.bottom;
  const room = Math.min(MOST_ROOM, Math.max(1, free / ROOMY_HEIGHT));
  const shot = CLOSE_UP[spot];
  return resolveShot({ ...shot, halfWidth: shot.halfWidth * room, halfHeight: shot.halfHeight * room }, view);
}

const COVER_SCALE = 420;
const PAGE_SCALE = 620;

export class World {
  readonly stage: Stage;
  private readonly card: Card;
  private readonly land: Landscape;
  private readonly sun: Honeycomb;
  private readonly ram: Sheep;
  private readonly lamb: Sheep;
  private readonly knot = new Mizuhiki();
  private readonly cranes: Array<{ crane: Crane; path: FlightPath; curve: THREE.CatmullRomCurve3 }> = [];
  private readonly petals = new Confetti('petal', 74, 3);
  private readonly leaves = new Confetti('leaf', 90, 9);
  private readonly label = new Writing(0.5, 1.32, COVER_SCALE, PALETTE.sumi, 1);
  private readonly signature = new Writing(0.4, 0.88, COVER_SCALE, '#fff2d6', 1);
  private readonly message = new Writing(2.14, 1.6, PAGE_SCALE, PALETTE.sumi);
  private readonly daybreak = new Daybreak();
  private readonly seal = new Writing(0.2, 0.2, 640, '#cf2410');
  private readonly path: CameraPath;
  private size = { width: 1, height: 1 };
  private quality: Quality = { pixelRatio: 1, lens: true };
  private readonly lean = { to: 0, from: 0 };
  private readonly pokes = { ram: -9, lamb: -9 };
  private readonly ray = new THREE.Raycaster();
  /** Which name is being typed. */
  attention: 'to' | 'from' | null = null;
  private readonly focus = new THREE.Vector3();
  private readonly sight = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.stage = new Stage(canvas);
    this.land = buildLandscape();
    this.sun = new Honeycomb({ radius: [0.42, 0.42, 0.42], color: '#fb3a14', deep: '#7c0b05', sheets: 72, rows: 28, emissive: '#2a0500', nightLift: 0.85, glowShare: 0.25 });
    this.ram = new Sheep({ wool: '#ffffff', woolDeep: '#bdb4c6', face: PALETTE.hada, horns: true });
    this.lamb = new Sheep({ wool: '#ffe3df', woolDeep: '#e58e92', face: '#fbe3cc', horns: false });
    this.ram.root.position.set(-0.23, 0, 2.08);
    this.ram.root.userData.floor = 0.118;
    this.ram.root.scale.setScalar(0.9);
    this.lamb.root.position.set(0.45, 0, 2.3);
    this.lamb.root.userData.floor = 0.105;
    this.lamb.root.scale.setScalar(0.54);

    this.card = new Card(this.land.layers, this.land.ground);
    this.card.root.add(this.sun.mesh, this.ram.root, this.lamb.root);
    this.dressCover();
    this.message.mesh.position.set(0, 2.63, 0.006);
    this.card.page.add(this.message.mesh, this.seal.mesh);
    this.addCranes();
    this.stage.scene.add(this.card.root, this.petals.mesh, this.leaves.mesh, this.daybreak.root);
    const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    const closed = [v(-1.13, 0.06, 1.3), v(1.13, 0.06, 1.3), v(-1.13, 3.56, 1.3), v(1.13, 3.56, 1.3)];
    const opened = [v(-1.13, 3.5, 0), v(1.13, 3.5, 0), v(-1.13, 0, 2.72), v(1.13, 0, 2.72)];
    this.path = new CameraPath([
      { t: 0, points: closed, margin: 0.12, azimuth: 0, elevation: 0.05 },
      { t: 1.0, points: closed, margin: 0.14, azimuth: 0, elevation: 0.07 },
      { t: 2.9, points: opened, margin: 0.05, azimuth: 0.1, elevation: 0.27 },
      { t: 4.6, target: [0, 1.0, 0.9], azimuth: 0.04, elevation: 0.12, halfWidth: 0.92, halfHeight: 1.1 },
      { t: 6.3, target: [0, 1.08, 1.0], azimuth: -0.06, elevation: 0.1, halfWidth: 0.88, halfHeight: 1.42 },
      { t: 8.1, target: [0.05, 0.62, 1.7], azimuth: -0.18, elevation: 0.17, halfWidth: 0.78, halfHeight: 0.88 },
      { t: CUE.settled, points: opened, margin: 0.045, azimuth: 0, elevation: 0.2 },
    ]);
  }

  private dressCover(): void {
    const strip = new THREE.Group();
    const w = 0.52;
    const h = 1.34;
    const edge = new THREE.Mesh(sheet(roundedRect(-w / 2 - 0.012, -h / 2 - 0.012, w + 0.024, h + 0.024, 0.012), { thickness: 0.008, bevel: 0.002 }), foil(PALETTE.kin, 0.3, 1));
    const face = new THREE.Mesh(sheet(roundedRect(-w / 2, -h / 2, w, h, 0.008), { thickness: 0.012, bevel: 0.003 }), paper({ color: '#fffdf6', nightLift: 1 }));
    face.position.z = 0.006;
    this.label.mesh.position.z = 0.0195;
    for (const m of [edge, face]) m.castShadow = m.receiveShadow = true;
    strip.add(edge, face, this.label.mesh);
    strip.position.set(0, 0.935, 0.001);
    this.signature.mesh.position.set(0, -1.185, 0.004);
    this.card.cover.add(strip, this.signature.mesh, this.knot.root);
  }

  private addCranes(): void {
    const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    const flights: Array<[string, string, FlightPath]> = [
      ['#ffffff', '#e2432b', { points: [v(0.3, 0.3, 2.7), v(0.9, 1.0, 3.0), v(0.5, 1.9, 2.4), v(-0.8, 1.9, 1.6), v(-1.12, 1.5, 1.15)], start: CUE.cranes, duration: 4.4, scale: 0.46, phase: 0 }],
      ['#fff3da', '#e8b34e', { points: [v(-0.4, 0.3, 2.6), v(-1.0, 1.0, 2.7), v(-0.4, 2.0, 2.0), v(0.6, 2.1, 1.3), v(1.14, 1.8, 0.95)], start: CUE.cranes + 0.45, duration: 4.4, scale: 0.4, phase: 2 }],
      ['#ffffff', '#ef8a94', { points: [v(0, 0.3, 2.6), v(0.2, 1.2, 3.1), v(-0.5, 2.0, 2.2), v(-1.0, 2.9, 1.2), v(-1.2, 3.4, 0.5)], start: CUE.cranes + 0.8, duration: 4.8, scale: 0.32, phase: 4 }],
    ];
    for (const [base, tip, path] of flights) {
      const crane = new Crane(base, tip);
      this.cranes.push({ crane, path, curve: new THREE.CatmullRomCurve3(path.points) });
      this.stage.scene.add(crane.root);
    }
  }

  /** Names on the closed card. Cheap enough to follow every keystroke. */
  writeCover({ to, from }: Names): void {
    const c = COVER_SCALE;
    this.label.write(nameColumns({ text: to ? `${to}へ` : '謹賀新年', size: 0.225 * c, x: 0.25 * c, y: 0.66 * c, align: 'center', max: 1.22 * c, tracking: 1.05 }, 0.42 * c));
    this.signature.write(from ? nameColumns({ text: from, size: 0.175 * c, x: 0.2 * c, y: 0.44 * c, align: 'center', max: 0.82 * c, tracking: 1.06 }, 0.36 * c) : []);
  }

  /** The greeting inside. */
  writeMessage({ to, from }: Names): void {
    const p = PAGE_SCALE;
    const at = (t: number): number => (t - CUE.message) / (CUE.seal - CUE.message);
    const line = BEAT * 1.5;
    const wish = CUE.signature - CUE.greeting;
    const columns: Column[] = [
      { text: 'あけまして', size: 0.276 * p, x: 1.61 * p, y: 0.02 * p, from: at(CUE.message), to: at(CUE.message + line) },
      { text: 'おめでとう', size: 0.276 * p, x: 1.295 * p, y: 0.06 * p, from: at(CUE.message + line), to: at(CUE.message + line * 2) },
      { text: 'ございます', size: 0.276 * p, x: 0.98 * p, y: 0.1 * p, from: at(CUE.message + line * 2), to: at(CUE.message + line * 3) },
      { text: '本年も', size: 0.15 * p, x: 0.725 * p, y: 0.05 * p, from: at(CUE.greeting), to: at(CUE.greeting + wish * 0.2) },
      { text: 'どうぞよろしく', size: 0.15 * p, x: 0.545 * p, y: 0.09 * p, from: at(CUE.greeting + wish * 0.2), to: at(CUE.greeting + wish * 0.58) },
      { text: 'お願いいたします', size: 0.15 * p, x: 0.365 * p, y: 0.13 * p, from: at(CUE.greeting + wish * 0.58), to: at(CUE.signature) },
    ];
    if (to) columns.unshift(...nameColumns({ text: to, size: 0.178 * p, x: 1.95 * p, y: 0.03 * p, max: 1.5 * p, from: 0, to: 0.02 }, 0.28 * p));
    if (from) columns.push(...nameColumns({ text: from, size: 0.178 * p, x: 0.135 * p, y: 1.31 * p, align: 'bottom', max: 1.2 * p, from: at(CUE.signature), to: 0.97 }, 0.24 * p));
    this.message.write(columns);
    this.seal.stamp('未');
  }

  resize(width: number, height: number, quality: Quality): void {
    this.size = { width, height };
    this.quality = quality;
    this.stage.resize(width, height, quality);
  }

  /** Put everything where it belongs `t` seconds after the tap; t <= 0 is the closed card. */
  update(t: number, clock: number, insets: Insets, sway = { x: 0, y: 0 }): void {
    dawn.uClock.value = clock;
    this.poseCard(t, clock);
    this.poseDawn(t);
    this.poseAnimals(t, clock);
    for (const { crane, path, curve } of this.cranes) fly(crane, path, curve, t);
    // On a wide screen the petals fill the sides as well.
    const spread = Math.min(2.8, Math.max(1, (this.size.width / this.size.height) * 1.55));
    this.petals.update(t - CUE.bloom, spread);
    this.leaves.update(t - CUE.daybreak - 0.4, spread);
    this.land.blossoms.setBloom(easeOut(span(t, CUE.bloom, CUE.bloomed)));
    this.land.waves.forEach((w, i) => {
      const base = i === 1 ? 0.125 : 0;
      w.position.x = base + Math.sin(clock * (0.7 + i * 0.13) + i * 1.9) * 0.034;
      w.position.y = Math.sin(clock * (0.9 + i * 0.1) + i) * 0.008;
    });
    this.message.reveal = clamp01((t - CUE.message) / (CUE.seal - CUE.message));
    const stamp = span(t, CUE.seal, CUE.seal + 0.16);
    this.seal.mesh.visible = stamp > 0;
    this.seal.mesh.position.set(-0.945, 1.99, 0.007 + (1 - stamp) * 0.2);
    this.seal.mesh.scale.setScalar(1 + (1 - easeOut(stamp)) * 1.2);

    const view = { ...this.size, insets: this.roomFor(insets, t) };
    let pose = this.path.at(t, view);
    if (t <= 0) {
      // Before the tap the camera leans in to whichever name is being written.
      for (const spot of ['to', 'from'] as const) {
        this.lean[spot] += ((this.attention === spot ? 1 : 0) - this.lean[spot]) * 0.12;
        if (this.lean[spot] > 0.002) pose = mixPose(pose, closeUp(spot, view), smooth(this.lean[spot]));
      }
    }
    applyPose(this.stage.camera, pose, view, sway);
    this.pullFocus(t);
  }

  /** The journey fills the whole screen; room for the buttons is only made as the camera settles. */
  private roomFor({ top, right, bottom, left }: Insets, t: number): Insets {
    const k = 1 - smooth(span(t, 0, 1.6)) * (1 - smooth(span(t, 7.6, CUE.settled)));
    return { top: top * k, right: right * k, bottom: bottom * k, left: left * k };
  }

  private poseCard(t: number, clock: number): void {
    const openness = (lag: number): number => {
      const x = span(t - lag, CUE.open, CUE.opened);
      const swing = spring(t - lag - CUE.opened + 0.25, 1.5, 4.2) - 1;
      return easeInOut(x) + (t - lag > CUE.opened - 0.25 ? swing * 0.018 : 0);
    };
    this.card.pose(openness);
    this.knot.pull(span(t, CUE.untie, CUE.untied));
    const k = easeInOut(span(t, CUE.open - 0.1, CUE.opened));
    const pitch = (1 - k) * (Math.PI / 2);
    const idle = 1 - smooth(span(t, 0, 0.8));
    const root = this.card.root;
    root.rotation.set(pitch + Math.sin(clock * 0.8) * 0.02 * idle, 0, Math.sin(clock * 0.6) * 0.012 * idle);
    root.position.set(0, CARD.height * Math.sin(pitch) + (1 - k) * 0.06 + Math.sin(clock * 0.9) * 0.02 * idle, lerp(0, 1.3, 1 - k));
  }

  private poseDawn(t: number): void {
    const rise = easeInOut(span(t, CUE.sunrise, CUE.sunUp));
    this.sun.mesh.visible = t > CUE.sunrise - 0.05;
    this.sun.mesh.position.set(0, lerp(0.4, 1.5, rise), 0.4);
    // It climbs folded, hidden by the mountain, and fans open once it has cleared the summit.
    const fan = spring(t - CUE.flash - 0.05, 0.62, 3.6);
    this.sun.setOpen(0.05 + 0.95 * Math.min(1, fan));
    dawn.uWaveOrigin.value.copy(this.sun.mesh.position);
    const wave = span(t, CUE.daybreak, CUE.day);
    dawn.uWave.value = wave * wave * 17;
    dawn.uRing.value = bump(t, CUE.daybreak, CUE.day + 0.3) * 1.5;
    this.daybreak.update(t, SUMMIT, { sunrise: CUE.sunrise, flash: CUE.flash });
    dawn.uSunGlow.value = 0.95 * smooth(span(t, CUE.sunrise, CUE.daybreak + 0.3)) * lerp(1, 0.28, span(t, CUE.daybreak + 0.5, CUE.day));
  }

  private poseAnimals(t: number, clock: number): void {
    const bow = smooth(span(t, CUE.bow, CUE.bow + 0.5)) - smooth(span(t, CUE.bowEnd - 0.5, CUE.bowEnd));
    // While the second phrase plays they sway along, one side per beat.
    const swing = smooth(span(t, CUE.seal, CUE.seal + 0.6)) * (1 - smooth(span(t, CUE.outro - 1, CUE.outro)));
    const beat = ((t - CUE.downbeat) / BEAT) * Math.PI;
    const blinkAt = (offset: number): number => {
      const c = (clock + offset) % 3.7;
      return c < 0.16 ? 1 : 0;
    };
    const pop = (at: number): number => spring(t - at, 1.7, 5.4);
    const ramHop = hopAt(t, CUE.ramHop, 0.2, BEAT);
    const lambHop = [hopAt(t, CUE.lambHop, 0.24, 0.46), hopAt(t, CUE.lambHopAgain, 0.2, 0.44)];
    const poked = { ram: hopAt(clock, this.pokes.ram, 0.2, 0.5), lamb: hopAt(clock, this.pokes.lamb, 0.24, 0.44) };
    this.ram.pose({
      open: Math.min(1.06, pop(CUE.sheep)),
      hop: ramHop.hop + poked.ram.hop,
      squash: ramHop.squash + poked.ram.squash + Math.sin(clock * 1.7) * 0.05 * (1 - swing) + Math.abs(Math.sin(beat / 2 + Math.PI / 4)) * 0.16 * swing,
      bow,
      blink: bow > 0.3 ? 1 : blinkAt(0),
      tilt: Math.sin(clock * 0.8) * 0.045 * (1 - swing) + Math.sin(beat / 2) * 0.13 * swing,
      turn: 0.16,
    });
    this.lamb.pose({
      open: Math.min(1.06, pop(CUE.lamb)),
      hop: lambHop[0]!.hop + lambHop[1]!.hop + poked.lamb.hop,
      squash: lambHop[0]!.squash + lambHop[1]!.squash + poked.lamb.squash + Math.sin(clock * 2.1 + 1) * 0.05,
      bow: smooth(span(t, CUE.bow + 0.2, CUE.bow + 0.7)) - smooth(span(t, CUE.bowEnd - 0.3, CUE.bowEnd + 0.2)),
      blink: bow > 0.6 ? 1 : blinkAt(1.7),
      tilt: Math.sin(clock * 1.1 + 2) * 0.07 * (1 - swing) - Math.sin(beat / 2) * 0.17 * swing,
      turn: -0.3,
    });
  }

  /** Where the knot is on screen, in CSS pixels. */
  knotOnScreen(): { x: number; y: number } {
    const p = this.sight.copy(COVER_CENTER).add(KNOT_CENTER).project(this.stage.camera);
    return { x: ((p.x + 1) / 2) * this.size.width, y: ((1 - p.y) / 2) * this.size.height };
  }

  /** Tapping a sheep makes it hop. Returns the one that was hit. */
  poke(x: number, y: number, clock: number): 'ram' | 'lamb' | null {
    this.ray.setFromCamera(new THREE.Vector2((x / this.size.width) * 2 - 1, 1 - (y / this.size.height) * 2), this.stage.camera);
    const near = (sheep: Sheep): number => this.ray.ray.distanceToPoint(sheep.wool.mesh.getWorldPosition(this.focus)) / sheep.root.scale.x;
    const [ram, lamb] = [near(this.ram), near(this.lamb)];
    const hit = Math.min(ram, lamb) > 0.5 ? null : lamb < ram ? 'lamb' : 'ram';
    if (hit) this.pokes[hit] = clock + 0.06;
    return hit;
  }

  /** Draw a few moments once at postage-stamp size, so nothing has to be compiled mid-show. */
  warmUp(): void {
    const { quality } = this;
    const { width, height } = this.size;
    const none = { top: 0, right: 0, bottom: 0, left: 0 };
    this.resize(64, 112, { pixelRatio: 1, lens: true });
    for (const t of [CUE.opened, CUE.flash, CUE.ramHop, CUE.end]) {
      this.update(t, 0, none);
      this.render();
    }
    this.resize(width, height, quality);
    this.stage.catchUp();
  }

  /** For phones that already struggle with the closed card: they may need the simplest picture during the show. */
  expectLowQuality(): void {
    this.stage.prepareWithoutLens();
  }

  /** Focus rides from the mountain to the sheep and opens up for the reading distance at the end. */
  private pullFocus(t: number): void {
    const near = smooth(span(t, 6.4, 7.4));
    this.focus.set(0, lerp(1.1, 0.6, near), lerp(0.85, 2.45, near));
    const distance = this.focus.sub(this.stage.camera.position).dot(this.stage.camera.getWorldDirection(this.sight));
    const amount = smooth(span(t, CUE.opened, CUE.sunrise + 0.8)) * (1 - smooth(span(t, 8.7, CUE.settled - 0.2)));
    dawn.uFocus.value.set(distance, lerp(0.35, 0.45, near), lerp(2.3, 2.9, near), amount);
  }

  render(): void {
    this.stage.render(dawn.uFocus.value.w, dawn.uClock.value);
  }
}
