import { describe, expect, it } from 'vitest';
import { mulberry32 } from './random';
import { Sequencer, type SeqEvent, type SequencerOptions } from './sequencer';
import sketch from './sketch.fixture.json';
import type { ChannelDef, Song } from './types';

type Fire = Extract<SeqEvent, { type: 'fire' }>;
type SectionStart = Extract<SeqEvent, { type: 'section' }>;

// At 120 bpm a step is 0.125 s and a bar is 2 s.
const songOf = (channels: ChannelDef[], extra: Partial<Song> = {}): Song => ({ id: 't', bpm: 120, channels, ...extra });

function run(song: Song, bars: number, opts: SequencerOptions = {}, seed = 1) {
  const fires: Fire[] = [];
  const sections: SectionStart[] = [];
  const seq = new Sequencer(song, {
    rng: mulberry32(seed),
    onFire: (e) => fires.push(e),
    onSection: (e) => sections.push(e),
    ...opts,
  });
  seq.start(0);
  seq.scheduleUntil(bars * seq.barDuration - 1e-9);
  return { fires, sections, seq };
}

const barOf = (e: Fire) => Math.floor((e.time + 1e-9) / 2);
const stepOf = (e: Fire) => Math.round(e.time / 0.125) % 16;

describe('fire chance', () => {
  it('sounds a slot about as often as its chance', () => {
    const { fires } = run(songOf([{ name: 'n', slots: [{ step: 2, pool: ['a'], chance: 0.4 }] }]), 4000);
    expect(fires.length / 4000).toBeGreaterThan(0.37);
    expect(fires.length / 4000).toBeLessThan(0.43);
  });

  it('never sounds at 0 and always sounds at 1', () => {
    const { fires } = run(songOf([{ name: 'n', slots: [{ step: 0, pool: ['a'], chance: 0 }, { step: 4, pool: ['b'], chance: 1 }] }]), 20);
    expect(fires.map((f) => f.clip)).toEqual(Array(20).fill('b'));
  });
});

describe('accents', () => {
  it("reports each hit's own gain, 1 by default", () => {
    const { fires } = run(songOf([{ name: 'p', gain: 0.5, slots: [{ step: 0, pool: ['a'], gain: 1.2 }, { step: 4, pool: ['a'] }] }]), 1);
    expect(fires.map((f) => f.gain)).toEqual([1.2, 1]);
  });
});

describe('exclusive groups', () => {
  const vocal: ChannelDef = { name: 'vocal', group: 'lead', bars: 2, slots: [{ step: 0, pool: ['v'] }] };
  const sting: ChannelDef = { name: 'sting', group: 'lead', slots: [{ step: 0, pool: ['s'] }, { step: 8, pool: ['s'] }] };

  it('skips a hit while another channel in the group is sounding', () => {
    const { fires } = run(songOf([vocal, sting]), 2, { clipLength: (c) => (c === 'v' ? 1.5 : 0.5) });
    expect(fires.map((f) => [f.clip, f.time])).toEqual([['v', 0], ['s', 2], ['s', 3]]);
  });

  it('gives a shared step to the channel listed first', () => {
    const at0 = (channels: ChannelDef[]) => run(songOf(channels), 1, { clipLength: () => 0.5 }).fires[0].clip;
    expect(at0([vocal, sting])).toBe('v');
    expect(at0([sting, vocal])).toBe('s');
  });

  it('lets a hit start exactly as the last one ends', () => {
    const { fires } = run(songOf([vocal, sting]), 1, { clipLength: () => 1 });
    expect(fires.map((f) => f.clip)).toEqual(['v', 's']);
  });

  it('frees the group early when a choke cuts to a shorter clip', () => {
    const lead = (choke: boolean): ChannelDef => ({ name: 'a', group: 'g', choke, slots: [{ step: 0, pool: ['long'] }, { step: 2, pool: ['short'] }] });
    const other: ChannelDef = { name: 'b', group: 'g', slots: [{ step: 4, pool: ['b'] }] };
    const clipLength = (c: string) => (c === 'long' ? 1.5 : 0.1);
    expect(run(songOf([lead(true), other]), 1, { clipLength }).fires.map((f) => f.clip)).toEqual(['long', 'short', 'b']);
    expect(run(songOf([lead(false), other]), 1, { clipLength }).fires.map((f) => f.clip)).toEqual(['long', 'short']);
  });

  it('leaves channels outside the group alone', () => {
    const { fires } = run(songOf([vocal, { name: 'p', slots: [{ step: 0, pool: ['p'] }] }]), 1, { clipLength: () => 9 });
    expect(fires.map((f) => f.clip)).toEqual(['v', 'p']);
  });
});

describe('fills', () => {
  const beat = [0, 4, 8, 12].map((step) => ({ step, pool: ['hit'] }));

  it("fires only in a phrase's last bar and takes over until the bar line", () => {
    const { fires } = run(songOf([{ name: 'p', slots: [...beat, { step: 8, pool: ['roll'], fillEvery: 4 }] }]), 8);
    const inBar = (b: number) => fires.filter((f) => barOf(f) === b).map((f) => `${f.clip}@${stepOf(f)}`);
    expect(inBar(2)).toEqual(['hit@0', 'hit@4', 'hit@8', 'hit@12']);
    expect(inBar(3)).toEqual(['hit@0', 'hit@4', 'roll@8']);
    expect(inBar(4)).toEqual(inBar(2));
    expect(inBar(7)).toEqual(inBar(3));
  });

  it('keeps the ordinary beat when the fill does not sound', () => {
    const { fires } = run(songOf([{ name: 'p', slots: [...beat, { step: 8, pool: ['roll'], fillEvery: 4, chance: 0 }] }]), 4);
    expect(fires.map((f) => f.clip)).toEqual(Array(16).fill('hit'));
  });

  it('prefers the longer phrase when two fills fall in the same bar', () => {
    const fills = [{ step: 12, pool: ['small'], fillEvery: 4 }, { step: 8, pool: ['big'], fillEvery: 8 }];
    const { fires } = run(songOf([{ name: 'p', slots: [...beat, ...fills] }]), 8);
    expect(fires.filter((f) => f.clip !== 'hit').map((f) => [f.clip, barOf(f)])).toEqual([['small', 3], ['big', 7]]);
  });

  it('counts fill steps within the last bar even when the pattern is longer', () => {
    const { fires } = run(songOf([{ name: 'p', bars: 2, slots: [{ step: 4, pool: ['roll'], fillEvery: 4 }] }]), 8);
    expect(fires.map((f) => [barOf(f), stepOf(f)])).toEqual([[3, 4], [7, 4]]);
  });
});

describe('sections', () => {
  const ch = (name: string): ChannelDef => ({ name, slots: [{ step: 0, pool: [name] }] });

  it('drops channels out and brings them back at section boundaries, then loops', () => {
    const song = songOf([ch('a'), ch('b')], { sections: [{ name: 'one', bars: 2, channels: { b: 0 } }, { name: 'two', bars: 1 }] });
    const { fires, sections } = run(song, 6);
    expect(fires.filter((f) => f.clip === 'a').map(barOf)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(fires.filter((f) => f.clip === 'b').map(barOf)).toEqual([2, 5]);
    expect(sections.map((s) => [s.bar, s.name, s.playing.join('')])).toEqual([
      [0, 'one', 'a'],
      [2, 'two', 'ab'],
      [3, 'one', 'a'],
      [5, 'two', 'ab'],
    ]);
  });

  it('decides an in-between chance once per section', () => {
    const { fires } = run(songOf([ch('a')], { sections: [{ name: 's', bars: 4, channels: { a: 0.5 } }] }), 400);
    const perSection = Array(100).fill(0);
    for (const f of fires) perSection[Math.floor(barOf(f) / 4)]++;
    expect(new Set(perSection)).toEqual(new Set([0, 4]));
    expect(perSection.filter(Boolean).length).toBeGreaterThan(30);
    expect(perSection.filter(Boolean).length).toBeLessThan(70);
  });

  it('refuses a section that is not a whole number of bars', () => {
    expect(() => new Sequencer(songOf([ch('a')], { sections: [{ name: 's', bars: 0 }] }))).toThrow(/whole number/);
  });
});

describe('random drops', () => {
  const fx: ChannelDef = { name: 'fx', slots: [], random: { pool: ['x', 'y'], chancePerBar: 0.25, gain: 0.5 } };

  it('lands off the grid at about the given rate', () => {
    const { fires } = run(songOf([fx]), 4000);
    expect(fires.length / 4000).toBeGreaterThan(0.22);
    expect(fires.length / 4000).toBeLessThan(0.28);
    const offGrid = fires.filter((f) => Math.abs(f.time / 0.125 - Math.round(f.time / 0.125)) > 0.01);
    expect(offGrid.length / fires.length).toBeGreaterThan(0.9);
    expect(fires[0]).toMatchObject({ slot: null, gain: 0.5 });
  });

  it('reports everything in time order', () => {
    const { fires } = run(songOf([fx, { name: 'p', slots: [0, 4, 8, 12].map((step) => ({ step, pool: ['p'] })) }]), 200);
    const times = fires.map((f) => f.time);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('stays quiet while its channel is out', () => {
    const song = songOf([{ ...fx, random: { pool: ['x'], chancePerBar: 1 } }], { sections: [{ name: 'out', bars: 2, channels: { fx: 0 } }, { name: 'in', bars: 2 }] });
    expect(run(song, 8).fires.map(barOf)).toEqual([2, 3, 6, 7]);
  });
});

describe('swing', () => {
  const eighths = songOf([{ name: 'n', slots: [0, 2, 4, 6].map((step) => ({ step, pool: ['a'] })) }]);
  const times = (song: Song) => run(song, 1).fires.map((f) => Number(f.time.toFixed(4)));

  it('delays off-beat eighths and leaves the beats alone', () => {
    expect(times({ ...eighths, swing: { unit: 8, amount: 0.6 } })).toEqual([0, 0.3, 0.5, 0.8]);
  });

  it('can swing sixteenths instead', () => {
    const song = songOf([{ name: 'n', slots: [0, 1, 2, 3].map((step) => ({ step, pool: ['a'] })) }], { swing: { unit: 16, amount: 0.6 } });
    expect(times(song)).toEqual([0, 0.15, 0.25, 0.4]);
  });

  it('is straight at 0.5 and refuses less', () => {
    expect(times({ ...eighths, swing: { unit: 8, amount: 0.5 } })).toEqual(times(eighths));
    expect(() => new Sequencer({ ...eighths, swing: { unit: 8, amount: 0.3 } })).toThrow(/swing/);
  });
});

describe('held patterns', () => {
  const held = (extra: Partial<ChannelDef> = {}): Song =>
    songOf([{
      name: 'n',
      hold: true,
      varyEveryBars: 4,
      slots: [0, 2, 4, 6, 8, 10, 12, 14].map((step) => ({ step, pool: ['a', 'b', 'c'], chance: 0.5, varyChance: 0.3 })),
      ...extra,
    }]);
  const bars = (fires: Fire[], count: number) =>
    Array.from({ length: count }, (_, b) => fires.filter((f) => barOf(f) === b).map((f) => `${stepOf(f)}${f.clip}`).join(' '));

  it('repeat exactly between variation points, and change at some of them', () => {
    const played = bars(run(held(), 64).fires, 64);
    played.forEach((bar, b) => expect(bar).toBe(played[b - (b % 4)]));
    expect(new Set(played).size).toBeGreaterThan(4);
  });

  it('open differently from run to run', () => {
    expect(new Set([1, 2, 3, 4, 5].map((seed) => bars(run(held(), 1, {}, seed).fires, 1)[0])).size).toBeGreaterThan(3);
  });
});

describe('casts', () => {
  const clips = ['a', 'b', 'c', 'd', 'e', 'f'];
  const cast = songOf([{
    name: 'n',
    hold: true,
    cast: { size: 2, everyBars: 4, offset: 2 },
    slots: [0, 4, 8, 12].map((step) => ({ step, pool: clips, varyChance: 0 })),
  }]);
  const heard = (seed: number) => {
    const { fires } = run(cast, 200, {}, seed);
    return Array.from({ length: 200 }, (_, b) => fires.filter((f) => barOf(f) === b).map((f) => f.clip));
  };

  it('play so many clips at a time, changing one at a time', () => {
    const bars = heard(1);
    bars.forEach((bar, b) => {
      expect(new Set(bar).size).toBe(2);
      if (!b) return;
      const changed = bar.filter((clip, i) => clip !== bars[b - 1][i]).length;
      expect(changed).toBe(b > 2 && (b - 2) % 4 === 0 ? 2 : 0); // the newcomer takes over two steps
    });
  });

  it('give each clip a turn of the same length, then a rest', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const bars = heard(seed);
      for (const clip of clips) {
        const on = new Set(bars.flatMap((bar, b) => (bar.includes(clip) ? [b] : [])));
        const starts = [...on].filter((b) => !on.has(b - 1) && b > 10 && b < 180);
        expect(starts.length).toBeGreaterThan(0);
        for (const from of starts) {
          for (let b = 0; b < 8; b++) expect(on.has(from + b)).toBe(true);
          for (let b = 1; b <= 8; b++) {
            expect(on.has(from - b)).toBe(false);
            expect(on.has(from + 7 + b)).toBe(false);
          }
        }
      }
    }
  });
});

describe('muted channels', () => {
  it('make no sound, and leave the rest of the run as if they were not there', () => {
    const other: ChannelDef = { name: 'o', slots: [{ step: 0, pool: ['x', 'y'], chance: 0.5 }] };
    const muted: ChannelDef = { name: 'm', mute: true, slots: [{ step: 0, pool: ['a', 'b'], chance: 0.5 }], random: { pool: ['a'], chancePerBar: 0.5 } };
    const strip = (fires: Fire[]) => fires.map((f) => [f.time, f.channel, f.clip]);
    expect(strip(run(songOf([muted, other]), 50).fires)).toEqual(strip(run(songOf([other]), 50).fires));
  });
});

describe('the sketch song from DESIGN.md', () => {
  const song = sketch as Song;
  const lengths: Record<string, number> = { perc: 1.5, note: 1.2, vocal: 2, sting: 3, fx: 1 };
  const clipLength = (clip: string) => lengths[clip.split('-')[0]];
  const bar = 240 / song.bpm;

  it('plays the same run from a seed however it is scheduled, stalls included', () => {
    const whole = run(song, 128, { clipLength }, 7).fires;
    expect(whole.length).toBeGreaterThan(300);
    const pieces: Fire[] = [];
    const seq = new Sequencer(song, { rng: mulberry32(7), clipLength, onFire: (e) => pieces.push(e) });
    seq.start(0);
    const end = 128 * bar - 1e-9;
    for (let now = 0; now < end; now += now > 60 && now < 61 ? 30 : 0.025) seq.scheduleUntil(Math.min(end, now + 0.12), now);
    seq.scheduleUntil(end, end - 0.12);
    // The stalled run misses what fell in the gap, and matches everywhere else.
    const after = (fires: Fire[]) => fires.filter((f) => f.time > 95);
    expect(after(pieces)).toEqual(after(whole));
    expect(pieces.length).toBeLessThan(whole.length);
  });

  it('never puts a voice under a sting', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const lead = run(song, 256, { clipLength }, seed).fires.filter((f) => /^(vocal|sting)/.test(f.clip));
      expect(lead.some((f) => f.channel === 'voices')).toBe(true);
      lead.slice(1).forEach((f, i) => {
        const prev = lead[i];
        if (f.channel !== prev.channel) expect(f.time).toBeGreaterThanOrEqual(prev.time + clipLength(prev.clip) - 1e-9);
      });
    }
  });
});
