import type { ChannelDef, PoolEntry, Song } from './types';

export const STEPS_PER_BAR = 16;

interface Choice {
  clip: string | null;
  weight: number;
}

interface SlotState {
  step: number;
  pool: Choice[];
  varyChance: number;
  current: string | null;
}

interface ChannelState {
  def: ChannelDef;
  index: number;
  patternSteps: number;
  varyEveryBars: number;
  slots: SlotState[];
}

/** Something the sequencer did, for logging or display. */
export type SeqEvent =
  | { type: 'fire'; time: number; channel: string; channelIndex: number; slot: number; clip: string }
  | { type: 'swap'; time: number; bar: number; channel: string; slot: number; from: string | null; to: string | null };

export interface SequencerOptions {
  /** Random source, 0 ≤ r < 1. Pass a seeded one for repeatable runs. */
  rng?: () => number;
  /** Clip ids that exist. Pool entries naming anything else are treated as rests. */
  knownClips?: Set<string>;
  /** Called for every hit, at schedule time (slightly ahead of when it sounds). */
  onFire?: (e: Extract<SeqEvent, { type: 'fire' }>) => void;
  /** Called when a slot changes clip. */
  onSwap?: (e: Extract<SeqEvent, { type: 'swap' }>) => void;
}

function toChoice(e: PoolEntry): Choice {
  if (e === null || typeof e === 'string') return { clip: e, weight: 1 };
  return { clip: e.clip ?? null, weight: e.weight ?? 1 };
}

/**
 * The song clock. It knows nothing about audio: call `scheduleUntil(t)`
 * with an audio-clock time and it fires every step whose time is before t,
 * reporting hits through `onFire`. Variation happens on bar boundaries.
 */
export class Sequencer {
  readonly song: Song;
  readonly stepDuration: number;
  readonly barDuration: number;
  startTime = 0;
  /** Index of the next step to fire, counted from the start of the song. */
  nextStep = 0;
  private channels: ChannelState[];
  private rng: () => number;
  private opts: SequencerOptions;

  constructor(song: Song, opts: SequencerOptions = {}) {
    this.song = song;
    this.opts = opts;
    this.rng = opts.rng ?? Math.random;
    this.stepDuration = 60 / song.bpm / 4; // a step is a sixteenth note
    this.barDuration = this.stepDuration * STEPS_PER_BAR;
    const known = opts.knownClips;
    this.channels = song.channels.map((def, index) => {
      const patternSteps = Math.max(1, def.bars ?? 1) * STEPS_PER_BAR;
      return {
        def,
        index,
        patternSteps,
        varyEveryBars: Math.max(1, def.varyEveryBars ?? 4),
        slots: def.slots.map((s) => {
          const pool = s.pool.map(toChoice).map((c) => {
            if (c.clip !== null && known && !known.has(c.clip)) {
              console.warn(`[retropolis] song "${song.id}": no clip "${c.clip}" (channel ${def.name}); treating as a rest`);
              return { ...c, clip: null };
            }
            return c;
          });
          if (s.step < 0 || s.step >= patternSteps) {
            console.warn(`[retropolis] song "${song.id}": step ${s.step} is outside ${def.name}'s ${patternSteps}-step pattern`);
          }
          return { step: s.step, pool, varyChance: s.varyChance ?? 0.5, current: pool[0]?.clip ?? null };
        }),
      };
    });
  }

  start(when: number): void {
    this.startTime = when;
    this.nextStep = 0;
  }

  timeOfStep(n: number): number {
    return this.startTime + n * this.stepDuration;
  }

  /** Bar number (from 0) playing at audio time t. */
  barAt(t: number): number {
    return Math.floor((t - this.startTime) / this.barDuration);
  }

  /** Fire every step before `until`. Steps already more than `skipLate` in the past are passed over silently. */
  scheduleUntil(until: number, now = -Infinity, skipLate = 0.05): void {
    while (this.timeOfStep(this.nextStep) < until) {
      const n = this.nextStep++;
      const time = this.timeOfStep(n);
      if (n % STEPS_PER_BAR === 0 && n > 0) this.vary(n / STEPS_PER_BAR, time);
      if (time < now - skipLate) continue; // e.g. after the tab slept: keep time, drop the stale hits
      this.fireStep(n, time);
    }
  }

  /** Current clip of every slot, for display. */
  snapshot(): { channel: string; slots: (string | null)[] }[] {
    return this.channels.map((c) => ({ channel: c.def.name, slots: c.slots.map((s) => s.current) }));
  }

  private fireStep(n: number, time: number): void {
    for (const ch of this.channels) {
      const pos = n % ch.patternSteps;
      ch.slots.forEach((slot, i) => {
        if (slot.step !== pos || slot.current === null) return;
        this.opts.onFire?.({ type: 'fire', time, channel: ch.def.name, channelIndex: ch.index, slot: i, clip: slot.current });
      });
    }
  }

  private vary(bar: number, time: number): void {
    for (const ch of this.channels) {
      if (bar % ch.varyEveryBars !== 0) continue;
      ch.slots.forEach((slot, i) => {
        if (this.rng() >= slot.varyChance) return;
        const next = this.pick(slot);
        if (next === undefined) return;
        const from = slot.current;
        slot.current = next;
        this.opts.onSwap?.({ type: 'swap', time, bar, channel: ch.def.name, slot: i, from, to: next });
      });
    }
  }

  /** Weighted pick from the pool, never the clip just played. undefined if there is no alternative. */
  private pick(slot: SlotState): string | null | undefined {
    const options = slot.pool.filter((c) => c.clip !== slot.current && c.weight > 0);
    const total = options.reduce((s, c) => s + c.weight, 0);
    if (!options.length || total <= 0) return undefined;
    let r = this.rng() * total;
    for (const c of options) {
      r -= c.weight;
      if (r < 0) return c.clip;
    }
    return options[options.length - 1].clip;
  }
}
