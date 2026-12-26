import type { LoadedClip } from './clip';
import { correction, heardTime, type Lead } from './sync';

/** One muted video element, waiting at its clip's onset or playing. */
export class Film {
  readonly video: HTMLVideoElement;
  /** Paused on the right frame and free to use. */
  ready = false;
  /** Seconds the picture was ahead of its sound, for each frame shown since `play`. */
  errors: number[] = [];
  private loaded: LoadedClip;
  private callback = 0;

  constructor(loaded: LoadedClip) {
    this.loaded = loaded;
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = loaded.url;
    this.video = v;
  }

  /** Play a moment and stop, because some phones won't decode a frame until a video has played. */
  async prime(): Promise<void> {
    const v = this.video;
    if (v.readyState < HTMLMediaElement.HAVE_METADATA) {
      await new Promise<void>((done, fail) => {
        v.addEventListener('loadedmetadata', () => done(), { once: true });
        v.addEventListener('error', () => fail(new Error(`couldn't play ${this.loaded.clip.file}`)), { once: true });
        v.load();
      });
    }
    try {
      await v.play();
    } catch {
      // Not allowed to play yet. Seeking still loads the frame in most browsers.
    }
    await this.rewind();
  }

  /** Go back to the onset and wait there. */
  async rewind(): Promise<void> {
    const v = this.video;
    this.ready = false;
    if (this.callback) v.cancelVideoFrameCallback(this.callback);
    this.callback = 0;
    v.pause();
    v.playbackRate = 1;
    await new Promise<void>((done) => {
      v.addEventListener('seeked', () => done(), { once: true });
      v.currentTime = this.loaded.onset;
    });
    this.ready = true;
  }

  /** Stop or carry on, when the whole piece is paused. */
  hold(held: boolean): void {
    if (held) this.video.pause();
    else this.video.play().catch(() => {});
  }

  /** Start moving, and keep in step with a sound that is heard from `startTime` on the audio clock. */
  play(ctx: AudioContext, startTime: number, lead: Lead): void {
    const v = this.video;
    this.ready = false;
    this.errors = [];
    v.play().catch(() => {}); // rejected if rewound before it began

    const check = (position: number, perf: number) => {
      const wanted = this.loaded.onset + heardTime(ctx, perf) - startTime;
      const error = position - wanted;
      if (!this.errors.length) lead.learn(error);
      this.errors.push(error);
      const fix = correction(error);
      if (fix.action === 'seek') v.currentTime = Math.max(0, wanted);
      else v.playbackRate = fix.action === 'nudge' ? fix.rate : 1;
    };

    if ('requestVideoFrameCallback' in v) {
      const start = v.currentTime;
      const onFrame: VideoFrameRequestCallback = (_now, frame) => {
        // The waiting frame may be reported again as play begins. It says nothing about timing.
        if (frame.mediaTime > start) check(frame.mediaTime, frame.expectedDisplayTime);
        this.callback = v.requestVideoFrameCallback(onFrame);
      };
      this.callback = v.requestVideoFrameCallback(onFrame);
    } else {
      // Older browsers: check a few times a second against the coarser currentTime.
      const el = v as HTMLVideoElement;
      const poll = () => {
        if (this.ready || el.paused) return el.removeEventListener('timeupdate', poll);
        check(el.currentTime, performance.now());
      };
      el.addEventListener('timeupdate', poll);
    }
  }
}

/** Hands out films, keeping a spare of each clip ready so it can overlap itself. */
export class FilmStore {
  private films = new Map<LoadedClip, Film[]>();

  async prepare(loaded: LoadedClip, copies: number): Promise<void> {
    const have = this.films.get(loaded) ?? [];
    this.films.set(loaded, have);
    const fresh = Array.from({ length: Math.max(0, copies - have.length) }, () => new Film(loaded));
    have.push(...fresh);
    await Promise.all(fresh.map((f) => f.prime()));
  }

  /** A film waiting at its onset, or undefined if every copy is busy. */
  take(loaded: LoadedClip): Film | undefined {
    const films = this.films.get(loaded) ?? [];
    const film = films.find((f) => f.ready);
    if (film) film.ready = false;
    // This hit goes without a picture. Make sure the next one doesn't.
    else {
      console.warn(`[retropolis] no film of ${loaded.clip.id} was free`);
      void this.prepare(loaded, films.length + 1);
    }
    return film;
  }
}
