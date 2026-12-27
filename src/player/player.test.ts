import { describe, expect, it } from 'vitest';
import type { ManifestClip, Measured } from '../clips/manifest';
import { clipGain, clipLength } from './clip';
import { place } from './fit';
import { correction, Lead, Steering } from './sync';

const clip = (measured: Partial<Measured>, adjust = {}): ManifestClip => ({
  id: 'x',
  file: 'x.mp4',
  category: 'fx',
  source: { collection: '', title: '', url: '', licence: '' },
  measured: { duration: 1, width: 640, height: 480, fps: 30, onset: 0.1, fadeStart: 0.8, end: 0.9, loudness: -18, peak: -6, black: 0, tail: 0, ...measured },
  adjust,
});

describe('clip volume and length', () => {
  it('brings clips to the same loudness', () => {
    expect(clipGain(clip({}))).toBeCloseTo(1);
    expect(clipGain(clip({ loudness: -12 }))).toBeCloseTo(0.501, 2);
  });

  it('never turns one up past its peak ceiling', () => {
    expect(clipGain(clip({ loudness: -40, peak: -7 }))).toBeCloseTo(1.995, 2); // +6 dB, not +22
  });

  it('lets corrections by hand win', () => {
    expect(clipGain(clip({}, { gain: 0.5 }))).toBeCloseTo(0.5);
    expect(clipLength(clip({}))).toBeCloseTo(0.8);
    expect(clipLength(clip({}, { onset: 0.2 }))).toBeCloseTo(0.7);
  });
});

describe('sync', () => {
  it('leaves small errors, nudges middling ones and seeks past big ones', () => {
    expect(correction(0.03)).toEqual({ action: 'none' });
    expect(correction(0.6)).toEqual({ action: 'seek' });
    expect(correction(0.1)).toMatchObject({ action: 'nudge', rate: 0.6, seconds: 0.25 }); // ahead: slow down
    expect(correction(-0.1)).toMatchObject({ action: 'nudge', rate: 1.4 }); // behind: speed up
  });

  it('never runs a picture faster than double or slower than half speed', () => {
    expect(correction(-0.5)).toEqual({ action: 'nudge', rate: 2, seconds: 0.5 });
    expect(correction(0.5)).toEqual({ action: 'nudge', rate: 0.5, seconds: 1 });
  });

  it('corrects once, then waits to see the effect', () => {
    const s = new Steering();
    expect(s.steer(-0.3, 0)).toEqual({ rate: 2 });
    expect(s.steer(-0.2, 0.1)).toEqual({}); // still catching up
    expect(s.steer(0, 0.31)).toEqual({ rate: 1 });
    expect(s.steer(-0.1, 0.35)).toEqual({}); // settling
    expect(s.steer(0.01, 0.5)).toEqual({});
  });

  it('jumps once at most, then only changes speed', () => {
    const s = new Steering();
    expect(s.steer(-1, 0)).toEqual({ seek: true });
    expect(s.steer(-1, 0.05)).toEqual({});
    expect(s.steer(-0.6, 0.3)).toEqual({ rate: 2 });
  });

  it('learns how slowly a phone starts its films', () => {
    const lead = new Lead();
    for (let i = 0; i < 10; i++) lead.learn(lead.seconds - 0.3); // each takes 0.3 s to start
    expect(lead.seconds).toBeCloseTo(0.3, 1);
  });

  it('learns to start earlier when pictures come late, and ignores stalls', () => {
    const lead = new Lead();
    const before = lead.seconds;
    lead.learn(-2);
    expect(lead.seconds).toBe(before);
    lead.learn(-0.05);
    expect(lead.seconds).toBeGreaterThan(before);
  });
});

describe('fit', () => {
  const film = { width: 640, height: 480 };

  it('shows the whole height in landscape, with black at the sides', () => {
    expect(place({ width: 1600, height: 900 }, film)).toMatchObject({ halfWidth: 0.75, halfHeight: 1 });
  });

  it('fills the width with the centre square in portrait', () => {
    const p = place({ width: 390, height: 780 }, film);
    expect(p.halfHeight).toBeCloseTo(0.5);
    expect(p.halfWidth).toBeCloseTo(4 / 3);
  });

  it('can show the whole frame or fill the screen instead', () => {
    expect(place({ width: 480, height: 960 }, film, { fit: 'contain' })).toMatchObject({ halfWidth: 1, halfHeight: 0.375 });
    expect(place({ width: 480, height: 960 }, film, { fit: 'cover' }).halfHeight).toBeCloseTo(1);
  });

  it('moves down and right for positive x and y', () => {
    expect(place({ width: 1000, height: 1000 }, film, { x: 0.1, y: 0.1 })).toMatchObject({ x: 0.2, y: -0.2 });
  });
});
