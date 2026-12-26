import type { LoadedClip } from './clip';
import type { Film, FilmStore } from './film';
import type { Lead } from './sync';

/** Finishing fade for clips that stop before they reach black, and for the sound's last moment. */
const FINISH = 0.1;
const DECLICK = 0.003;

/** One clip playing. Times are on the audio clock. */
export class Voice {
  readonly loaded: LoadedClip;
  readonly startTime: number;
  /** When it is over. Brought forward if the voice is cut. */
  endTime: number;
  /** When it begins its own fade. */
  readonly fadeTime: number;
  readonly film: Film | undefined;
  private started = false;
  /** When it was cut short, if it was. */
  cutTime = Infinity;
  private cutFade = 0;
  private readonly source: AudioBufferSourceNode;
  private readonly gain: GainNode;

  /** Schedule a clip so its onset is on the beat at `when`. */
  constructor(ctx: AudioContext, loaded: LoadedClip, films: FilmStore, when: number, level: number, out: AudioNode) {
    const { onset, end, fadeStart } = loaded;
    this.loaded = loaded;
    this.startTime = when;
    this.endTime = when + end - onset;
    this.fadeTime = when + fadeStart - onset;
    this.film = films.take(loaded);

    const volume = loaded.gain * level;
    this.gain = ctx.createGain();
    this.gain.gain.setValueAtTime(0, when);
    this.gain.gain.linearRampToValueAtTime(volume, when + DECLICK);
    this.gain.gain.setValueAtTime(volume, this.endTime - 0.02);
    this.gain.gain.linearRampToValueAtTime(0, this.endTime);
    this.source = ctx.createBufferSource();
    this.source.buffer = loaded.buffer;
    this.source.connect(this.gain).connect(out);
    this.source.start(when, onset, end - onset);
  }

  /** Call every frame. Starts the picture just early enough to be moving on time. */
  update(ctx: AudioContext, heard: number, lead: Lead): void {
    if (this.started || !this.film?.ready || heard < this.startTime - lead.seconds) return;
    this.started = true;
    this.film.play(ctx, this.startTime, lead);
  }

  hold(held: boolean): void {
    if (this.started) this.film?.hold(held);
  }

  /** How strongly to show the picture at a heard time, 0–1. */
  brightness(heard: number): number {
    if (heard < this.startTime || heard >= this.endTime) return 0;
    let level = 1;
    if (this.loaded.clip.measured.tail > 0.01) level = Math.min(level, (this.endTime - heard) / FINISH);
    if (heard > this.cutTime) level = Math.min(level, (this.endTime - heard) / this.cutFade);
    return Math.max(0, level);
  }

  /** Cut it off at `when` with a short fade of sound and picture, or drop it if it hasn't begun. */
  cut(when: number, fade = 0.06): void {
    if (when <= this.startTime) {
      this.cutTime = this.endTime = -Infinity;
      this.source.stop();
      return;
    }
    const at = when;
    if (at + fade >= this.endTime) return;
    this.cutTime = at;
    this.cutFade = fade;
    this.endTime = at + fade;
    const g = this.gain.gain;
    g.cancelScheduledValues(at);
    g.setTargetAtTime(0, at, fade / 5);
    this.source.stop(this.endTime);
  }

  /** Give the film back. Call once, when the voice is over. */
  release(): void {
    this.source.disconnect();
    this.gain.disconnect();
    this.film?.release();
  }
}
