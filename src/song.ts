import songFile from '../songs/retropolis.json';
import { clips, fetchClip } from './clips/library';
import type { ManifestClip } from './clips/manifest';
import { Loader } from './loader';
import { loadClip, SyncMeter, type LoadedClip, type Player } from './player';
import { expandPools, randomSeed, type Song } from './sequencer';
import { firstHits, SongPlayer } from './songPlayer';

export const song = expandPools(songFile as Song, clips);

/** The clips the song can reach. */
export const songClips: ManifestClip[] = (() => {
  const pools = song.channels.filter((ch) => !ch.mute).flatMap((ch) => [...ch.slots.map((s) => s.pool), ch.random?.pool ?? []]);
  const ids = new Set(pools.flat().map((e) => (e !== null && typeof e === 'object' ? e.clip : e)));
  return clips.filter((c) => ids.has(c.id));
})();

/** A run can begin once the clips heard in its first so many seconds are loaded. The rest load as it plays. */
const HEAD_START = 20;

const loader = new Loader<LoadedClip>(async (id) => {
  const clip = songClips.find((c) => c.id === id)!;
  // Decoding needs no permission to play sound, so it can start before the button is pressed.
  return loadClip(new OfflineAudioContext(2, 1, 48000), clip, await fetchClip(clip));
});

/** Load a run's clips in the order it plays them. Returns those it needs before it can begin. */
function loadFor(seed: number): string[] {
  const first = firstHits(song, songClips, seed);
  loader.want(first.keys());
  return [...first].filter(([, time]) => time < HEAD_START).map(([id]) => id);
}

const asked = Number(new URLSearchParams(location.search).get('seed'));
const firstSeed = Number.isInteger(asked) && asked > 0 ? asked : randomSeed();

/** Start downloading before anyone presses start. */
export function prefetchSong(): void {
  loadFor(firstSeed);
}

/** How long the controls stay up after the last touch or movement. */
const CONTROLS_FOR = 3000;

export async function startSong(player: Player, onProgress: (done: number, total: number) => void): Promise<void> {
  const { ctx, screen } = player;
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

  await loader.ready(loadFor(firstSeed), onProgress);

  // ---- Runs ----

  let run: SongPlayer;
  const begin = (seed: number) => {
    player.stop();
    run = new SongPlayer(player, song, songClips, loader.loaded, seed);
    run.start(ctx.currentTime + 1); // a breath of black, while the first films load
    const url = new URL(location.href);
    url.searchParams.set('seed', String(seed));
    history.replaceState(null, '', url);
  };
  begin(firstSeed);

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
  let nextSeed = firstSeed;
  const newRun = async () => {
    if (paused) await setPaused(false);
    const seed = (nextSeed = randomSeed());
    // The old run plays on meanwhile. If a clip can't be had, the new one does without it.
    await loader.ready(loadFor(seed)).catch(() => {});
    if (seed === nextSeed) begin(seed); // unless yet another was asked for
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
    meter?.drew(perf);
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
