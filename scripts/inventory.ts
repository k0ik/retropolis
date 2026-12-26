/**
 * Measures every clip in footage/ and writes footage/manifest.json, a
 * thumbnail per clip and a contact sheet. Needs ffmpeg and ffprobe.
 *
 *   npm run inventory
 *
 * `source` and `adjust` entries already in the manifest are kept.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Manifest, type ManifestClip, type Measured } from '../src/clips/manifest.ts';
import { contactSheet } from './contactSheet.ts';
import { levels, parseName, pictureTimes, soundTimes } from './measure.ts';

const FOOTAGE = join(import.meta.dirname, '..', 'footage');
const THUMBS = join(FOOTAGE, 'thumbs');
const MANIFEST = join(FOOTAGE, 'manifest.json');
const RATE = 48000;
const SMALL = { w: 160, h: 120 };

function run(command: string, args: string[]): Buffer {
  const r = spawnSync(command, args, { maxBuffer: 1 << 30 });
  if (r.error) throw new Error(`couldn't run ${command}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${command} failed: ${r.stderr.toString().trim()}`);
  return r.stdout;
}
const ffmpeg = (...args: string[]) => run('ffmpeg', ['-v', 'error', '-nostdin', ...args]);
const round = (n: number, places = 3) => Number(n.toFixed(places));

function measure(path: string): { measured: Measured; bestFrame: number; level: number[] } {
  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path]).toString());
  const video = probe.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
  const audio = probe.streams.find((s: { codec_type: string }) => s.codec_type === 'audio');
  if (!video || !audio) throw new Error(`${path} needs both picture and sound`);
  const [num, den] = video.r_frame_rate.split('/').map(Number);
  const fps = num / den;

  const pcm = ffmpeg('-i', path, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-');
  const samples = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length));
  const level = levels(samples, RATE);
  const sound = soundTimes(level);
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));

  // Loudest 400 ms (EBU R128 "momentary"). Padding lets very short clips fill the window.
  const r128 = ffmpeg('-i', path, '-af', 'apad=pad_dur=1,ebur128=metadata=1,ametadata=print:key=lavfi.r128.M:file=-', '-vn', '-f', 'null', '-');
  const momentary = [...r128.toString().matchAll(/lavfi\.r128\.M=(-?[\d.]+)/g)].map((m) => Number(m[1]));

  const grey = `scale=${SMALL.w}:${SMALL.h}:flags=area:out_range=full,format=gray`;
  const picture = pictureTimes(ffmpeg('-i', path, '-vf', grey, '-f', 'rawvideo', '-'), SMALL.w * SMALL.h, fps, sound.onset);

  const duration = Number(probe.format.duration);
  return {
    level,
    bestFrame: picture.bestFrame,
    measured: {
      duration: round(duration),
      width: video.width,
      height: video.height,
      fps: round(fps),
      onset: round(sound.onset),
      fadeStart: round(Math.min(duration, Math.max(sound.fadeStart, picture.fadeStart))),
      end: round(Math.min(duration, Math.max(sound.end, picture.end))),
      loudness: round(Math.max(...momentary), 1),
      peak: round(20 * Math.log10(peak), 1),
      black: round(picture.black),
      tail: round(picture.tail),
    },
  };
}

const old: Manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { clips: [] };
const byId = new Map(old.clips.map((c) => [c.id, c]));

const named = readdirSync(FOOTAGE)
  .filter((f) => /\.mp4$/i.test(f))
  .map((file) => ({ file, ...parseName(file) }))
  .sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
named.forEach((c, i) => {
  if (c.id === named[i - 1]?.id) throw new Error(`"${named[i - 1].file}" and "${c.file}" both give the id "${c.id}"`);
});

rmSync(THUMBS, { recursive: true, force: true });
mkdirSync(THUMBS, { recursive: true });
const soundLevels = new Map<string, number[]>();
const clips: ManifestClip[] = named.map(({ file, id, category }) => {
  const path = join(FOOTAGE, file);
  const { measured, bestFrame, level } = measure(path);
  ffmpeg('-i', path, '-vf', `select=eq(n\\,${bestFrame}),scale=320:-2`, '-frames:v', '1', '-q:v', '4', '-y', join(THUMBS, `${id}.jpg`));
  soundLevels.set(id, level);
  const kept = byId.get(id);
  return {
    id,
    file,
    category,
    source: kept?.source ?? { collection: '', title: '', url: '', licence: '' },
    measured,
    adjust: kept?.adjust ?? {},
  };
});

writeFileSync(MANIFEST, JSON.stringify({ clips } satisfies Manifest, null, 2) + '\n');
writeFileSync(join(FOOTAGE, 'contact-sheet.html'), contactSheet(clips, soundLevels));

console.table(
  Object.fromEntries(
    clips.map(({ id, measured: m }) => [
      id,
      { onset: m.onset, sounds: round(m.end - m.onset), fadeStart: m.fadeStart, end: m.end, LUFS: m.loudness, black: m.black, tail: m.tail },
    ]),
  ),
);
const list = (what: string, found: string[]) => found.length && console.log(`${what} (${found.length}): ${found.join(', ')}`);
list('No source or licence', clips.filter((c) => !(c.source.collection || c.source.url) || !c.source.licence).map((c) => c.id));
list('Film not identified', clips.filter((c) => !c.source.title).map((c) => c.id));
list('Not faded to black', clips.filter((c) => c.measured.tail > 0.03).map((c) => c.id));
list('In the old manifest but no longer in footage/', old.clips.filter((c) => !soundLevels.has(c.id)).map((c) => c.id));
