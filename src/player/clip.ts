import type { ManifestClip } from '../clips/manifest';

/** Loudness every clip is brought to, in LUFS, before the song's own mix. */
const TARGET_LUFS = -18;
/** Never turn a clip up so far that its peak passes this, in dBFS. */
const PEAK_CEILING = -1;

/** A clip fetched and decoded, ready to play. Times are positions in the file, in seconds. */
export interface LoadedClip {
  clip: ManifestClip;
  buffer: AudioBuffer;
  /** Local URL of the film, so seeking never touches the network. */
  url: string;
  onset: number;
  fadeStart: number;
  end: number;
  gain: number;
}

/** Volume that brings a clip to the common loudness, times any correction by hand. */
export function clipGain({ measured, adjust }: ManifestClip): number {
  const db = Math.min(TARGET_LUFS - measured.loudness, PEAK_CEILING - measured.peak);
  return 10 ** (db / 20) * (adjust.gain ?? 1);
}

/** Seconds a clip sounds for once fired. */
export function clipLength({ measured, adjust }: ManifestClip): number {
  return measured.end - (adjust.onset ?? measured.onset);
}

/** Fetch a clip once, for both its sound and its picture. */
export async function loadClip(ctx: BaseAudioContext, clip: ManifestClip, src: string): Promise<LoadedClip> {
  const response = await fetch(src);
  if (!response.ok) throw new Error(`${response.status} fetching ${clip.file}`);
  const bytes = await response.arrayBuffer();
  const url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
  const buffer = await ctx.decodeAudioData(bytes); // takes the bytes, so the blob comes first
  const { measured, adjust } = clip;
  return {
    clip,
    buffer,
    url,
    onset: adjust.onset ?? measured.onset,
    fadeStart: measured.fadeStart,
    end: measured.end,
    gain: clipGain(clip),
  };
}
