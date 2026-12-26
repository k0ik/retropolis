import { clipById, clips, clipUrl } from './clips/library';
import { loadClip, type Blend, type LoadedClip, type Player, type Voice } from './player';

/**
 * The test bench: loops up to three clips over one bar, each starting on its
 * own beat, to judge sync and blending by eye and ear.
 *
 * ?layers=a,b,c picks the clips (leave one empty for none), ?blend=lighten
 * the blend, and ?metronome adds a click on every beat.
 */

const BEAT = 60 / 98;
const BEATS_PER_BAR = 4;
/** The beat each layer starts on, counted from 0. */
const LAYER_BEATS = [0, 1, 2];
const DEFAULT_LAYERS = ['sting-pondering-reeds', 'perc-kettle-3', 'sting-trumpet-moose'];
const HITS_MEASURED = 20;

export async function startBench(player: Player): Promise<void> {
  const { ctx, screen } = player;
  const form = document.getElementById('bench') as HTMLFormElement;
  const params = new URLSearchParams(location.search);
  const control = <T extends Element>(name: string) => form.elements.namedItem(name) as unknown as T;
  const blend = control<HTMLSelectElement>('blend');
  const deepBlack = control<HTMLInputElement>('deepBlack');
  const metronome = control<HTMLInputElement>('metronome');
  const output = control<HTMLOutputElement>('sync');

  const loading = new Map<string, Promise<LoadedClip>>();
  const load = (id: string): Promise<LoadedClip> => {
    let p = loading.get(id);
    if (!p) {
      const clip = clipById(id);
      if (!clip) return Promise.reject(new Error(`there is no clip called "${id}"`));
      p = loadClip(ctx, clip, clipUrl(clip)).then(async (loaded) => {
        await player.prepare(loaded);
        return loaded;
      });
      loading.set(id, p);
    }
    return p;
  };

  // ---- Controls ----

  const asked = params.get('layers')?.split(',') ?? DEFAULT_LAYERS;
  const layers: (LoadedClip | undefined)[] = [];
  const menus = LAYER_BEATS.map((beat, i) => {
    const label = document.createElement('label');
    const menu = document.createElement('select');
    menu.add(new Option('None', ''));
    for (const c of clips) menu.add(new Option(c.id, c.id));
    menu.value = clipById(asked[i])?.id ?? '';
    menu.addEventListener('change', () => void choose(i));
    label.append(`Beat ${beat + 1}`, menu);
    document.getElementById('layers')!.append(label);
    return menu;
  });

  async function choose(i: number): Promise<void> {
    const id = menus[i].value;
    const loaded = id ? await load(id) : undefined;
    if (menus[i].value === id) layers[i] = loaded; // unless changed again meanwhile
    hits = [];
  }

  blend.value = params.get('blend') === 'lighten' ? 'lighten' : 'screen';
  metronome.checked = params.has('metronome');
  const applyLook = () => {
    screen.blend = blend.value as Blend;
    screen.deepBlack = deepBlack.checked;
  };
  blend.addEventListener('change', applyLook);
  deepBlack.addEventListener('change', applyLook);
  form.addEventListener('submit', (e) => e.preventDefault());
  applyLook();

  // ---- Sync readout ----

  /** For each recent hit, the largest gap between picture and sound, in seconds. */
  let hits: number[] = [];
  player.onDone = (voice: Voice) => {
    if (document.hidden || !voice.film?.errors.length) return;
    hits.push(Math.max(...voice.film.errors.map(Math.abs)));
    hits = hits.slice(-HITS_MEASURED);
    const sorted = [...hits].sort((a, b) => a - b);
    const ms = (s: number) => Math.round(s * 1000);
    output.value = `Picture and sound: usually within ${ms(sorted[sorted.length >> 1])} ms, at worst ${ms(sorted.at(-1)!)} ms, over ${hits.length} hits. Tap the picture to hide this.`;
  };

  // ---- Clock ----

  await Promise.all(menus.map((_, i) => choose(i)));

  const click = (when: number, strong: boolean) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = strong ? 1760 : 1175;
    gain.gain.setValueAtTime(0.25, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.04);
    osc.connect(gain).connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.05);
  };

  const start = ctx.currentTime + 0.2;
  let beat = 0;
  const schedule = () => {
    player.tidy();
    if (ctx.state !== 'running' || document.hidden) return;
    const now = ctx.currentTime;
    for (; start + beat * BEAT < now + 0.25; beat++) {
      const when = start + beat * BEAT;
      if (when < now) continue; // passed while the page was hidden
      const inBar = beat % BEATS_PER_BAR;
      if (metronome.checked) click(when, inBar === 0);
      layers.forEach((loaded, i) => {
        if (loaded && LAYER_BEATS[i] === inBar) player.fire(loaded, when);
      });
    }
  };
  setInterval(schedule, 25);

  const frame = (perf: number) => {
    player.frame(perf);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  form.hidden = false;
  screen.canvas.addEventListener('click', () => (form.hidden = !form.hidden));
}
