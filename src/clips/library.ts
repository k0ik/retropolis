import manifest from '../../footage/manifest.json';
import type { Manifest, ManifestClip } from './manifest';

const urls = import.meta.glob<string>('/footage/*.{mp4,MP4}', { eager: true, query: '?url', import: 'default' });

export const clips = (manifest as Manifest).clips;

export function clipById(id: string): ManifestClip | undefined {
  return clips.find((c) => c.id === id);
}

/** Fetch a clip's file. */
export async function fetchClip(clip: ManifestClip): Promise<ArrayBuffer> {
  const response = await fetch(clipUrl(clip));
  if (!response.ok) throw new Error(`${response.status} fetching ${clip.file}`);
  return response.arrayBuffer();
}

function clipUrl(clip: ManifestClip): string {
  const url = urls[`/footage/${clip.file}`];
  if (!url) throw new Error(`${clip.file} is in the manifest but not in footage/. Run npm run inventory.`);
  return url;
}
