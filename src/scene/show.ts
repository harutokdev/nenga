import * as THREE from 'three';
import { smooth, span } from '../lib/math.ts';
import type { Quality } from '../lib/quality.ts';
import { applyPose, mixPose, resolveShot, type AimedShot, type CameraPath, type Insets, type Pose, type View } from './camera.ts';
import { dawn } from './paper.ts';
import type { Sheep } from './sheep.ts';
import { Stage, type StageLook } from './stage.ts';

export interface Names {
  /** Already carries its honorific, e.g. "ゆきこさん". */
  to: string;
  from: string;
}

/** The moments of a card that others need to know, in seconds after the tap. */
export interface Moments {
  /** The camera has arrived and everything stands in its place; the writing begins. */
  settled: number;
  /** The greeting is complete. */
  end: number;
  /** The music has faded away. */
  outro: number;
}

export type NameSpot = 'to' | 'from';

/** From this free height on, the letters are large enough and the camera leans in less. */
const ROOMY_HEIGHT = 420;
const MOST_ROOM = 1.75;
const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** One animated card: a stage, what stands on it, and how it moves. The picture is a pure function of time. */
export abstract class Show {
  readonly stage: Stage;
  abstract readonly moments: Moments;
  /** Which name is being typed. */
  attention: NameSpot | null = null;
  protected size = { width: 1, height: 1 };
  private quality: Quality = { pixelRatio: 1, lens: true };
  private readonly lean: Record<NameSpot, number> = { to: 0, from: 0 };

  constructor(canvas: HTMLCanvasElement, look?: StageLook) {
    this.stage = new Stage(canvas, look);
  }

  /** Names on the closed card. Cheap enough to follow every keystroke. */
  abstract writeCover(names: Names): void;
  /** The greeting inside. */
  abstract writeMessage(names: Names): void;
  /** Put everything where it belongs `t` seconds after the tap; t <= 0 is the closed card. */
  abstract update(t: number, clock: number, insets: Insets, sway?: { x: number; y: number }): void;
  /** Where to tap, in CSS pixels. */
  abstract tapSpot(): { x: number; y: number };
  /** Colour of the browser's own bars. */
  abstract skyAt(t: number): string;

  protected abstract readonly ram: Sheep;
  protected abstract readonly lamb: Sheep;
  /** When each of them was last tapped. */
  protected readonly pokes = { ram: -9, lamb: -9 };
  private readonly ray = new THREE.Raycaster();
  /** The camera's way through the show. */
  protected abstract readonly path: CameraPath;
  /** Before the tap the camera leans in to whichever name is being written. */
  protected abstract readonly closeUps: Record<NameSpot, AimedShot>;
  /** The journey fills the whole screen; from here on room is made for the buttons. */
  protected abstract readonly homeward: number;
  /** How far in front of the aimed point things can still be seen. */
  protected readonly inFront: number = 7;
  /** How far the whole journey has risen above the ground; the shots of `path` are measured from here. */
  protected risen(_t: number): number {
    return 0;
  }
  /** Moments that between them show everything there is. */
  protected abstract readonly samples: number[];

  /** Tapping a sheep makes it hop. Returns the one that was hit. */
  poke(x: number, y: number, clock: number): 'ram' | 'lamb' | null {
    this.ray.setFromCamera(new THREE.Vector2((x / this.size.width) * 2 - 1, 1 - (y / this.size.height) * 2), this.stage.camera);
    const near = (sheep: Sheep): number => this.ray.ray.distanceToPoint(sheep.wool.mesh.getWorldPosition(new THREE.Vector3())) / sheep.root.scale.x;
    const [ram, lamb] = [near(this.ram), near(this.lamb)];
    const hit = Math.min(ram, lamb) > 0.5 ? null : lamb < ram ? 'lamb' : 'ram';
    if (hit) this.pokes[hit] = clock + 0.06;
    return hit;
  }

  resize(width: number, height: number, quality: Quality): void {
    this.size = { width, height };
    this.quality = quality;
    this.stage.resize(width, height, quality);
  }

  render(): void {
    this.stage.render(dawn.uFocus.value.w, dawn.uClock.value);
  }

  /** Draw a few moments once at postage-stamp size, so nothing has to be compiled mid-show. */
  warmUp(): void {
    const { quality } = this;
    const { width, height } = this.size;
    this.resize(64, 112, { pixelRatio: 1, lens: true });
    for (const t of this.samples) {
      this.update(t, 0, NO_INSETS);
      this.render();
    }
    this.resize(width, height, quality);
    this.stage.catchUp();
  }

  /** For phones that already struggle with the closed card: they may need the simplest picture during the show. */
  expectLowQuality(): void {
    this.stage.prepareWithoutLens();
  }

  protected moveCamera(t: number, insets: Insets, sway: { x: number; y: number }): void {
    const view: View = { ...this.size, insets: this.roomFor(insets, t) };
    const [x, y, ...rest] = this.path.at(t, view);
    let pose: Pose = [x, y + this.risen(t), ...rest];
    if (t <= 0) {
      for (const spot of ['to', 'from'] as const) {
        this.lean[spot] += ((this.attention === spot ? 1 : 0) - this.lean[spot]) * 0.12;
        if (this.lean[spot] > 0.002) pose = mixPose(pose, this.closeUp(spot, view), smooth(this.lean[spot]));
      }
    }
    applyPose(this.stage.camera, pose, view, sway, this.inFront);
  }

  private closeUp(spot: NameSpot, view: View): Pose {
    const free = view.height - view.insets.top - view.insets.bottom;
    const room = Math.min(MOST_ROOM, Math.max(1, free / ROOMY_HEIGHT));
    const shot = this.closeUps[spot];
    return resolveShot({ ...shot, halfWidth: shot.halfWidth * room, halfHeight: shot.halfHeight * room }, view);
  }

  private roomFor({ top, right, bottom, left }: Insets, t: number): Insets {
    const k = 1 - smooth(span(t, 0, 1.6)) * (1 - smooth(span(t, this.homeward, this.moments.settled)));
    return { top: top * k, right: right * k, bottom: bottom * k, left: left * k };
  }
}
