import type { ManifestClip } from '../clips/manifest';
import { silence } from './silence';

/** Loudness every clip is brought to, in LUFS, before the song's own mix. */
const TARGET_LUFS = -18;
/** Never turn a clip up so far that its peak passes this, in dBFS. */
const PEAK_CEILING = -1;

/** A clip fetched and decoded, ready to play. Times are positions in the file, in seconds. */
export interface LoadedClip {
  clip: ManifestClip;
  buffer: AudioBuffer;
  /** Local URL of the film without its sound, so seeking never touches the network. */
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

/** Decode a clip's sound and make its picture ready. Uses up `bytes`, the clip's file. */
export async function loadClip(ctx: BaseAudioContext, clip: ManifestClip, bytes: ArrayBuffer): Promise<LoadedClip> {
  const url = URL.createObjectURL(new Blob([silence(bytes)], { type: 'video/mp4' }));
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
