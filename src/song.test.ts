import { describe, expect, it, vi } from 'vitest';
import manifest from '../footage/manifest.json';
import songFile from '../songs/retropolis.json';
import type { Manifest } from './clips/manifest';
import { clipLength } from './player/clip';
import { makeWay, MAX_VOICES } from './player/limit';
import { expandPools, mulberry32, Sequencer, type SeqEvent, type Song } from './sequencer';

type Fire = Extract<SeqEvent, { type: 'fire' }>;
const { clips } = manifest as Manifest;
const byId = new Map(clips.map((c) => [c.id, c]));
const song = expandPools(songFile as Song, clips);
const length = (id: string) => clipLength(byId.get(id)!);

function play(seed: number, bars: number): Fire[] {
  const fires: Fire[] = [];
  const seq = new Sequencer(song, { rng: mulberry32(seed), knownClips: new Set(byId.keys()), clipLength: length, onFire: (e) => fires.push(e) });
  seq.start(0);
  seq.scheduleUntil(bars * seq.barDuration - 1e-6);
  return fires;
}

describe('expandPools', () => {
  const footage = [{ id: 'note-a', category: 'note' }, { id: 'note-b', category: 'note' }, { id: 'fx-c', category: 'fx' }];
  const pool = (p: Song['channels'][0]['slots'][0]['pool']) =>
    expandPools({ id: 't', bpm: 120, channels: [{ name: 'n', slots: [{ step: 0, pool: p }] }] }, footage).channels[0].slots[0].pool;

  it('adds every clip in the category that is not already named', () => {
    expect(pool(['note-b', 'note:*', null])).toEqual(['note-b', { clip: 'note-a', weight: 1 }, null]);
  });

  it('gives each clip the weight of its wildcard', () => {
    expect(pool([{ clip: 'note:*', weight: 2 }])).toEqual([{ clip: 'note-a', weight: 2 }, { clip: 'note-b', weight: 2 }]);
  });
});

describe('makeWay', () => {
  const v = (startTime: number, fadeTime: number, endTime: number, cutTime = Infinity) => ({ startTime, fadeTime, endTime, cutTime });

  it('asks nothing while there is room', () => {
    expect(makeWay([v(0, 1, 2), v(0, 1, 2), v(0, 1, 2)], 1.5)).toBeUndefined();
    expect(makeWay([v(0, 1, 2), v(0, 1, 2), v(0, 1, 2), v(0, 1, 1.4)], 1.5)).toBeUndefined(); // one is over
    expect(makeWay([v(0, 1, 2), v(0, 1, 2), v(0, 1, 2), v(0, 1, 2, 1.5)], 1.5)).toBeUndefined(); // one was just cut
  });

  it('picks the oldest already fading, or failing that the oldest', () => {
    const [a, b, c, d] = [v(0, 5, 6), v(1, 2, 6), v(2, 2.5, 6), v(3, 5, 6)];
    expect(makeWay([d, c, b, a], 3)).toBe(b);
    expect(makeWay([d, c, b, a], 1.5, 2)).toBe(a);
  });
});

describe('the Retropolis song', () => {
  it('names only clips that exist, and uses all the footage', () => {
    const warn = vi.spyOn(console, 'warn');
    const used = new Set([1, 2, 3, 4, 5, 6].flatMap((seed) => play(seed, 224).map((f) => f.clip)));
    expect(warn).not.toHaveBeenCalled();
    expect([...used].sort()).toEqual(clips.map((c) => c.id).sort());
  });

  it('opens with the kettles building up in order', () => {
    expect(play(5, 1).filter((f) => f.channel === 'kettle').map((f) => f.clip)).toEqual(['perc-kettle-1', 'perc-kettle-2', 'perc-kettle-3', 'perc-kettle-4']);
  });

  it('layers clips most of the time, but seldom past the voice limit', () => {
    const seconds = new Array<number>(12).fill(0);
    for (let seed = 1; seed <= 10; seed++) {
      const last = new Map<string, { start: number; end: number }>();
      const voices = play(seed, 224).map((f) => {
        const voice = { start: f.time, end: f.time + length(f.clip) };
        const before = last.get(f.channel);
        if (before && song.channels[f.channelIndex].choke) before.end = Math.min(before.end, f.time);
        last.set(f.channel, voice);
        return voice;
      });
      for (let t = 0, i = 0; t < 224 * (240 / song.bpm); t += 0.05) {
        while (voices[i] && voices[i].start < t - 3) i++;
        let live = 0;
        for (let j = i; voices[j] && voices[j].start <= t; j++) if (voices[j].end > t) live++;
        seconds[live]++;
      }
    }
    const total = seconds.reduce((a, b) => a + b);
    const share = seconds.map((s) => s / total);
    if (process.env.SHOW) console.log(share.map((s) => `${(s * 100).toFixed(1)}%`).join(' '));
    expect(share[0]).toBeLessThan(0.06); // black
    expect(share[0] + share[1]).toBeLessThan(0.3); // nothing overlapping
    expect(share.slice(MAX_VOICES + 1).reduce((a, b) => a + b)).toBeLessThan(0.08);
  });
});
