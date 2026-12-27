/** Below this the eye can't tell, and it is about one film frame. */
export const CLOSE = 0.04;
/** Up to here a picture catches up by changing speed. Beyond it, it has to jump. */
export const FAR = 0.5;
/** Seconds a middling nudge takes to close the gap. */
const CLOSE_OVER = 0.25;
/** The slowest and fastest a picture may run while it is nudged. */
const SLOWEST = 0.5;
const FASTEST = 2;
/** Seconds to leave a picture alone after a correction, so its effect can be seen. */
const SETTLE = 0.1;

export type Correction = { action: 'none' } | { action: 'nudge'; rate: number; seconds: number } | { action: 'seek' };

/** What to do about a picture that is `error` seconds ahead of its sound (negative: behind). */
export function correction(error: number): Correction {
  const size = Math.abs(error);
  if (size <= CLOSE) return { action: 'none' };
  if (size > FAR) return { action: 'seek' };
  const rate = Math.min(FASTEST, Math.max(SLOWEST, 1 - error / CLOSE_OVER));
  return { action: 'nudge', rate, seconds: size / Math.abs(rate - 1) };
}

/**
 * Keeps one showing of a picture in step, touching it as little as it can.
 * On a phone, jumping or changing speed can itself hold the picture up. Correcting
 * every frame would then make each correction the cause of the next.
 */
export class Steering {
  private busyUntil = -Infinity;
  private rate = 1;
  private sought = false;

  /** What to change now, if anything: a new speed, or a jump to the right place. `now` is in seconds. */
  steer(error: number, now: number): { rate?: number; seek?: true } {
    if (now < this.busyUntil) return {};
    if (this.rate !== 1) {
      this.rate = 1;
      this.busyUntil = now + SETTLE;
      return { rate: 1 };
    }
    let fix = correction(error);
    if (fix.action === 'seek') {
      if (!this.sought) {
        this.sought = true;
        this.busyUntil = now + SETTLE;
        return { seek: true };
      }
      fix = correction(Math.sign(error) * FAR); // one jump was not enough, so another won't be
    }
    if (fix.action !== 'nudge') return {};
    this.rate = fix.rate;
    this.busyUntil = now + fix.seconds;
    return { rate: fix.rate };
  }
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
    this.seconds = Math.min(0.5, Math.max(0, this.seconds - firstError * 0.4));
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
