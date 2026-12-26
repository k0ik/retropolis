import { startBench } from './bench';
import { Player, Screen, type Blend } from './player';
import { prefetchSong, startSong } from './song';

/**
 * ?seed=1234 replays a run, ?blend=lighten changes the blend, ?greys leaves
 * each clip's black as it is, ?mono shows colour clips in black and white, ?sync
 * shows how well picture and sound agree, and ?bench opens the test bench.
 */
const params = new URLSearchParams(location.search);
const bench = params.has('bench');
const button = document.getElementById('start') as HTMLButtonElement;
const hint = button.querySelector('.hint') as HTMLElement;

if (!bench) prefetchSong();

// Browsers only allow sound after a click or a tap.
button.addEventListener('click', async () => {
  button.disabled = true;
  hint.textContent = 'Loading…';
  try {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.resume();
    const screen = new Screen(document.getElementById('screen') as HTMLCanvasElement);
    const blend: Blend = params.get('blend') === 'lighten' ? 'lighten' : 'screen';
    screen.blend = blend;
    screen.deepBlack = !params.has('greys');
    screen.mono = params.has('mono');
    const player = new Player(ctx, screen);
    if (bench) await startBench(player);
    else await startSong(player, (done, total) => (hint.textContent = `Loading ${done} of ${total}`));
    button.remove();
  } catch (error) {
    console.error(error);
    hint.textContent = `Something went wrong: ${error instanceof Error ? error.message : error}`;
  }
});
