import { describe, expect, it, vi } from 'vitest';
import manifest from '../footage/manifest.json';
import songFile from '../songs/retropolis.json';
import type { Manifest } from './clips/manifest';
import { clipLength } from './player/clip';
import { DRUMS, drumLength, renderDrum } from './player/drums';
import { makeWay, MAX_VOICES } from './player/limit';
import { firstHits } from './songPlayer';
import { expandPools, mulberry32, Sequencer, type SeqEvent, type Song } from './sequencer';

type Fire = Extract<SeqEvent, { type: 'fire' }>;
const { clips } = manifest as Manifest;
const byId = new Map(clips.map((c) => [c.id, c]));
const song = expandPools(songFile as Song, clips);
const length = (id: string) => (DRUMS.includes(id) ? drumLength(id) : clipLength(byId.get(id)!));
const known = new Set([...byId.keys(), ...DRUMS]);

function play(seed: number, bars: number): Fire[] {
  const fires: Fire[] = [];
  const seq = new Sequencer(song, { rng: mulberry32(seed), knownClips: known, clipLength: length, onFire: (e) => fires.push(e) });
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
  it('names only clips that exist, and uses all the footage but the muted percussion', () => {
    const warn = vi.spyOn(console, 'warn');
    const used = new Set(Array.from({ length: 20 }, (_, i) => i + 1).flatMap((seed) => play(seed, 256).map((f) => f.clip)));
    expect(warn).not.toHaveBeenCalled();
    const percussion = ['perc-cork-pop', 'perc-crash', 'perc-crash-car', 'perc-crash-car-two'];
    const wanted = clips.filter((c) => c.category !== 'perc' || percussion.includes(c.id)).map((c) => c.id);
    expect([...used].sort()).toEqual([...wanted, ...DRUMS].sort());
  });

  it('keeps a steady kick and snare: k&s& kks&', () => {
    const { stepDuration } = new Sequencer(song);
    const bar = play(5, 1).filter((f) => DRUMS.includes(f.clip)).map((f) => `${Math.floor(f.time / stepDuration + 1e-6)} ${f.clip}`);
    expect(bar).toEqual(['0 drum-kick', '4 drum-snare', '8 drum-kick', '10 drum-kick', '12 drum-snare']);
  });

  it('changes only a little from one 8 bars to the next', () => {
    // Within a section, since channels come and go between them.
    const phrase = (fires: Fire[], bar: number) => {
      const from = bar * new Sequencer(song).barDuration;
      const to = from + 8 * new Sequencer(song).barDuration;
      return new Set(fires.filter((f) => f.slot !== null && f.time >= from - 1e-6 && f.time < to - 1e-6 && !DRUMS.includes(f.clip) && f.channel !== 'scratches').map((f) => `${(f.time - from).toFixed(2)} ${f.clip}`));
    };
    let kept = 0;
    let all = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const fires = play(seed, 64);
      // The two halves of the feature, and of the climax.
      for (const [first, second] of [[16, 24], [40, 48]]) {
        const [before, after] = [phrase(fires, first), phrase(fires, second)];
        kept += [...after].filter((hit) => before.has(hit)).length;
        all += after.size;
      }
    }
    expect(kept / all).toBeGreaterThan(0.6);
    expect(kept / all).toBeLessThan(0.98);
    if (process.env.SHOW) console.log(`kept ${((100 * kept) / all).toFixed(0)}%`);
  });

  it('lets no horn stay longer than 32 bars at a time', () => {
    const { barDuration } = new Sequencer(song);
    for (let seed = 1; seed <= 10; seed++) {
      const notes = play(seed, 256).filter((f) => f.channel === 'horns');
      for (const clip of new Set(notes.map((f) => f.clip))) {
        const bars = notes.filter((f) => f.clip === clip).map((f) => Math.floor(f.time / barDuration + 1e-6));
        let since = bars[0];
        bars.forEach((bar, i) => {
          if (i && bar - bars[i - 1] > 32) since = bar; // back from a rest
          expect(bar - since).toBeLessThan(32);
        });
      }
    }
  });

  it('layers clips most of the time, but seldom past the voice limit', () => {
    const seconds = new Array<number>(12).fill(0);
    for (let seed = 1; seed <= 10; seed++) {
      const last = new Map<string, { start: number; end: number }>();
      const voices = play(seed, 256).filter((f) => !DRUMS.includes(f.clip)).map((f) => {
        const voice = { start: f.time, end: f.time + length(f.clip) };
        const before = last.get(f.channel);
        if (before && song.channels[f.channelIndex].choke) before.end = Math.min(before.end, f.time);
        last.set(f.channel, voice);
        return voice;
      });
      for (let t = 0, i = 0; t < 256 * (240 / song.bpm); t += 0.05) {
        while (voices[i] && voices[i].start < t - 3) i++;
        let live = 0;
        for (let j = i; voices[j] && voices[j].start <= t; j++) if (voices[j].end > t) live++;
        seconds[live]++;
      }
    }
    const total = seconds.reduce((a, b) => a + b);
    const share = seconds.map((s) => s / total);
    if (process.env.SHOW) console.log(share.map((s) => `${(s * 100).toFixed(1)}%`).join(' '));
    expect(share[0]).toBeLessThan(0.12); // black, as the drums have no picture
    expect(share[0] + share[1]).toBeLessThan(0.5); // nothing overlapping
    expect(share.slice(MAX_VOICES + 1).reduce((a, b) => a + b)).toBeLessThan(0.08);
  });
});

describe('firstHits', () => {
  it('knows when each clip of a run is first needed, soonest first', () => {
    const used = clips.filter((c) => play(1, 1024).some((f) => f.clip === c.id));
    const first = firstHits(song, used, 7);
    const run = play(7, 64).filter((f) => !DRUMS.includes(f.clip));
    for (const { clip } of run) expect(first.get(clip)).toBeCloseTo(run.find((f) => f.clip === clip)!.time, 9);
    const times = [...first.values()];
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(first.size).toBe(used.length);
  });
});

describe('the synthesised drums', () => {
  it('start and end in silence, and peak just under full scale', () => {
    for (const name of DRUMS) {
      const samples = renderDrum(name, 48000);
      expect(samples.length).toBe(Math.round(drumLength(name) * 48000));
      expect(Math.abs(samples[0])).toBeLessThan(0.01);
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.01);
      expect(Math.max(...samples.map(Math.abs))).toBeCloseTo(0.9, 5);
    }
  });
});
