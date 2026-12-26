import type { ManifestClip } from '../src/clips/manifest.ts';
import { WINDOW } from './measure.ts';

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const NAMES = { perc: 'Percussion', note: 'Notes', sting: 'Stings', vocal: 'Vocals', fx: 'Effects' };

/** One page showing every clip: thumbnail, sound, and what was measured. All clips share a time scale. */
export function contactSheet(clips: ManifestClip[], soundLevels: Map<string, number[]>): string {
  const longest = Math.max(...clips.map((c) => c.measured.duration));
  const x = (t: number) => ((t / longest) * 320).toFixed(1);

  const card = (c: ManifestClip) => {
    const m = c.measured;
    const bars = (soundLevels.get(c.id) ?? [])
      .map((db, i) => {
        const h = Math.max(0, (db + 50) / 45) * 22;
        const t = i * WINDOW;
        const heard = t >= m.onset && t < m.end;
        return `<rect x="${x(t)}" y="${(24 - h).toFixed(1)}" width="1" height="${(2 * h).toFixed(1)}" class="${heard ? 'on' : 'off'}"/>`;
      })
      .join('');
    return `<figure>
<img src="thumbs/${encodeURIComponent(c.id)}.jpg" alt="">
<svg viewBox="0 0 320 48">${bars}<line x1="${x(m.onset)}" x2="${x(m.onset)}" y1="0" y2="48" class="onset"/><line x1="${x(m.fadeStart)}" x2="${x(m.fadeStart)}" y1="0" y2="48" class="fade"/></svg>
<figcaption><b>${escape(c.id)}</b>
<span>plays ${(m.end - m.onset).toFixed(2)} s · skips ${Math.round(m.onset * 1000)} ms · ${m.loudness} LUFS</span></figcaption>
</figure>`;
  };

  const groups = Object.entries(NAMES)
    .map(([category, name]) => ({ name, members: clips.filter((c) => c.category === category) }))
    .filter((g) => g.members.length)
    .map((g) => `<h2>${g.name}</h2><div class="grid">${g.members.map(card).join('\n')}</div>`);

  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Retropolis contact sheet</title>
<style>
body { margin: 0; padding: 28px; background: #000; color: #ddd; font: 14px/1.45 system-ui, sans-serif; }
h1 { font-size: 24px; margin: 0; } h2 { font-size: 17px; margin: 26px 0 10px; }
p { margin: 4px 0 0; color: #aaa; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 18px; }
figure { margin: 0; } img { width: 100%; display: block; aspect-ratio: 4/3; outline: 1px solid #333; } svg { width: 100%; display: block; margin-top: 6px; }
b, span { display: block; } span { color: #aaa; font-size: 12.5px; }
.on { fill: #ddd; } .off { fill: #555; } .onset { stroke: #ffb000; stroke-width: 1.5; } .fade { stroke: #58a6ff; stroke-width: 1.5; }
.key-onset { color: #ffb000; display: inline; } .key-fade { color: #58a6ff; display: inline; }
</style>
<h1>Retropolis contact sheet</h1>
<p>${clips.length} clips. Sound is drawn to one time scale, ${longest.toFixed(2)} s wide. <span class="key-onset">Orange</span>: where playback starts. <span class="key-fade">Blue</span>: where the fade begins.</p>
${groups.join('\n')}
</html>
`;
}
