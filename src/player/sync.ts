/** Below this the eye can't tell, and it is about one film frame. */
export const CLOSE = 0.04;
/** Beyond this, jumping is less noticeable than catching up. */
export const FAR = 0.15;
/** Seconds over which a nudge closes the gap. */
const CLOSE_OVER = 0.25;

export type Correction = { action: 'none' } | { action: 'nudge'; rate: number } | { action: 'seek' };

/** What to do about a picture that is `error` seconds ahead of its sound (negative: behind). */
export function correction(error: number): Correction {
  const size = Math.abs(error);
  if (size <= CLOSE) return { action: 'none' };
  if (size > FAR) return { action: 'seek' };
  return { action: 'nudge', rate: 1 - error / CLOSE_OVER };
}

/**
 * How early to start pictures so they are moving when their sound is heard.
 * It learns from how late or early each one turned out.
 */
export class Lead {
  seconds = 0.05;
  learn(firstError: number): void {
    // Too big to be start-up delay: a stall, which says nothing about the next hit.
    if (Math.abs(firstError) > FAR) return;
    this.seconds = Math.min(0.2, Math.max(0, this.seconds - firstError * 0.3));
  }
}

/**
 * The audio-clock time being heard at `perf` (a performance.now() time),
 * allowing for the delay between the audio clock and the speakers.
 */
export function heardTime(ctx: AudioContext, perf = performance.now()): number {
  const estimate = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
  if (ctx.state !== 'running') return estimate;
  const stamp = ctx.getOutputTimestamp?.();
  if (!stamp?.contextTime || !stamp.performanceTime) return estimate;
  const heard = stamp.contextTime + (perf - stamp.performanceTime) / 1000;
  return Math.abs(heard - estimate) < 0.5 ? heard : estimate; // some browsers report nonsense
}
