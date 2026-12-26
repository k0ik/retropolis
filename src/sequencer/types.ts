/** Song JSON format. See DESIGN.md, "Sequencer and playback". */

/** A pool entry: a clip id, `null` for a rest, or either with a weight. */
export type PoolEntry = string | null | { clip: string | null; weight?: number };

export interface SlotDef {
  /** Step within the channel's pattern: 0 to bars × 16 − 1. */
  step: number;
  /** Clips this slot can play. The first is what it starts on. */
  pool: PoolEntry[];
  /** Chance (0–1) that the slot swaps clip at each variation point. Default 0.5. */
  varyChance?: number;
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
}

export interface Song {
  id: string;
  bpm: number;
  channels: ChannelDef[];
}
