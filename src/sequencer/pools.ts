import type { PoolEntry, Song } from './types';

/**
 * Replace wildcards such as "sting:*" with every clip in that category that
 * the pool doesn't already name, so new footage joins a song by itself.
 */
export function expandPools(song: Song, clips: { id: string; category: string }[]): Song {
  const expand = (pool: PoolEntry[]): PoolEntry[] => {
    const id = (e: PoolEntry) => (e !== null && typeof e === 'object' ? e.clip : e);
    const named = new Set(pool.map(id));
    return pool.flatMap((entry) => {
      const category = id(entry)?.match(/^(.+):\*$/)?.[1];
      if (!category) return [entry];
      const weight = entry !== null && typeof entry === 'object' ? (entry.weight ?? 1) : 1;
      return clips.filter((c) => c.category === category && !named.has(c.id)).map((c) => ({ clip: c.id, weight }));
    });
  };
  return {
    ...song,
    channels: song.channels.map((ch) => ({
      ...ch,
      slots: ch.slots.map((s) => ({ ...s, pool: expand(s.pool) })),
      random: ch.random && { ...ch.random, pool: expand(ch.random.pool) },
    })),
  };
}
