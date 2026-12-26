import type { Voice } from './voice';

/** Sums up how well pictures have kept to their sounds over recent hits. */
export class SyncMeter {
  /** For each hit, the largest gap between picture and sound, in seconds. */
  private hits: number[] = [];
  /** Hits whose picture never moved. */
  private missed = 0;
  private keep: number;

  constructor(keep = 20) {
    this.keep = keep;
  }

  add(voice: Voice): void {
    if (document.hidden || voice.endTime < 0) return; // unseen, or dropped before it began
    if (!voice.film?.errors.length) {
      this.missed++;
      return;
    }
    this.hits.push(Math.max(...voice.film.errors.map(Math.abs)));
    this.hits = this.hits.slice(-this.keep);
  }

  reset(): void {
    this.hits = [];
    this.missed = 0;
  }

  summary(): string {
    if (!this.hits.length) return 'Measuring sync…';
    const sorted = [...this.hits].sort((a, b) => a - b);
    const ms = (s: number) => Math.round(s * 1000);
    return `Picture and sound: usually within ${ms(sorted[sorted.length >> 1])} ms, at worst ${ms(sorted.at(-1)!)} ms, over ${sorted.length} hits.${this.missed ? ` ${this.missed} had no picture.` : ''}`;
  }
}
