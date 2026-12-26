import { describe, expect, it } from 'vitest';
import { levels, parseName, pictureTimes, soundTimes } from './measure.ts';

describe('parseName', () => {
  it('takes the id and category from the filename, however it is spaced', () => {
    expect(parseName('perc - Kettle truck roll.mp4')).toEqual({ id: 'perc-kettle-truck-roll', category: 'perc' });
    expect(parseName('sting-callaiope.mp4')).toEqual({ id: 'sting-callaiope', category: 'sting' });
    expect(parseName('vocal -  brand x (2).MP4')).toEqual({ id: 'vocal-brand-x-2', category: 'vocal' });
  });

  it('refuses names without a known category', () => {
    for (const name of ['drum - kettle.mp4', 'kettle.mp4', 'perc.mp4', 'perc - .mp4']) expect(() => parseName(name)).toThrow(/category/);
  });
});

describe('soundTimes', () => {
  const RATE = 48000;
  /** A tone in stretches of [seconds, amplitude]. */
  const tone = (...parts: [number, number][]) =>
    Float32Array.from(parts.flatMap(([s, amp]) => Array.from({ length: Math.round(s * RATE) }, (_, i) => amp * Math.sin(i * 0.2))));

  it('skips hiss before the hit and finds the fade and the end', () => {
    const t = soundTimes(levels(tone([0.1, 0.005], [0.5, 0.5], [0.2, 0.05], [0.3, 0]), RATE));
    expect(t.onset).toBeCloseTo(0.1, 2);
    expect(t.fadeStart).toBeCloseTo(0.6, 2);
    expect(t.end).toBeCloseTo(0.8, 2);
  });

  it('starts at once when the sound does', () => {
    expect(soundTimes(levels(tone([0.4, 0.5]), RATE)).onset).toBe(0);
  });
});

describe('pictureTimes', () => {
  /** Four-pixel frames: one pixel stays darker than the rest. */
  const film = (...brightness: number[]) => Uint8Array.from(brightness.flatMap((b) => [b * 0.1, b, b, b]));

  it('finds the fade, the end and the black level', () => {
    const p = pictureTimes(film(200, 200, 200, 200, 200, 100, 50, 0, 0, 0), 4, 10, 0);
    expect(p).toMatchObject({ fadeStart: 0.5, end: 0.7, tail: 0 });
    expect(p.black).toBeCloseTo(20 / 255, 2);
  });

  it('reports a clip that stops before it reaches black', () => {
    expect(pictureTimes(film(200, 200, 200, 100), 4, 10, 0).tail).toBeGreaterThan(0.2);
  });

  it('takes its thumbnail from after the onset and before the fade', () => {
    const p = pictureTimes(film(0, 40, 200, 200, 90, 0), 4, 10, 0.2);
    expect([2, 3]).toContain(p.bestFrame);
  });
});
