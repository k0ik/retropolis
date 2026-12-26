/** The clip manifest, footage/manifest.json. See DESIGN.md, "Footage and the manifest". */

export const CATEGORIES = ['perc', 'note', 'sting', 'vocal', 'fx'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Where a clip came from. Entered by hand; blank until known. */
export interface Source {
  /** The archive or collection it was found in. */
  collection: string;
  /** The film itself, and its own page, where known. */
  title: string;
  url: string;
  licence: 'public-domain' | 'CC0-1.0' | '';
}

/** Written by the inventory script. Times are in seconds, brightness is 0–1. */
export interface Measured {
  duration: number;
  width: number;
  height: number;
  fps: number;
  /** When the sound starts. Playback begins here. */
  onset: number;
  /** When both picture and sound are on their way out. */
  fadeStart: number;
  /** When both are gone, or the end of the file. */
  end: number;
  /** Loudest 400 ms, in LUFS. */
  loudness: number;
  /** Highest sample, in dBFS. */
  peak: number;
  /** Brightness of the darkest part of the picture, while it is fully lit. */
  black: number;
  /** Brightness of the last frame. Above 0, the clip stops before its fade reaches black. */
  tail: number;
}

/** Corrections by hand. Anything here wins over what was measured. */
export interface Adjust {
  onset?: number;
  gain?: number;
  fit?: 'square' | 'contain' | 'cover';
  x?: number;
  y?: number;
  scale?: number;
}

export interface ManifestClip {
  id: string;
  file: string;
  category: Category;
  source: Source;
  measured: Measured;
  adjust: Adjust;
}

export interface Manifest {
  clips: ManifestClip[];
}
