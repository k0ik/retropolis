import songFile from '../songs/retropolis.json';
import { clips, fetchClip } from './clips/library';
import type { ManifestClip } from './clips/manifest';
import { loadClip, SyncMeter, type LoadedClip, type Player } from './player';
import { expandPools, randomSeed, type Song } from './sequencer';
import { SongPlayer } from './songPlayer';

export const song = expandPools(songFile as Song, clips);

/** The clips the song can reach. */
export const songClips: ManifestClip[] = (() => {
  const pools = song.channels.filter((ch) => !ch.mute).flatMap((ch) => [...ch.slots.map((s) => s.pool), ch.random?.pool ?? []]);
  const ids = new Set(pools.flat().map((e) => (e !== null && typeof e === 'object' ? e.clip : e)));
  return clips.filter((c) => ids.has(c.id));
})();

const files = new Map<ManifestClip, Promise<ArrayBuffer>>();

/** Start downloading before anyone presses start. */
export function prefetchSong(): void {
  for (const clip of songClips) {
    const file = fetchClip(clip);
    file.catch(() => {}); // reported when the song starts
    files.set(clip, file);
  }
}

/** How long the controls stay up after the last touch or movement. */
const CONTROLS_FOR = 3000;

export async function startSong(player: Player, onProgress: (done: number, total: number) => void): Promise<void> {
  const { ctx, screen } = player;
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

  let done = 0;
  onProgress(done, songClips.length);
  const library = new Map<string, LoadedClip>();
  await Promise.all(
    songClips.map(async (clip) => {
      library.set(clip.id, await loadClip(ctx, clip, await (files.get(clip) ?? fetchClip(clip))));
      onProgress(++done, songClips.length);
    }),
  );

  // ---- Runs ----

  let run: SongPlayer;
  const begin = (seed: number) => {
    player.stop();
    run = new SongPlayer(player, song, library, seed);
    run.start(ctx.currentTime + 1); // a breath of black, while the first films load
    const url = new URL(location.href);
    url.searchParams.set('seed', String(seed));
    history.replaceState(null, '', url);
  };
  const asked = Number(new URLSearchParams(location.search).get('seed'));
  begin(Number.isInteger(asked) && asked > 0 ? asked : randomSeed());

  // ---- Controls ----

  const controls = byId('controls');
  const pauseButton = byId<HTMLButtonElement>('pause');
  const fullButton = byId<HTMLButtonElement>('full');
  const where = byId('where');
  const meter = new URLSearchParams(location.search).has('sync') ? new SyncMeter(50) : undefined;
  player.onDone = (voice) => meter?.add(voice);
  let paused = false;

  const setPaused = async (value: boolean) => {
    paused = value;
    pauseButton.textContent = paused ? 'Play' : 'Pause';
    if (paused) await player.pause();
    else await player.resume();
    showControls();
  };
  const newRun = async () => {
    if (paused) await setPaused(false);
    begin(randomSeed());
  };
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  };

  let hideAt = 0;
  const showControls = () => {
    controls.hidden = false;
    document.body.classList.remove('idle');
    hideAt = performance.now() + CONTROLS_FOR;
  };
  const hideControls = () => {
    controls.hidden = true;
    document.body.classList.add('idle');
  };

  pauseButton.addEventListener('click', () => void setPaused(!paused));
  byId('again').addEventListener('click', () => void newRun());
  fullButton.addEventListener('click', toggleFull);
  fullButton.hidden = !document.fullscreenEnabled; // iPhones have no full screen for pages
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') showControls();
  });
  controls.addEventListener('pointerdown', showControls);
  controls.addEventListener('focusin', showControls);
  screen.canvas.addEventListener('click', () => (controls.hidden ? showControls() : hideControls()));
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const onButton = e.target instanceof HTMLButtonElement;
    if (e.key === ' ' && !onButton) {
      e.preventDefault();
      void setPaused(!paused);
    } else if (e.key.toLowerCase() === 'r') void newRun();
    else if (e.key.toLowerCase() === 'f' && document.fullscreenEnabled) toggleFull();
    else if (e.key === 'Tab') showControls();
  });

  // ---- Staying awake ----

  const stayAwake = () => navigator.wakeLock?.request('screen').catch(() => {});
  void stayAwake();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    void stayAwake(); // the browser drops the lock when the page is hidden
    if (!paused && ctx.state !== 'running') void player.resume(); // e.g. after a phone call
  });

  // ---- Clock ----

  setInterval(() => {
    player.tidy();
    run.tick();
  }, 25);

  const frame = (perf: number) => {
    player.frame(perf);
    if (!controls.hidden) {
      const { section, bar } = run.position();
      const text = `Bar ${bar}, ${section}. Run ${run.seed}${meter ? `. ${meter.summary()}` : ''}`;
      if (where.textContent !== text) where.textContent = text;
      if (!paused && !meter && perf > hideAt) hideControls();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  showControls();
}
