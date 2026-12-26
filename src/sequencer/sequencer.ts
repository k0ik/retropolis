import type { ChannelDef, PoolEntry, SectionDef, Song } from './types';

export const STEPS_PER_BAR = 16;

interface Choice {
  clip: string | null;
  weight: number;
}

interface SlotState {
  index: number;
  step: number;
  pool: Choice[];
  varyChance: number;
  chance: number;
  gain: number;
  current: string | null;
  /** On a channel that holds: whether the slot sounds until it next varies. */
  sounding: boolean;
}

interface FillState extends SlotState {
  every: number;
}

interface RandomState {
  pool: Choice[];
  chancePerBar: number;
  gain: number;
  last: string | null;
}

interface CastState {
  size: number;
  everyBars: number;
  offset: number;
  /** Clips playing now, the one that has been on longest first. */
  on: string[];
  /** Clips waiting, the one that has been away longest first. */
  off: string[];
}

interface ChannelState {
  def: ChannelDef;
  index: number;
  patternSteps: number;
  varyEveryBars: number;
  /** Every slot, in song order. */
  slots: SlotState[];
  regular: SlotState[];
  /** Fill slots, longest phrase first, so an 8-bar fill beats a 4-bar one. */
  fills: FillState[];
  random?: RandomState;
  cast?: CastState;
  /** Whether the current section has this channel in. */
  active: boolean;
  /** Phrase length of the fill that has taken over this bar, or 0. */
  fillPlaying: number;
}

/** An off-grid hit waiting for its moment. */
interface Drop {
  time: number;
  channel: ChannelState;
  clip: string;
  gain: number;
}

/** Something the sequencer did, for logging or display. */
export type SeqEvent =
  | {
      type: 'fire';
      time: number;
      channel: string;
      channelIndex: number;
      /** Index into the channel's slots, or null for an off-grid drop. */
      slot: number | null;
      clip: string;
      /** The hit's own volume (accent). The channel's gain is not included. */
      gain: number;
    }
  | { type: 'swap'; time: number; bar: number; channel: string; slot: number; from: string | null; to: string | null }
  | { type: 'section'; time: number; bar: number; name: string; /** Channels that are in. */ playing: string[] };

export interface SequencerOptions {
  /** Random source, 0 ≤ r < 1. Pass a seeded one for repeatable runs. */
  rng?: () => number;
  /** Clip ids that exist. Pool entries naming anything else are treated as rests. */
  knownClips?: Set<string>;
  /** Seconds a clip sounds for, from its onset. Songs with exclusive groups need it. */
  clipLength?: (clip: string) => number;
  /** Called for every hit, at schedule time (slightly ahead of when it sounds). */
  onFire?: (e: Extract<SeqEvent, { type: 'fire' }>) => void;
  /** Called when a slot changes clip. */
  onSwap?: (e: Extract<SeqEvent, { type: 'swap' }>) => void;
  /** Called as each section starts. */
  onSection?: (e: Extract<SeqEvent, { type: 'section' }>) => void;
}

function toChoice(e: PoolEntry): Choice {
  if (e === null || typeof e === 'string') return { clip: e, weight: 1 };
  return { clip: e.clip ?? null, weight: e.weight ?? 1 };
}

/**
 * The song clock. It knows nothing about audio: call `scheduleUntil(t)`
 * with an audio-clock time and it fires everything due before t, reporting
 * hits through `onFire`. Sections and variation change on bar boundaries.
 *
 * All chance comes from one random source, drawn in song order, so a run
 * depends only on its seed and never on how often it is scheduled.
 */
export class Sequencer {
  readonly song: Song;
  readonly stepDuration: number;
  readonly barDuration: number;
  startTime = 0;
  /** Index of the next step to fire, counted from the start of the song. */
  nextStep = 0;
  private channels: ChannelState[];
  private drops: Drop[] = [];
  /** Which channel holds each exclusive group, since when and until when. */
  private holders = new Map<string, { channel: ChannelState; since: number; until: number }>();
  private section = -1;
  private sectionEndBar = 0;
  private rng: () => number;
  private opts: SequencerOptions;

  constructor(song: Song, opts: SequencerOptions = {}) {
    this.song = song;
    this.opts = opts;
    this.rng = opts.rng ?? Math.random;
    this.stepDuration = 60 / song.bpm / 4; // a step is a sixteenth note
    this.barDuration = this.stepDuration * STEPS_PER_BAR;
    this.channels = song.channels.flatMap((def, index) => (def.mute ? [] : [this.buildChannel(def, index)]));
    this.checkSong();
  }

  start(when: number): void {
    this.startTime = when;
    this.nextStep = 0;
    this.drops = [];
    this.holders.clear();
    this.section = -1;
    this.sectionEndBar = 0;
  }

  /** When step n sounds, swing included. Beats and bar lines never move. */
  timeOfStep(n: number): number {
    const { swing } = this.song;
    if (!swing) return this.startTime + n * this.stepDuration;
    const pair = swing.unit === 8 ? 4 : 2; // steps in a long-short pair
    const within = (n % pair) / pair;
    const swung = within < 0.5 ? within * 2 * swing.amount : swing.amount + (within - 0.5) * 2 * (1 - swing.amount);
    return this.startTime + (n - (n % pair) + swung * pair) * this.stepDuration;
  }

  /** Bar number (from 0) playing at audio time t. */
  barAt(t: number): number {
    return Math.floor((t - this.startTime) / this.barDuration);
  }

  /** Fire everything before `until`. Hits already more than `skipLate` in the past are passed over silently. */
  scheduleUntil(until: number, now = -Infinity, skipLate = 0.05): void {
    // Stale hits (e.g. after the tab slept) still run, unheard, so a seed
    // gives the same run whether or not the page stalled.
    const oldest = now - skipLate;
    for (;;) {
      const stepTime = this.timeOfStep(this.nextStep);
      const drop = this.drops[0];
      if (drop && drop.time < stepTime) {
        if (drop.time >= until) return;
        this.drops.shift();
        this.hit(drop.channel, null, drop.clip, drop.gain, drop.time, oldest);
        continue;
      }
      if (stepTime >= until) return;
      const n = this.nextStep++;
      if (n % STEPS_PER_BAR === 0) this.startBar(n / STEPS_PER_BAR, stepTime);
      this.fireStep(n, stepTime, oldest);
    }
  }

  /** Current clip of every slot, for display. */
  snapshot(): { channel: string; slots: (string | null)[] }[] {
    return this.channels.map((c) => ({ channel: c.def.name, slots: c.slots.map((s) => s.current) }));
  }

  private buildChannel(def: ChannelDef, index: number): ChannelState {
    const patternSteps = Math.max(1, def.bars ?? 1) * STEPS_PER_BAR;
    const regular: SlotState[] = [];
    const fills: FillState[] = [];
    const slots = def.slots.map((s, i) => {
      const pool = this.buildPool(s.pool, def.name);
      const state: SlotState = {
        index: i,
        step: s.step,
        pool,
        varyChance: s.varyChance ?? 0.5,
        chance: s.chance ?? 1,
        gain: s.gain ?? 1,
        current: pool[0]?.clip ?? null,
        sounding: true,
      };
      const steps = s.fillEvery === undefined ? patternSteps : STEPS_PER_BAR;
      if (s.step < 0 || s.step >= steps) {
        const where = s.fillEvery === undefined ? `${def.name}'s ${steps}-step pattern` : `${def.name}'s fill bar`;
        this.warn(`step ${s.step} is outside ${where}`);
      }
      if (s.fillEvery === undefined) {
        regular.push(state);
        return state;
      }
      const fill: FillState = { ...state, every: Math.max(1, s.fillEvery) };
      fills.push(fill);
      return fill;
    });
    const all = [...new Set(slots.flatMap((s) => s.pool.filter((c) => c.weight > 0).map((c) => c.clip)))];
    fills.sort((a, b) => b.every - a.every);
    return {
      def,
      index,
      patternSteps,
      varyEveryBars: Math.max(1, def.varyEveryBars ?? 4),
      slots,
      regular,
      fills,
      random: def.random && {
        pool: this.buildPool(def.random.pool, def.name),
        chancePerBar: def.random.chancePerBar,
        gain: def.random.gain ?? 1,
        last: null,
      },
      cast: def.cast && {
        size: Math.max(1, def.cast.size),
        everyBars: Math.max(1, def.cast.everyBars),
        offset: def.cast.offset ?? 0,
        on: [],
        off: all.filter((clip) => clip !== null),
      },
      active: true,
      fillPlaying: 0,
    };
  }

  private buildPool(entries: PoolEntry[], channel: string): Choice[] {
    const known = this.opts.knownClips;
    return entries.map(toChoice).map((c) => {
      if (c.clip !== null && known && !known.has(c.clip)) {
        this.warn(`no clip "${c.clip}" (channel ${channel}); treating as a rest`);
        return { ...c, clip: null };
      }
      return c;
    });
  }

  /** Point out mistakes that would otherwise just sound wrong. */
  private checkSong(): void {
    const { song } = this;
    if (song.channels.some((c) => c.group !== undefined) && !this.opts.clipLength) {
      this.warn('exclusive groups need clip lengths; without them channels only avoid the same instant');
    }
    if (song.swing && !(song.swing.amount >= 0.5 && song.swing.amount < 1)) {
      throw new Error(`song "${song.id}": swing amount must be from 0.5 (straight) to below 1, not ${song.swing.amount}`);
    }
    const names = new Set(song.channels.map((c) => c.name));
    for (const s of song.sections ?? []) {
      if (!Number.isInteger(s.bars) || s.bars < 1) {
        throw new Error(`song "${song.id}": section "${s.name}" needs a whole number of bars, not ${s.bars}`);
      }
      for (const name of Object.keys(s.channels ?? {})) {
        if (!names.has(name)) this.warn(`section "${s.name}" names a channel "${name}" that doesn't exist`);
      }
    }
  }

  private warn(message: string): void {
    console.warn(`[retropolis] song "${this.song.id}": ${message}`);
  }

  private startBar(bar: number, time: number): void {
    for (const ch of this.channels) ch.fillPlaying = 0;
    const sections = this.song.sections;
    if (sections?.length && bar === this.sectionEndBar) {
      this.section = (this.section + 1) % sections.length;
      this.enterSection(sections[this.section], bar, time);
    }
    if (bar > 0) {
      this.changeCasts(bar, time);
      this.vary(bar, time);
    } else this.drawHeld();
    this.planDrops(time);
  }

  private enterSection(section: SectionDef, bar: number, time: number): void {
    this.sectionEndBar = bar + section.bars;
    for (const ch of this.channels) ch.active = this.roll(section.channels?.[ch.def.name] ?? 1);
    const playing = this.channels.filter((c) => c.active).map((c) => c.def.name);
    this.opts.onSection?.({ type: 'section', time, bar, name: section.name, playing });
  }

  /** Decide this bar's off-grid drops. */
  private planDrops(barTime: number): void {
    for (const ch of this.channels) {
      const r = ch.random;
      if (!r || !ch.active || !this.roll(r.chancePerBar)) continue;
      const time = barTime + this.rng() * this.barDuration;
      const next = this.pick(r.pool, r.last);
      const clip = next === undefined ? r.last : next; // a pool of one just repeats
      r.last = clip;
      if (clip === null) continue;
      this.drops.push({ time, channel: ch, clip, gain: r.gain });
    }
    this.drops.sort((a, b) => a.time - b.time);
  }

  private fireStep(n: number, time: number, oldest: number): void {
    const bar = Math.floor(n / STEPS_PER_BAR);
    const barStep = n % STEPS_PER_BAR;
    for (const ch of this.channels) {
      if (!ch.active) continue;
      for (const fill of ch.fills) {
        if (fill.step !== barStep || (bar + 1) % fill.every !== 0) continue;
        if (ch.fillPlaying && ch.fillPlaying !== fill.every) continue;
        if (this.fireSlot(ch, fill, time, oldest)) ch.fillPlaying = fill.every;
      }
      if (ch.fillPlaying) continue;
      const pos = n % ch.patternSteps;
      for (const slot of ch.regular) {
        if (slot.step === pos) this.fireSlot(ch, slot, time, oldest);
      }
    }
  }

  private fireSlot(ch: ChannelState, slot: SlotState, time: number, oldest: number): boolean {
    if (slot.current === null || !(ch.def.hold ? slot.sounding : this.roll(slot.chance))) return false;
    return this.hit(ch, slot.index, slot.current, slot.gain, time, oldest);
  }

  /** Sound a clip, unless another channel holds this one's exclusive group. */
  private hit(ch: ChannelState, slot: number | null, clip: string, gain: number, time: number, oldest: number): boolean {
    const { group, choke, name } = ch.def;
    if (group !== undefined) {
      const holder = this.holders.get(group);
      const other = holder !== undefined && holder.channel !== ch;
      if (other && (time < holder.until || time === holder.since)) return false;
      const end = time + (this.opts.clipLength?.(clip) ?? 0);
      const until = holder && !other && !choke ? Math.max(holder.until, end) : end;
      this.holders.set(group, { channel: ch, since: time, until });
    }
    if (time >= oldest) {
      this.opts.onFire?.({ type: 'fire', time, channel: name, channelIndex: ch.index, slot, clip, gain });
    }
    return true;
  }

  /** Choose the opening pattern of every channel that holds or has a cast. */
  private drawHeld(): void {
    for (const ch of this.channels) {
      const { cast } = ch;
      if (cast) {
        while (cast.on.length < cast.size && cast.off.length) {
          cast.on.push(...cast.off.splice(Math.floor(this.rng() * cast.off.length), 1));
        }
        // Shuffle those waiting, so runs don't bring them on in the song's order.
        for (let i = cast.off.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng() * (i + 1));
          [cast.off[i], cast.off[j]] = [cast.off[j], cast.off[i]];
        }
        ch.slots.forEach((slot, i) => (slot.current = cast.on[i % cast.on.length] ?? null));
      }
      if (!ch.def.hold) continue;
      for (const slot of ch.slots) {
        if (!cast) slot.current = this.pick(slot.pool) ?? null;
        slot.sounding = this.roll(slot.chance);
      }
    }
  }

  /** Send off the clip that has been on longest, and bring back one that has been away a while. */
  private changeCasts(bar: number, time: number): void {
    for (const ch of this.channels) {
      const { cast } = ch;
      if (!cast || bar <= cast.offset || (bar - cast.offset) % cast.everyBars !== 0 || !cast.off.length) continue;
      const from = cast.on.shift()!;
      const [to] = cast.off.splice(Math.floor(this.rng() * Math.ceil(cast.off.length / 2)), 1);
      cast.on.push(to);
      cast.off.push(from);
      let taken = ch.slots.filter((s) => s.current === from);
      // If it wasn't being heard, the newcomer takes another step, so that it is.
      const heard = ch.slots.filter((s) => s.sounding);
      if (!taken.some((s) => s.sounding) && heard.length) taken = [...taken, heard[Math.floor(this.rng() * heard.length)]];
      for (const slot of taken) {
        this.opts.onSwap?.({ type: 'swap', time, bar, channel: ch.def.name, slot: slot.index, from: slot.current, to });
        slot.current = to;
      }
    }
  }

  private vary(bar: number, time: number): void {
    for (const ch of this.channels) {
      if (bar % ch.varyEveryBars !== 0) continue;
      for (const slot of ch.slots) {
        if (this.rng() >= slot.varyChance) continue;
        if (ch.def.hold) slot.sounding = this.roll(slot.chance);
        const next = this.pick(ch.cast ? ch.cast.on.map((clip) => ({ clip, weight: 1 })) : slot.pool, slot.current);
        if (next === undefined) continue;
        const from = slot.current;
        slot.current = next;
        this.opts.onSwap?.({ type: 'swap', time, bar, channel: ch.def.name, slot: slot.index, from, to: next });
      }
    }
  }

  /** True with the given chance. Certainties don't use up a random number. */
  private roll(chance: number): boolean {
    if (chance >= 1) return true;
    if (chance <= 0) return false;
    return this.rng() < chance;
  }

  /** Weighted pick from a pool, never the clip just played, if given. undefined if there is no alternative. */
  private pick(pool: Choice[], current?: string | null): string | null | undefined {
    const options = pool.filter((c) => c.clip !== current && c.weight > 0);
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
