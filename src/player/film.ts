import type { LoadedClip } from './clip';
import { heardTime, Steering, type Lead } from './sync';

/** One muted video element. It can hold any clip, but only one at a time. */
export class Film {
  readonly video = document.createElement('video');
  /** Held by a voice, from when its hit is scheduled until it is over. */
  taken = false;
  /** Showing the right clip: waiting at its onset, or playing. */
  ready = false;
  /** When it was last let go, to reuse the longest idle first. */
  idleSince = 0;
  /** Seconds the picture was ahead of its sound, for each frame shown since `play`. */
  errors: number[] = [];
  loaded: LoadedClip | undefined;
  /** The browser wouldn't let the picture move. Phones saving power do this. */
  refused = false;
  /** The browser stopped the picture part-way. */
  stopped = false;
  /** Frames can be told apart, so a frame already drawn needn't be copied again. */
  private counted = false;
  private fresh = true;
  private playing = false;
  private held = false;
  private callback = 0;
  /** Counts loads, so that a step belonging to an earlier clip is ignored. */
  private turn = 0;

  constructor() {
    const v = this.video;
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.addEventListener('loadedmetadata', () => void this.wake());
    v.addEventListener('seeked', () => {
      if (!this.playing && this.loaded && v.currentSrc === this.loaded.url) this.ready = true;
    });
    v.addEventListener('pause', () => {
      if (this.playing && !this.held && !v.ended) this.stopped = true;
    });
    v.addEventListener('error', () => console.error(`[retropolis] couldn't play ${this.loaded?.clip.file}`, v.error));
  }

  /** Call during a click or tap. Phones saving power only play videos touched by one. */
  unlock(): void {
    this.video.load();
  }

  /** Whether there may be a frame that hasn't been drawn yet. Asking marks it as drawn. */
  takeFrame(): boolean {
    const fresh = this.fresh || !this.counted;
    this.fresh = false;
    return fresh;
  }

  /** Take it for a clip, which is ready at once if it is the one already here. */
  take(loaded: LoadedClip): void {
    this.taken = true;
    if (this.loaded === loaded) return;
    this.turn++;
    this.ready = false;
    this.loaded = loaded;
    this.video.src = loaded.url; // leads to loadedmetadata, then wake, then seeked
  }

  /** Let it go, and wait at the onset in case the same clip is wanted again. */
  release(): void {
    this.taken = false;
    this.idleSince = performance.now();
    this.errors = [];
    this.counted = false;
    const v = this.video;
    if (this.callback) v.cancelVideoFrameCallback(this.callback);
    this.callback = 0;
    if (!this.playing) return; // never used, so still at its onset or on its way there
    this.playing = false;
    this.ready = false;
    v.pause();
    v.playbackRate = 1;
    this.rewind();
  }

  /** Play a moment first, because some phones won't decode a frame until a video has played. */
  private async wake(): Promise<void> {
    const turn = this.turn;
    try {
      await this.video.play();
    } catch {
      // Not allowed to play yet. Seeking still loads the frame in most browsers.
    }
    if (turn !== this.turn) return;
    this.video.pause();
    this.rewind();
  }

  private rewind(): void {
    this.video.currentTime = this.loaded!.onset;
  }

  /** Stop or carry on, when the whole piece is paused. */
  hold(held: boolean): void {
    if (!this.playing) return;
    this.held = held;
    if (held) this.video.pause();
    else this.video.play().catch(() => {});
  }

  /** Start moving, and keep in step with a sound that is heard from `startTime` on the audio clock. */
  play(ctx: AudioContext, startTime: number, lead: Lead): void {
    const v = this.video;
    const { onset } = this.loaded!;
    this.playing = true;
    this.errors = [];
    this.refused = this.stopped = this.held = false;
    v.play().catch((e: DOMException) => {
      this.refused = e.name === 'NotAllowedError'; // otherwise, let go before it began
    });
    const steering = new Steering();

    const check = (position: number, perf: number) => {
      const wanted = onset + heardTime(ctx, perf) - startTime;
      const error = position - wanted;
      if (!this.errors.length) lead.learn(error);
      this.errors.push(error);
      const { rate, seek } = steering.steer(error, perf / 1000);
      if (seek) v.currentTime = Math.max(0, wanted);
      if (rate) v.playbackRate = rate;
    };

    if ('requestVideoFrameCallback' in v) {
      const start = v.currentTime;
      const onFrame: VideoFrameRequestCallback = (_now, frame) => {
        this.fresh = true;
        // The waiting frame may be reported again as play begins. It says nothing about timing.
        if (frame.mediaTime > start) {
          this.counted = true;
          check(frame.mediaTime, frame.expectedDisplayTime);
        }
        this.callback = v.requestVideoFrameCallback(onFrame);
      };
      this.callback = v.requestVideoFrameCallback(onFrame);
    } else {
      // Older browsers: check a few times a second against the coarser currentTime.
      const el = v as HTMLVideoElement;
      const poll = () => {
        if (!this.playing) return el.removeEventListener('timeupdate', poll);
        check(el.currentTime, performance.now());
      };
      el.addEventListener('timeupdate', poll);
    }
  }
}

/**
 * The page's video elements. Browsers limit how many there may be (about 40 on
 * some phones), so there are a few, and each hit borrows one ahead of time.
 */
export class FilmStore {
  private films: Film[] = [];
  private max: number;

  constructor(max = 16) {
    this.max = max;
  }

  /** Make every film now, during a click or tap, so that phones let them all play. */
  unlock(): void {
    while (this.films.length < this.max) this.films.push(new Film());
    for (const film of this.films) film.unlock();
  }

  /** Borrow a film for a clip, preferably one that already holds it. undefined if all are out. */
  take(loaded: LoadedClip): Film | undefined {
    const idle = this.films.filter((f) => !f.taken);
    let film = idle.find((f) => f.loaded === loaded && f.ready) ?? idle.find((f) => f.loaded === loaded) ?? idle.find((f) => !f.loaded);
    if (!film && this.films.length < this.max) this.films.push((film = new Film()));
    film ??= idle.sort((a, b) => a.idleSince - b.idleSince)[0];
    if (!film) console.warn(`[retropolis] every film was out, so ${loaded.clip.id} has no picture`);
    film?.take(loaded);
    return film;
  }
}
