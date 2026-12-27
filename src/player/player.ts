import type { LoadedClip } from './clip';
import { renderDrum } from './drums';
import { FilmStore } from './film';
import { makeWay } from './limit';
import type { Screen } from './screen';
import { heardTime, Lead } from './sync';
import { Voice } from './voice';

/** Lifts the whole mix a little. More would push the limiter when four clips land together. */
const LOUDNESS = 1.3;

/** How far ahead to fire clips, in seconds, so their films have time to load. */
export const NOTICE = 1.5;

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
  private drums = new Map<string, AudioBuffer>();
  private strikes = new Set<AudioBufferSourceNode>();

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

  /** Call during the click or tap that starts the page, before waiting for anything. */
  unlock(): void {
    this.films.unlock();
  }

  /** Play a clip with its onset at `when` on the audio clock. Its film loads meanwhile, so give it NOTICE. */
  fire(loaded: LoadedClip, when: number, level = 1): Voice {
    makeWay(this.voices, when)?.cut(when);
    const voice = new Voice(this.ctx, loaded, this.films, when, level, this.out);
    this.voices.push(voice);
    return voice;
  }

  /** Play a synthesised drum. It has no picture, so it doesn't count towards the voice limit. */
  strike(drum: string, when: number, level = 1): void {
    const { ctx } = this;
    let buffer = this.drums.get(drum);
    if (!buffer) {
      const samples = renderDrum(drum, ctx.sampleRate);
      buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      this.drums.set(drum, buffer);
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = level;
    source.connect(gain).connect(this.out);
    source.onended = () => {
      this.strikes.delete(source);
      gain.disconnect();
    };
    this.strikes.add(source);
    source.start(when);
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
    for (const s of this.strikes) s.stop();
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
