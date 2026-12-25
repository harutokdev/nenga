const MAX_PIXEL_RATIO = 2;
/** Beyond this many pixels the lens pass gets expensive even on good hardware. */
const PIXEL_BUDGET = 2_800_000;

/** From full quality down to a plain picture for the slowest phones; `work` is what a frame costs, compared with the first. */
const LEVELS = [
  { scale: 1, lens: true, work: 1 },
  { scale: 0.8, lens: true, work: 0.64 },
  { scale: 0.64, lens: true, work: 0.41 },
  { scale: 0.5, lens: true, work: 0.25 },
  { scale: 0.5, lens: false, work: 0.15 },
] as const;
export const LOWEST_LEVEL = LEVELS.length - 1;

export interface Quality {
  pixelRatio: number;
  /** Depth of field, glow and smooth edges, and shadows that move with every frame. */
  lens: boolean;
}

export function qualityFor(width: number, height: number, devicePixelRatio: number, level: number): Quality {
  const sharp = Math.min(MAX_PIXEL_RATIO, devicePixelRatio, Math.sqrt(PIXEL_BUDGET / (width * height)));
  const { scale, lens } = LEVELS[Math.min(level, LOWEST_LEVEL)]!;
  return { pixelRatio: sharp * scale, lens };
}

const WINDOW_FRAMES = 30;
const WINDOW_SECONDS = 1.2;
const FEWEST_FRAMES = 5;
/** Share of the slowest frames that are ignored: a hiccup says nothing about the phone. */
const HICCUPS = 0.2;
const SLOW_FRAME = 1 / 38;
/** To save power some phones show 30 frames a second at most. Frames that take longer than this are really slow. */
const SLOW_WHEN_HELD = 1 / 27;
/** Two steps down draw 60 % fewer pixels; if that gains less than this, the phone is held at 30 frames. */
const WORTHWHILE = 0.87;

/** The first level below this one that should keep up, when a frame takes `time` and may take `limit`. */
function levelFor(level: number, time: number, limit: number): number {
  const affordable = LEVELS[level]!.work * (limit / time);
  const found = LEVELS.findIndex(({ work }, i) => i > level && work <= affordable);
  return found < 0 ? LOWEST_LEVEL : found;
}

/**
 * Watches frame times and lowers the quality on phones that cannot keep up. Where that turns out to be
 * useless, because the phone only shows 30 frames a second anyway, the sharpness is given back.
 */
export class QualityGovernor {
  private level = 0;
  private held = false;
  private frames: number[] = [];
  private elapsed = 0;
  private readonly typical: number[] = [];

  /** Feed the duration of one frame; returns the new level when it changes. */
  frame(seconds: number): number | null {
    this.frames.push(seconds);
    this.elapsed += seconds;
    const { length } = this.frames;
    if (length < WINDOW_FRAMES && (length < FEWEST_FRAMES || this.elapsed < WINDOW_SECONDS)) return null;
    const time = this.takeTypical();
    const limit = this.held ? SLOW_WHEN_HELD : SLOW_FRAME;
    if (time < limit) return null;

    const before = this.typical[this.level - 2];
    this.typical[this.level] = time;
    if (!this.held && time < SLOW_WHEN_HELD && before !== undefined && time > before * WORTHWHILE) {
      this.held = true;
      this.level -= 2;
      return this.level;
    }
    if (this.level >= LOWEST_LEVEL) return null;
    this.level = levelFor(this.level, time, limit);
    return this.level;
  }

  private takeTypical(): number {
    const kept = this.frames.sort((a, b) => a - b).slice(0, Math.ceil(this.frames.length * (1 - HICCUPS)));
    this.frames = [];
    this.elapsed = 0;
    return kept.reduce((sum, s) => sum + s, 0) / kept.length;
  }
}
