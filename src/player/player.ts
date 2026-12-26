import type { LoadedClip } from './clip';
import { FilmStore } from './film';
import { makeWay } from './limit';
import type { Screen } from './screen';
import { heardTime, Lead } from './sync';
import { Voice } from './voice';

/** Lifts the whole mix, which is mostly one clip at a time and so comes out quiet. */
const LOUDNESS = 1.6;

/** Plays clips on the audio clock and draws them. */
export class Player {
  readonly ctx: AudioContext;
  readonly screen: Screen;
  readonly lead = new Lead();
  voices: Voice[] = [];
  /** Called as each voice finishes. */
  onDone?: (voice: Voice) => void;
  private films = new FilmStore();
  private out: GainNode;

  constructor(ctx: AudioContext, screen: Screen) {
    this.ctx = ctx;
    this.screen = screen;
    // Only catches peaks when several loud clips land together.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.1;
    this.out = ctx.createGain();
    this.out.gain.value = LOUDNESS;
    this.out.connect(limiter).connect(ctx.destination);
  }

  /** Get a clip's films ready. Do this before firing it. */
  prepare(loaded: LoadedClip): Promise<void> {
    // Browsers limit how many videos a page may hold (about 40 on some phones).
    // Vocals are too far apart to overlap themselves; the rest get a spare.
    return this.films.prepare(loaded, loaded.clip.category === 'vocal' ? 1 : 2);
  }

  /** Play a clip with its onset at `when` on the audio clock. Give it 100 ms of notice or so. */
  fire(loaded: LoadedClip, when: number, level = 1): Voice {
    makeWay(this.voices, when)?.cut(when);
    const voice = new Voice(this.ctx, loaded, this.films, when, level, this.out);
    this.voices.push(voice);
    return voice;
  }

  async pause(): Promise<void> {
    for (const v of this.voices) v.hold(true);
    await this.ctx.suspend();
  }

  async resume(): Promise<void> {
    await this.ctx.resume();
    for (const v of this.voices) v.hold(false);
  }

  /** Fade out everything, including hits that haven't started. */
  stop(): void {
    for (const v of this.voices) v.cut(this.ctx.currentTime);
  }

  /** Clear away finished voices. Also call this from a timer, as frames stop in a hidden tab. */
  tidy(): void {
    const heard = heardTime(this.ctx);
    const done = this.voices.filter((v) => heard >= v.endTime);
    if (!done.length) return;
    this.voices = this.voices.filter((v) => heard < v.endTime);
    for (const v of done) {
      this.onDone?.(v);
      v.release();
    }
  }

  /** Start pictures that are due and draw everything. Call once per animation frame. */
  frame(perf: number): void {
    this.tidy();
    const heard = heardTime(this.ctx, perf);
    for (const v of this.voices) v.update(this.ctx, heard, this.lead);
    this.screen.draw(this.voices, heard);
  }
}
