import type { ManifestClip } from './clips/manifest';
import { clipLength, DRUMS, drumLength, heardTime, NOTICE, type LoadedClip, type Player, type Voice } from './player';
import { mulberry32, Sequencer, type SeqEvent, type SequencerOptions, type Song } from './sequencer';

type SectionStart = Extract<SeqEvent, { type: 'section' }>;

/** What the sequencer needs for a run, apart from what to do with its hits. The clips needn't be loaded. */
function runOptions(clips: readonly ManifestClip[], seed: number): SequencerOptions {
  const lengths = new Map([...clips.map((c) => [c.id, clipLength(c)] as const), ...DRUMS.map((d) => [d, drumLength(d)] as const)]);
  return { rng: mulberry32(seed), knownClips: new Set(lengths.keys()), clipLength: (id) => lengths.get(id)! };
}

/** How far to look ahead for clips' first hits, in bars. */
const LOOK_AHEAD = 1024;

/**
 * When each clip is first heard in a run, in seconds from its start, soonest
 * first. A seed always plays the same run, so it can be played through in
 * advance. Clips not heard for a very long time come last, at Infinity.
 */
export function firstHits(song: Song, clips: readonly ManifestClip[], seed: number): Map<string, number> {
  const first = new Map<string, number>();
  const seq = new Sequencer(song, {
    ...runOptions(clips, seed),
    onFire: (e) => {
      if (!first.has(e.clip) && !DRUMS.includes(e.clip)) first.set(e.clip, e.time);
    },
  });
  seq.start(0);
  for (let bar = 8; bar <= LOOK_AHEAD && first.size < clips.length; bar += 8) seq.scheduleUntil(bar * seq.barDuration);
  for (const { id } of clips) if (!first.has(id)) first.set(id, Infinity);
  return first;
}

/** One run of a song: the sequencer's hits, played by the player. */
export class SongPlayer {
  readonly seed: number;
  readonly seq: Sequencer;
  private player: Player;
  private sections: SectionStart[] = [];
  private lastVoice = new Map<number, Voice>();

  /** `library` may still be filling up. A hit whose clip hasn't arrived is passed over. */
  constructor(player: Player, song: Song, clips: readonly ManifestClip[], library: ReadonlyMap<string, LoadedClip>, seed: number) {
    this.player = player;
    this.seed = seed;
    this.seq = new Sequencer(song, {
      ...runOptions(clips, seed),
      onFire: (e) => {
        const channel = song.channels[e.channelIndex];
        const level = (channel.gain ?? 1) * e.gain;
        if (DRUMS.includes(e.clip)) return player.strike(e.clip, e.time, level);
        const loaded = library.get(e.clip);
        if (!loaded) return console.warn(`[retropolis] ${e.clip} hasn't loaded in time, so a hit is missed`);
        if (channel.choke) this.lastVoice.get(e.channelIndex)?.cut(e.time);
        const voice = player.fire(loaded, e.time, level);
        this.lastVoice.set(e.channelIndex, voice);
      },
      onSection: (e) => this.sections.push(e),
    });
  }

  start(when: number): void {
    this.seq.start(when);
    this.tick();
  }

  /** Schedule what is coming up. Call often. */
  tick(): void {
    const { ctx } = this.player;
    if (ctx.state !== 'running') return;
    // Timers in a hidden tab slow to about one a second, so look further ahead.
    const ahead = document.hidden ? NOTICE + 1 : NOTICE;
    this.seq.scheduleUntil(ctx.currentTime + ahead, ctx.currentTime);
  }

  /** What is being heard now, for display. Bars count from 1. */
  position(): { section: string; bar: number } {
    const heard = heardTime(this.player.ctx);
    while (this.sections.length > 1 && this.sections[1].time <= heard) this.sections.shift();
    return { section: this.sections[0]?.name ?? '', bar: Math.max(0, this.seq.barAt(heard)) + 1 };
  }
}
