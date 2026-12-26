import { clipLength, DRUMS, drumLength, heardTime, NOTICE, type LoadedClip, type Player, type Voice } from './player';
import { mulberry32, Sequencer, type SeqEvent, type Song } from './sequencer';

type SectionStart = Extract<SeqEvent, { type: 'section' }>;

/** One run of a song: the sequencer's hits, played by the player. */
export class SongPlayer {
  readonly seed: number;
  readonly seq: Sequencer;
  private player: Player;
  private sections: SectionStart[] = [];
  private lastVoice = new Map<number, Voice>();

  constructor(player: Player, song: Song, library: Map<string, LoadedClip>, seed: number) {
    this.player = player;
    this.seed = seed;
    this.seq = new Sequencer(song, {
      rng: mulberry32(seed),
      knownClips: new Set([...library.keys(), ...DRUMS]),
      clipLength: (id) => (DRUMS.includes(id) ? drumLength(id) : clipLength(library.get(id)!.clip)),
      onFire: (e) => {
        const channel = song.channels[e.channelIndex];
        const level = (channel.gain ?? 1) * e.gain;
        if (DRUMS.includes(e.clip)) return player.strike(e.clip, e.time, level);
        if (channel.choke) this.lastVoice.get(e.channelIndex)?.cut(e.time);
        const voice = player.fire(library.get(e.clip)!, e.time, level);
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
