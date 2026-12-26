/** The most clips on screen at once. */
export const MAX_VOICES = 4;

interface Timed {
  startTime: number;
  endTime: number;
  fadeTime: number;
  /** When it was cut short, or Infinity. */
  cutTime: number;
}

/**
 * Which voice should make way for a new one at `when`: the oldest that is
 * already fading, or the oldest of all. undefined while there is room.
 */
export function makeWay<T extends Timed>(voices: readonly T[], when: number, max = MAX_VOICES): T | undefined {
  const live = voices.filter((v) => v.startTime <= when && when < v.endTime && v.cutTime > when).sort((a, b) => a.startTime - b.startTime);
  if (live.length < max) return undefined;
  return live.find((v) => v.fadeTime <= when) ?? live[0];
}
