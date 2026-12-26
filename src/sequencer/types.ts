/** Song JSON format. See DESIGN.md, "Song format". */

/** A pool entry: a clip id, `null` for a rest, or either with a weight. */
export type PoolEntry = string | null | { clip: string | null; weight?: number };

export interface SlotDef {
  /**
   * Step within the channel's pattern: 0 to bars × 16 − 1.
   * For a fill slot, the step within the phrase's last bar: 0 to 15.
   */
  step: number;
  /** Clips this slot can play. The first is what it starts on. */
  pool: PoolEntry[];
  /** Chance (0–1) that the slot swaps clip at each variation point. Default 0.5. */
  varyChance?: number;
  /** Chance (0–1) that the slot sounds each time it comes round, or, if the channel holds, until it next varies. Default 1. */
  chance?: number;
  /** Volume of this slot's hits, multiplied by the channel's gain. Default 1. */
  gain?: number;
  /**
   * Makes this a fill: it fires only in the last bar of every phrase of this
   * many bars (usually 4 or 8). When it sounds, it takes over its channel
   * until the bar line, so the ordinary slots don't play over it.
   */
  fillEvery?: number;
}

/** Clips taking turns, so each is heard for a while and then goes away for a while. */
export interface CastDef {
  /** How many clips are on at once. */
  size: number;
  /** Bars between changes. The clip that has been on longest leaves, so each stays `size` × `everyBars` bars. */
  everyBars: number;
  /** Bars to shift the changes by, so channels don't all change together. Default 0. */
  offset?: number;
}

/** Drops at a random moment in the bar, off the grid. */
export interface RandomDef {
  /** A clip is picked afresh for every drop. */
  pool: PoolEntry[];
  /** Chance (0–1) of one drop in each bar. 0.125 averages one every 8 bars. */
  chancePerBar: number;
  /** Volume of the drops, multiplied by the channel's gain. Default 1. */
  gain?: number;
}

export interface ChannelDef {
  name: string;
  /** Pattern length in bars. Default 1. */
  bars?: number;
  slots: SlotDef[];
  /** Bars between variation points. Default 4. */
  varyEveryBars?: number;
  /** If true, a new hit cuts off this channel's previous clip. Default false (clips overlap). */
  choke?: boolean;
  /** Channel volume, 0–1+. Default 1. */
  gain?: number;
  /**
   * Channels naming the same group never sound together. A hit is skipped while
   * another channel in the group is still playing. On the same step, the
   * channel listed first in the song goes first.
   */
  group?: string;
  /**
   * Repeat the same pattern until a slot swaps. Each slot draws its clip, and
   * whether it sounds at all, when the song starts, then draws both again only
   * when it varies. Default false: `chance` is rolled every time round.
   */
  hold?: boolean;
  /**
   * Play only a few of the channel's clips at a time, in turns. All its slots
   * share the cast, which is drawn evenly from their pools. A newcomer takes
   * over the steps of the clip it replaces, so the rhythm carries on.
   */
  cast?: CastDef;
  /** Leave the channel out altogether, while keeping it in the song. Default false. */
  mute?: boolean;
  /** Off-grid drops, as well as any slots. */
  random?: RandomDef;
}

export interface SectionDef {
  name: string;
  /** Length in bars. Keep to multiples of the phrase length so fills still land. */
  bars: number;
  /**
   * Chance (0–1) that each channel plays in this section, decided once as the
   * section starts: 0 is out, 1 is in. Channels not named play.
   */
  channels?: Partial<Record<string, number>>;
}

export interface SwingDef {
  /** Which notes swing: 8 for eighths, 16 for sixteenths. */
  unit: 8 | 16;
  /** Where the off-beat falls within its pair: 0.5 is straight, 0.667 is triplet swing. */
  amount: number;
}

export interface Song {
  id: string;
  bpm: number;
  channels: ChannelDef[];
  /** Played in order, then round again. Leave out to have every channel play throughout. */
  sections?: SectionDef[];
  swing?: SwingDef;
}
