const FADE_SECONDS = 0.25;

/** The music. It loads in the background and joins the picture wherever it is when ready. */
export class Soundtrack {
  private readonly url: string;
  private context: AudioContext | null = null;
  private volume: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private fader: GainNode | null = null;
  private buffer: Promise<AudioBuffer | null> | null = null;
  private startedAt = 0;
  private run = 0;
  private silent: boolean;

  constructor(url: string, muted: boolean) {
    this.url = url;
    this.silent = muted;
  }

  preload(): void {
    this.buffer ??= this.fetchTrack();
  }

  private async fetchTrack(): Promise<AudioBuffer | null> {
    try {
      const response = await fetch(this.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.arrayBuffer();
      // An offline context may decode before the first tap, when sound is still locked.
      return await new OfflineAudioContext(2, 1, 44100).decodeAudioData(data);
    } catch (error: unknown) {
      console.warn('The music could not be loaded; the card plays without it', error);
      return null;
    }
  }

  /** Browsers only allow sound that starts with a tap: call this from the tap itself. */
  unlock(): void {
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.volume = this.context.createGain();
        this.volume.gain.value = this.silent ? 0 : 1;
        this.volume.connect(this.context.destination);
      }
      void this.context.resume();
    } catch (error: unknown) {
      console.warn('Sound is not available here', error);
    }
  }

  /** Start with the picture; `position` tells where the picture is once the track has loaded. */
  async play(position: () => number): Promise<void> {
    this.stop();
    this.preload();
    const run = ++this.run;
    const { context, volume } = this;
    if (!context || !volume) return;
    // Waits for as long as the browser keeps the sound locked; a later tap may still unlock it.
    const [buffer] = await Promise.all([this.buffer, context.resume()]);
    if (!buffer || run !== this.run) return;
    const offset = Math.max(0, position());
    if (offset >= buffer.duration) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const fader = context.createGain();
    source.connect(fader).connect(volume);
    source.onended = () => {
      if (this.source === source) this.source = null;
    };
    source.start(0, offset);
    this.startedAt = context.currentTime - offset;
    this.source = source;
    this.fader = fader;
  }

  stop(): void {
    this.run++;
    const { source, fader, context } = this;
    this.source = this.fader = null;
    if (!source || !fader || !context) return;
    // A short fade: cutting a wave in the middle would click.
    fader.gain.setTargetAtTime(0, context.currentTime, FADE_SECONDS / 4);
    source.stop(context.currentTime + FADE_SECONDS);
  }

  /** Seconds into the track, or null when nothing is playing. */
  position(): number | null {
    return this.source && this.context?.state === 'running' ? this.context.currentTime - this.startedAt : null;
  }

  get muted(): boolean {
    return this.silent;
  }

  set muted(value: boolean) {
    this.silent = value;
    if (this.context && this.volume) this.volume.gain.setTargetAtTime(value ? 0 : 1, this.context.currentTime, FADE_SECONDS / 3);
  }

  pause(): void {
    void this.context?.suspend();
  }

  resume(): void {
    void this.context?.resume();
  }

  /** The little bell on a sheep's collar. */
  chime(pitch: number): void {
    const { context, volume } = this;
    if (!context || !volume || context.state !== 'running') return;
    const now = context.currentTime;
    for (const [ratio, level, decay] of [[1, 0.09, 0.5], [1.47, 0.045, 0.32], [2.09, 0.03, 0.2]] as const) {
      const tone = context.createOscillator();
      const envelope = context.createGain();
      tone.frequency.value = pitch * ratio;
      envelope.gain.setValueAtTime(level, now);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      tone.connect(envelope).connect(volume);
      tone.start(now);
      tone.stop(now + decay);
    }
  }
}
