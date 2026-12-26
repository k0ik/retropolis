import { mulberry32 } from '../sequencer';

/**
 * A plain kick and snare, synthesised, to hold down the beat until there is
 * footage for them. Sound only. Songs name them like clips.
 */

interface Drum {
  /** Seconds it sounds for. */
  length: number;
  /** One sample, given the time since the hit and a noise value, both free to use or ignore. */
  sample: (t: number, noise: number) => number;
}

const TAU = 2 * Math.PI;
const decay = (t: number, seconds: number) => Math.exp(-t / seconds);

const drums: Record<string, Drum> = {
  'drum-kick': {
    length: 0.4,
    sample: (t) => {
      // The pitch falls from 185 to 55 Hz. This is its phase, not its frequency.
      const cycles = 55 * t + 130 * 0.03 * (1 - decay(t, 0.03));
      // Overdriven, so it still speaks on small speakers.
      return Math.tanh(2.5 * Math.sin(TAU * cycles) * decay(t, 0.11));
    },
  },
  'drum-snare': {
    length: 0.3,
    sample: (t, noise) => {
      const drumhead = Math.sin(TAU * 185 * t) * decay(t, 0.05) + 0.6 * Math.sin(TAU * 330 * t) * decay(t, 0.035);
      return 0.6 * drumhead + 0.7 * noise * decay(t, 0.075);
    },
  },
};

/** The names songs can use. */
export const DRUMS: readonly string[] = Object.keys(drums);

export function drumLength(name: string): number {
  return drums[name].length;
}

/** A drum's samples, peaking just under full scale. The same every time. */
export function renderDrum(name: string, sampleRate: number): Float32Array<ArrayBuffer> {
  const { length, sample } = drums[name];
  const out = new Float32Array(Math.round(length * sampleRate));
  const rng = mulberry32(1);
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate;
    const edges = Math.min(1, t / 0.001, (length - t) / 0.02); // no clicks
    out[i] = sample(t, rng() * 2 - 1) * edges;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  return out.map((x) => (x / peak) * 0.9);
}
