import type { Voice } from './voice';

/** Sums up how well pictures have kept to their sounds over recent hits. */
export class SyncMeter {
  /** For each hit, the largest gap between picture and sound, in seconds. */
  private hits: number[] = [];
  /** Hits whose picture never moved. */
  private missed = 0;
  /** Film frames shown a second, for each hit long enough to tell. */
  private rates: number[] = [];
  /** Hits whose picture the browser wouldn't play. */
  private refused = 0;
  /** Hits whose picture the browser stopped part-way. */
  private stopped = 0;
  /** When the page last drew, for the latest 60 times. */
  private draws: number[] = [];
  private keep: number;

  constructor(keep = 20) {
    this.keep = keep;
  }

  /** Call once per animation frame. */
  drew(perf: number): void {
    this.draws.push(perf);
    if (this.draws.length > 60) this.draws.shift();
  }

  add(voice: Voice): void {
    if (document.hidden || voice.endTime < 0) return; // unseen, or dropped before it began
    if (voice.film?.refused) this.refused++;
    if (voice.film?.stopped) this.stopped++;
    if (!voice.film?.errors.length) {
      this.missed++;
      return;
    }
    this.hits.push(Math.max(...voice.film.errors.map(Math.abs)));
    this.hits = this.hits.slice(-this.keep);
    const seconds = voice.endTime - voice.startTime;
    if (seconds > 0.3) this.rates = [...this.rates, voice.film.errors.length / seconds].slice(-this.keep);
  }

  reset(): void {
    this.hits = [];
    this.missed = 0;
    this.rates = [];
    this.refused = this.stopped = 0;
  }

  summary(): string {
    const refused = this.refused ? ` The browser wouldn't play ${this.refused} pictures.` : '';
    const stopped = this.stopped ? ` It stopped ${this.stopped} part-way.` : '';
    if (!this.hits.length) return `Measuring sync…${refused}${stopped}`;
    const sorted = [...this.hits].sort((a, b) => a - b);
    const rates = [...this.rates].sort((a, b) => a - b);
    const film = rates.length ? ` Film: usually ${Math.round(rates[rates.length >> 1])} frames a second.` : '';
    const span = this.draws.at(-1)! - this.draws[0];
    const page = span > 0 ? ` Page: ${Math.round(((this.draws.length - 1) / span) * 1000)}.` : '';
    const ms = (s: number) => Math.round(s * 1000);
    return `Picture and sound: usually within ${ms(sorted[sorted.length >> 1])} ms, at worst ${ms(sorted.at(-1)!)} ms, over ${sorted.length} hits.${this.missed ? ` ${this.missed} had no picture.` : ''}${film}${page}${refused}${stopped}`;
  }
}
