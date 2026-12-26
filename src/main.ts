import { startBench } from './bench';
import { Player, Screen } from './player';

const button = document.getElementById('start') as HTMLButtonElement;
const hint = button.querySelector('.hint') as HTMLElement;

// Browsers only allow sound after a click or a tap.
button.addEventListener('click', async () => {
  button.disabled = true;
  hint.textContent = 'Loading…';
  try {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.resume();
    const player = new Player(ctx, new Screen(document.getElementById('screen') as HTMLCanvasElement));
    await startBench(player);
    button.remove();
  } catch (error) {
    console.error(error);
    hint.textContent = `Something went wrong: ${error instanceof Error ? error.message : error}`;
  }
});
