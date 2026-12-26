import { CATEGORIES, type Category } from '../src/clips/manifest.ts';

/** Clip id and category from a filename. The spelling is kept as it is. */
export function parseName(file: string): { id: string; category: Category } {
  const name = file.replace(/\.[^.]+$/, '').toLowerCase();
  const id = name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  const category = CATEGORIES.find((c) => c === name.split('-')[0].trim());
  if (!category || id === category || !name.includes('-')) {
    throw new Error(`"${file}" should be named "<category> - <name>", with a category of ${CATEGORIES.join(', ')}`);
  }
  return { id, category };
}

/** Length of one sound level reading, in seconds. */
export const WINDOW = 0.005;
/** A sound counts as started, or still going, within this many dB of its loud level. */
const PRESENT_DB = 12;
/** A sound counts as gone this many dB below its loud level. */
const GONE_DB = 40;
/** A frame counts as black below this mean brightness (0–1). */
const DARK = 0.01;
/** The picture is fading once it stays below this share of its usual brightness. */
const FADING = 0.8;

const percentile = (values: ArrayLike<number>, p: number): number => {
  const sorted = Array.from(values).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0;
};

/** Sound level in dBFS for each window. */
export function levels(samples: Float32Array, rate: number): number[] {
  const size = Math.round(rate * WINDOW);
  const out: number[] = [];
  for (let i = 0; i < samples.length; i += size) {
    const part = samples.subarray(i, i + size);
    let sum = 0;
    for (const s of part) sum += s * s;
    out.push(10 * Math.log10(sum / part.length + 1e-12));
  }
  return out;
}

export interface SoundTimes {
  onset: number;
  fadeStart: number;
  end: number;
}

/**
 * When the sound starts, starts to go and is gone. It is judged against the
 * clip's own loud level, so film hiss before a hit doesn't count as the hit.
 */
export function soundTimes(level: number[]): SoundTimes {
  const loud = percentile(level, 0.9);
  const present = (v: number) => v >= loud - PRESENT_DB;
  return {
    onset: Math.max(0, level.findIndex(present)) * WINDOW,
    fadeStart: (level.findLastIndex(present) + 1) * WINDOW,
    end: (level.findLastIndex((v) => v >= loud - GONE_DB) + 1) * WINDOW,
  };
}

export interface PictureTimes {
  fadeStart: number;
  end: number;
  black: number;
  tail: number;
  /** Frame with the most contrast between the sound's start and the fade. */
  bestFrame: number;
}

/** `frames` holds 8-bit full-range grey pictures of `size` pixels, back to back. */
export function pictureTimes(frames: Uint8Array, size: number, fps: number, onset: number): PictureTimes {
  const count = Math.floor(frames.length / size);
  const frame = (i: number) => frames.subarray(i * size, (i + 1) * size);
  const mean: number[] = [];
  const contrast: number[] = [];
  for (let i = 0; i < count; i++) {
    let sum = 0;
    let squares = 0;
    for (const v of frame(i)) {
      sum += v;
      squares += v * v;
    }
    mean.push(sum / size / 255);
    contrast.push(squares / size - (sum / size) ** 2);
  }
  const usual = percentile(mean.filter((m) => m > DARK), 0.5);
  const lastLit = mean.findLastIndex((m) => m >= usual * FADING);
  const lastSeen = mean.findLastIndex((m) => m > DARK);
  const from = Math.min(Math.ceil(onset * fps), Math.max(0, lastLit));
  let bestFrame = from;
  for (let i = from; i <= lastLit; i++) if (contrast[i] > contrast[bestFrame]) bestFrame = i;
  const lit = mean.flatMap((m, i) => (m >= usual * 0.9 ? [percentile(frame(i), 0.02) / 255] : []));
  return {
    fadeStart: (lastLit + 1) / fps,
    end: (lastSeen + 1) / fps,
    black: percentile(lit, 0.5),
    tail: mean.at(-1) ?? 0,
    bestFrame,
  };
}
