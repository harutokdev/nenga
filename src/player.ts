import { qualityFor, QualityGovernor } from './lib/quality.ts';
import type { Soundtrack } from './lib/soundtrack.ts';
import type { Insets } from './scene/camera.ts';
import type { Show } from './scene/show.ts';

const CLOSED = -1;
/** Seconds of full frame rate after loading, enough to notice a slow phone before the show. */
const WARM_SECONDS = 3.5;
const MAX_STEP = 0.25;
/** Further apart than this, picture and music jump together instead of catching up gently. */
const LOST = 0.6;
const DRAG_LIMIT = { x: 0.55, y: 0.16 };

const clamp = (v: number, limit: number): number => Math.min(limit, Math.max(-limit, v));

interface Drag {
  id: number;
  x: number;
  y: number;
  moved: number;
}

/** Runs the clock, keeps picture and music together, and lets the reader look around. */
export class Player {
  /** Called once when the greeting is complete. */
  onEnd: () => void = () => undefined;
  /** Called for a tap on the card that was not a drag. */
  onTap: (x: number, y: number) => void = () => undefined;
  insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  private readonly show: Show;
  private readonly soundtrack: Soundtrack;
  private readonly canvas: HTMLCanvasElement;
  private governor: QualityGovernor | null = new QualityGovernor();
  private level = 0;
  private shown: Insets | null = null;
  private t = CLOSED;
  private clock = 0;
  private last = 0;
  private skip = false;
  private frozen = false;
  private ended = false;
  private drag: Drag | null = null;
  private readonly look = { x: 0, y: 0 };
  private readonly aim = { x: 0, y: 0 };
  private tilt: { x: number; y: number } | null = null;

  constructor(show: Show, soundtrack: Soundtrack, canvas: HTMLCanvasElement) {
    this.show = show;
    this.soundtrack = soundtrack;
    this.canvas = canvas;
    this.listen();
    this.resize();
  }

  start(): void {
    this.last = performance.now();
    this.draw(0);
    requestAnimationFrame(this.frame);
  }

  /** Open the card. `from` skips the camera journey for people who asked for less motion. */
  play(from = 0): void {
    this.t = Math.max(0.0001, from);
    this.ended = false;
    void this.soundtrack.play(() => this.t);
  }

  /** The card as it stands when everything is over, for a reader who comes back to it. */
  rest(): void {
    this.t = this.show.moments.outro;
    this.ended = true;
  }

  close(): void {
    this.t = CLOSED;
    this.ended = false;
    this.soundtrack.stop();
  }

  get closed(): boolean {
    return this.t === CLOSED;
  }

  get time(): number {
    return this.clock;
  }

  /** Colour for the browser's own bars. */
  get sky(): string {
    return this.show.skyAt(this.t);
  }

  /** Always draw at full resolution, however slowly; used for stills and tests. */
  keepSharp(): void {
    this.governor = null;
    this.level = 0;
    this.resize();
  }

  /** Show one exact moment; used for stills and tests. */
  freeze(t: number, clock = t): void {
    this.frozen = true;
    this.t = t;
    this.clock = clock;
    this.shown = { ...this.insets };
    this.show.update(t, clock, this.shown, { x: 0, y: 0 });
    this.show.render();
  }

  private readonly frame = (now: number): void => {
    if (this.frozen) return;
    requestAnimationFrame(this.frame);
    const elapsed = (now - this.last) / 1000;
    const calm = (this.closed && this.clock > WARM_SECONDS) || this.t > this.show.moments.outro;
    this.skip = calm && !this.skip && this.show.attention === null && !this.drag;
    if (this.skip) return;
    this.last = now;
    if (!calm) {
      const level = this.governor?.frame(elapsed) ?? null;
      if (level !== null) {
        this.level = level;
        this.resize();
        if (this.closed) this.show.expectLowQuality();
      }
    }
    this.draw(Math.min(MAX_STEP, elapsed));
  };

  private draw(step: number): void {
    this.clock += step;
    if (!this.closed) {
      this.t += step;
      this.followMusic(step);
      if (!this.ended && this.t >= this.show.moments.end) {
        this.ended = true;
        this.onEnd();
      }
    }
    this.settleInsets(step);
    this.settleLook(step);
    this.show.update(this.t, this.clock, this.shown ?? this.insets, this.look);
    this.show.render();
  }

  /** The ear notices drift before the eye does, so the picture follows the music. It never runs backwards, though. */
  private followMusic(step: number): void {
    const heard = this.soundtrack.position();
    if (heard === null) return;
    const behind = heard - this.t;
    if (behind > LOST) this.t = heard;
    // The sound was held up, for example by a call: it joins in again where the picture is now.
    else if (behind < -LOST) void this.soundtrack.play(() => this.t);
    else this.t += Math.max(behind * 0.15, -step * 0.8);
  }

  private settleInsets(step: number): void {
    const { insets } = this;
    if (!this.shown) {
      this.shown = { ...insets };
      return;
    }
    const k = 1 - Math.exp(-step * 7);
    const { shown } = this;
    const near = (a: number, b: number): number => (Math.abs(b - a) < 0.3 ? b : a + (b - a) * k);
    this.shown = {
      top: near(shown.top, insets.top),
      right: near(shown.right, insets.right),
      bottom: near(shown.bottom, insets.bottom),
      left: near(shown.left, insets.left),
    };
  }

  private settleLook(step: number): void {
    // During the journey the camera is already moving, so the reader only nudges it.
    const freedom = this.closed || this.ended ? 1 : 0.35;
    const drift = this.ended ? Math.sin(this.clock * 0.42) * 0.05 : 0;
    const k = 1 - Math.exp(-step * 5);
    this.look.x += ((this.aim.x + (this.tilt?.x ?? 0)) * freedom + drift - this.look.x) * k;
    this.look.y += ((this.aim.y + (this.tilt?.y ?? 0)) * freedom - this.look.y) * k;
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (width > 0 && height > 0) this.show.resize(width, height, qualityFor(width, height, devicePixelRatio, this.level));
  }

  private listen(): void {
    const { canvas } = this;
    new ResizeObserver(() => {
      this.resize();
      // Redraw at once: a resized canvas is blank until the next frame.
      if (this.last > 0) this.draw(0);
    }).observe(canvas);

    canvas.addEventListener('pointerdown', (e) => {
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.drag?.id === e.pointerId) {
        const dx = e.clientX - this.drag.x;
        const dy = e.clientY - this.drag.y;
        this.drag = { ...this.drag, x: e.clientX, y: e.clientY, moved: this.drag.moved + Math.abs(dx) + Math.abs(dy) };
        this.aim.x = clamp(this.aim.x - dx * 0.0042, DRAG_LIMIT.x);
        this.aim.y = clamp(this.aim.y + dy * 0.0024, DRAG_LIMIT.y);
      } else if (e.pointerType === 'mouse') {
        this.aim.x = (e.clientX / canvas.clientWidth - 0.5) * 0.26;
        this.aim.y = (e.clientY / canvas.clientHeight - 0.5) * 0.1;
      }
    });
    const release = (e: PointerEvent): void => {
      if (this.drag?.id !== e.pointerId) return;
      const { moved } = this.drag;
      this.drag = null;
      if (e.pointerType !== 'mouse') this.aim.x = this.aim.y = 0;
      if (e.type === 'pointerup' && moved < 12) this.onTap(e.clientX, e.clientY);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);

    // iPhones ask a question before sharing their tilt; that would only get in the way here.
    if ('DeviceOrientationEvent' in window && !('requestPermission' in DeviceOrientationEvent)) {
      let rest: { beta: number; gamma: number } | null = null;
      addEventListener('deviceorientation', ({ beta, gamma }) => {
        if (beta === null || gamma === null) return;
        rest = rest ? { beta: rest.beta + (beta - rest.beta) * 0.01, gamma: rest.gamma + (gamma - rest.gamma) * 0.01 } : { beta, gamma };
        this.tilt = { x: clamp((gamma - rest.gamma) * 0.007, 0.16), y: clamp((beta - rest.beta) * 0.003, 0.05) };
      });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.soundtrack.pause();
      else {
        this.last = performance.now();
        this.soundtrack.resume();
      }
    });
  }
}
