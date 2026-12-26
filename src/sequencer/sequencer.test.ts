import { describe, expect, it } from 'vitest';
import { mulberry32 } from './random';
import { Sequencer } from './sequencer';
import type { Song } from './types';

const song: Song = {
  id: 't',
  bpm: 120,
  channels: [
    { name: 'kick', slots: [{ step: 0, pool: ['a'], varyChance: 0 }, { step: 8, pool: ['a'], varyChance: 0 }] },
    {
      name: 'bass',
      bars: 2,
      varyEveryBars: 2,
      slots: [
        { step: 0, pool: ['A'], varyChance: 0 },
        { step: 16, pool: ['Z', 'Y', null], varyChance: 1 },
      ],
    },
  ],
};

function run(s: Song, bars: number, seed = 1) {
  const fires: { bar: number; step: number; channel: string; clip: string }[] = [];
  const swaps: { bar: number; from: string | null; to: string | null }[] = [];
  const seq = new Sequencer(s, {
    rng: mulberry32(seed),
    onFire: (e) => fires.push({ bar: Math.floor((e.time + 1e-9) / seq.barDuration), step: Math.round(e.time / seq.stepDuration) % 16, channel: e.channel, clip: e.clip }),
    onSwap: (e) => swaps.push({ bar: e.bar, from: e.from, to: e.to }),
  });
  seq.start(0);
  seq.scheduleUntil(bars * seq.barDuration - 1e-9);
  return { fires, swaps, seq };
}

describe('Sequencer', () => {
  it('fires slots on their steps at 16 steps per bar', () => {
    const { fires, seq } = run(song, 1);
    expect(seq.stepDuration).toBeCloseTo(0.125);
    expect(fires.filter((f) => f.channel === 'kick').map((f) => f.step)).toEqual([0, 8]);
  });

  it('plays a multi-bar pattern: bar 1 → A, bar 2 → Z', () => {
    const { fires } = run(song, 2);
    const bass = fires.filter((f) => f.channel === 'bass');
    expect(bass).toEqual([
      { bar: 0, step: 0, channel: 'bass', clip: 'A' },
      { bar: 1, step: 0, channel: 'bass', clip: 'Z' },
    ]);
  });

  it('swaps only on variation bars and never repeats the current clip', () => {
    const { swaps } = run(song, 16, 42);
    expect(swaps.length).toBe(7); // bars 2, 4, … 14 with varyChance 1
    for (const s of swaps) {
      expect(s.bar % 2).toBe(0);
      expect(s.to).not.toBe(s.from);
    }
  });

  it('treats null as a rest', () => {
    const rest: Song = { id: 'r', bpm: 120, channels: [{ name: 'x', slots: [{ step: 0, pool: [null, 'a'], varyChance: 0 }] }] };
    expect(run(rest, 4).fires).toEqual([]);
  });

  it('is repeatable from a seed, and seeds differ', () => {
    const a = run(song, 64, 7).swaps.map((s) => s.to).join();
    expect(run(song, 64, 7).swaps.map((s) => s.to).join()).toBe(a);
    expect(run(song, 64, 8).swaps.map((s) => s.to).join()).not.toBe(a);
  });

  it('honours weights', () => {
    const weighted: Song = {
      id: 'w',
      bpm: 120,
      channels: [{ name: 'x', varyEveryBars: 1, slots: [{ step: 0, pool: ['a', { clip: 'b', weight: 9 }, 'c'], varyChance: 1 }] }],
    };
    const { swaps } = run(weighted, 4000, 3);
    // Leaving a, the pick is b (weight 9) or c (weight 1).
    const fromA = swaps.filter((s) => s.from === 'a');
    const toB = fromA.filter((s) => s.to === 'b').length / fromA.length;
    expect(toB).toBeGreaterThan(0.85);
    expect(toB).toBeLessThan(0.95);
  });

  it('drops stale hits after a stall but keeps time', () => {
    const fires: number[] = [];
    const seq = new Sequencer(song, { onFire: (e) => fires.push(e.time) });
    seq.start(0);
    seq.scheduleUntil(4.1, 4.0); // now = 4 s: everything before 3.95 s is dropped
    expect(fires.every((t) => t >= 3.95)).toBe(true);
    expect(seq.nextStep).toBe(Math.ceil(4.1 / seq.stepDuration));
  });
});
