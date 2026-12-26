import type { LoadedClip } from './clip';
import { FilmStore } from './film';
import type { Screen } from './screen';
import { heardTime, Lead } from './sync';
import { Voice } from './voice';

/** Plays clips on the audio clock and draws them. */
export class Player {
  readonly ctx: AudioContext;
  readonly screen: Screen;
  readonly lead = new Lead();
  voices: Voice[] = [];
  /** Called as each voice finishes. */
  onDone?: (voice: Voice) => void;
  private films = new FilmStore();
  private out: DynamicsCompressorNode;

  constructor(ctx: AudioContext, screen: Screen) {
    this.ctx = ctx;
    this.screen = screen;
    // Only catches peaks when several loud clips land together.
    this.out = ctx.createDynamicsCompressor();
    this.out.threshold.value = -3;
    this.out.knee.value = 0;
    this.out.ratio.value = 20;
    this.out.attack.value = 0.002;
    this.out.release.value = 0.1;
    this.out.connect(ctx.destination);
  }

  /** Get a clip's films ready. Do this before firing it. */
  prepare(loaded: LoadedClip): Promise<void> {
    return this.films.prepare(loaded);
  }

  /** Play a clip with its onset at `when` on the audio clock. Give it 100 ms of notice or so. */
  fire(loaded: LoadedClip, when: number, level = 1): Voice {
    const voice = new Voice(this.ctx, loaded, this.films, when, level, this.out);
    this.voices.push(voice);
    return voice;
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
