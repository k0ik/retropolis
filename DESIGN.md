# Retropolis: design

## Concept

Retropolis is a browser piece that plays short vintage film clips as the notes of a randomised step sequencer. Each clip is a sound and its picture together: a kettle drum being struck, a horn player's single note, a line of speech. The sequencer fires them on a beat grid, and every few bars any slot may swap its clip for another from its pool. The piece runs forever, is never the same twice, and always keeps time.

The model is the generative Flash music video of the 1990s, rebuilt with found footage. The pictures are black and white, full screen, and glow through one another like multiple exposures.

It shares a sequencer with its sibling, [musicbox](https://github.com/k0ik/musicbox) ("Coyote"), and nothing else. Coyote draws hand-keyframed vector shapes. Retropolis has its own look, names and clip format.

| Term | Meaning |
| --- | --- |
| Clip | One film file, with sound and picture played as a unit |
| Category | What a clip is for: `perc`, `note`, `sting`, `vocal` or `fx`, taken from its filename |
| Channel | A lane of the song, such as the kettle or the horns |
| Slot | One firing position in a channel, with its own pool and current clip |
| Phrase | 4 or 8 bars, ending in a possible fill |
| Section | 8 or 16 bars in which some channels sit out |
| Run | One performance, repeatable from its seed |

## Footage and the manifest

Clips live in `footage/` under Kirk's own filenames, `<category> - <name>.mp4`. They are 1280×960, black and white, mostly 1–3 s long, with sound, and already faded to black.

**Ids come from filenames.** Lowercase the name, drop the extension, treat everything before the first hyphen as the category, and turn each run of other characters into one hyphen. So `perc - Kettle 2.mp4` becomes `perc-kettle-2`, and `sting-callaiope.mp4` becomes `sting-callaiope`. Spelling is never corrected, because songs refer to the id. Two files that give the same id, or an unknown category, stop the script with an error.

`footage/manifest.json` has one entry per clip:

```json
{
  "id": "perc-kettle-2",
  "file": "perc - Kettle 2.mp4",
  "category": "perc",
  "source": {
    "title": "Title of the film",
    "url": "https://…",
    "licence": "public-domain"
  },
  "measured": {
    "duration": 1.84,
    "fps": 24,
    "onset": 0.083,
    "fadeStart": 1.1,
    "end": 1.72,
    "loudness": -19.4,
    "peak": -3.1,
    "black": 0.02
  },
  "adjust": {
    "onset": 0.09,
    "gain": 1.1,
    "fit": "square",
    "x": 0,
    "y": 0,
    "scale": 1
  }
}
```

| Field | Meaning |
| --- | --- |
| `source` | Where the clip came from. `licence` is `public-domain` or `CC0-1.0`. Entered by hand. The script lists clips that lack it and never guesses. |
| `measured` | Written by the inventory script, and overwritten each time it runs |
| `onset` | Seconds of silence before the sound starts. Playback begins here, so the hit lands on the beat. |
| `fadeStart`, `end` | When the fade to black begins, and when picture and sound are both gone |
| `loudness`, `peak` | Loudness of the clip's loudest part in LUFS, and its peak in dBFS. They set a starting volume so clips match. |
| `black` | Brightness of the darkest part of the picture, 0–1. Old film's black is often grey, which would show as a pale box when blended. |
| `adjust` | Optional corrections by hand, never touched by the script. Anything here wins over `measured`. |

A later `adjust.pitch`, in semitones, can be added without changing anything else. Clips play at their recorded pitch for now.

## The music

The clips aren't tuned or tempo-matched, so the music can't lean on harmony. It has to come from pulse, density, silence and call and response.

**Kettle (perc): the clock.** Quarter notes, always there except when a whole section drops it. Three or more hits rotate through the four beats. Beat 1 is loudest, beat 3 a little less, and beats 2 and 4 are softer, which makes a slow march instead of a metronome. Rolls are only ever fills: a short one on beat 4 at the end of some 4-bar phrases, and a longer one from beat 3 at the end of most 8-bar phrases. A roll takes over the kettle until the bar line, then the downbeat lands on a fresh hit.

**Horns (note): the loose figure.** A two-bar pattern of eighths, each with a 30–50% chance of sounding. The first bar is sparse and the second busier, so figures lean towards the next downbeat. Beat 1 of the first bar stays empty to leave room for a sting. Because the pattern is fixed and only the chances vary, figures sound related without repeating.

**Stings: the melody.** On bar or two-bar downbeats, over a four-bar cycle, cutting each other off. A sting asks and the horns answer. The last bar of the cycle often rests, because two unrelated melodies in a row sound like a mistake and a gap sounds like phrasing.

**Vocals: the singer.** Occasional, on beats 1 and 3, always chosen before the stings. A voice and a sting never overlap. Speech is most striking when the band stops, so one section drops the kettle and gives the voice the floor.

**Scratches (fx): the film itself.** On the grid, a crackle can mark the start of each 8 bars, like a reel change. Off the grid, a drop lands at a random moment about once every 7 bars. It is the only thing allowed off the beat, so it reads as dirt on the film.

**Arc.** Sections play in order and loop, but each may leave a channel out by chance, so no two trips round are alike:

| Section | Bars | What plays |
| --- | --- | --- |
| Leader | 8 | Kettle and scratches |
| Titles | 8 | Horns join |
| Feature | 16 | Stings join, sometimes a voice |
| Interlude | 8 | No kettle: voices and stings, perhaps horns |
| Climax | 16 | Everything |
| Reel change | 8 | Kettle and scratches, perhaps horns or a voice |

At 94 bpm that is 64 bars, or about 2 minutes 43 seconds.

**Tempo and swing.** The working guess is 94 bpm. Step 2 proposes a real figure from the measured lengths: a kettle hit should mostly clear before the next but one, and stings should fill one or two bars. A light swing on the eighths (0.55, where 0.5 is straight) suits the period and leaves every beat where it was.

## Song format

Songs are JSON files in `songs/`. A step is a sixteenth note, 16 to a bar, counted from 0. A quarter note is every 4 steps and an eighth every 2.

This shortened example shows every feature. The full sketch, `src/sequencer/sketch.fixture.json`, uses invented clip ids and is what the tests play.

```json
{
  "id": "sketch",
  "bpm": 94,
  "swing": { "unit": 8, "amount": 0.55 },
  "channels": [
    {
      "name": "kettle",
      "slots": [
        { "step": 0, "pool": ["perc-kettle-a", "perc-kettle-b"], "varyChance": 0.4 },
        { "step": 4, "pool": ["perc-kettle-b", "perc-kettle-a"], "gain": 0.75 },
        { "step": 8, "pool": ["perc-roll-a"], "fillEvery": 8, "chance": 0.85 }
      ]
    },
    {
      "name": "voices",
      "bars": 4,
      "group": "lead",
      "slots": [{ "step": 32, "pool": ["vocal-a", "vocal-b"], "chance": 0.35 }]
    },
    {
      "name": "stings",
      "bars": 4,
      "group": "lead",
      "choke": true,
      "slots": [{ "step": 0, "pool": ["sting-a", "sting-b", null], "chance": 0.85 }]
    },
    {
      "name": "scratches",
      "slots": [],
      "random": { "pool": ["fx-scratch", "fx-crackle"], "chancePerBar": 0.15, "gain": 0.7 }
    }
  ],
  "sections": [
    { "name": "leader", "bars": 8, "channels": { "voices": 0, "stings": 0 } },
    { "name": "feature", "bars": 16, "channels": { "voices": 0.4 } }
  ]
}
```

**From Coyote, unchanged**

- `bars`: a channel's pattern length. Default 1.
- `pool`: clip ids, `null` for a rest, or `{ "clip": id, "weight": n }`. The first entry plays first.
- `varyEveryBars` (default 4) and `varyChance` (default 0.5): how often a slot may swap clip, and how likely it is to. Swaps fall on bar lines and never pick the clip just played.
- `choke`: a new hit cuts off the channel's previous clip.
- `gain`: the channel's volume.

**New in Retropolis**

| Feature | Field | Rule |
| --- | --- | --- |
| Fire chance | slot `chance` | Rolled each time the slot comes round. Default 1. |
| Accents | slot `gain` | Multiplies the channel's gain. Default 1. |
| Exclusive groups | channel `group` | A hit is skipped while another channel in its group is still sounding. It isn't cut off, so nobody is interrupted mid-word. On the same step, the channel listed first goes first. |
| Fills | slot `fillEvery` | Fires only in the last bar of every phrase of that many bars. `step` counts within that bar. When a fill sounds, it silences the channel's ordinary slots until the bar line. If its chance fails, the beat carries on. An 8-bar fill beats a 4-bar one. |
| Sections | song `sections` | Played in order, then looped. `channels` gives each channel's chance of playing, decided once as the section starts: 0 is out, 1 is in, unnamed channels play. A clip already sounding rings on. |
| Off-grid drops | channel `random` | At most one per bar, at a random moment, picking a clip afresh each time. Obeys sections and groups. |
| Swing | song `swing` | `unit` 8 or 16. `amount` is where the off-beat falls within its pair: 0.5 straight, 0.667 triplet. Beats never move, and off-grid drops ignore it. |

Phrases are counted from the start of the run, so section lengths should be multiples of 4, or of 8 if the song has 8-bar fills.

**Seeds.** Every random choice comes from one seeded source, drawn in a fixed order. The same seed, song and clip lengths give the same run, even if the tab stalls. Changing a song, or re-measuring a clip in an exclusive group, changes what a seed plays.

## Sound and picture

The audio clock is the only clock. Pictures follow it.

**Loading.** Each file is fetched once. The bytes are decoded into an `AudioBuffer` for sound, and wrapped in a blob URL for muted `<video>` elements. Seeking a blob is local, so it doesn't depend on the server supporting range requests.

**Starting a hit**

1. The sequencer reports a hit about 120 ms ahead.
2. The sound is scheduled on the audio clock, starting `onset` seconds into the buffer.
3. A video element already paused at `onset` starts slightly early, to allow for the time `play()` takes.
4. The picture isn't drawn until the sound is heard, allowing for the device's output delay.

A clip can overlap itself, so each needs a spare element. Elements are reused, and go back to `onset` when they finish.

**Correcting drift.** On every video frame, compare the picture's position with where the audio clock says it should be. `requestVideoFrameCallback` reports the exact frame on show; `currentTime` is the fallback.

| Error | Action |
| --- | --- |
| Under about one film frame (40 ms) | Leave it |
| 40–150 ms | Nudge the playback rate until it closes |
| Over 150 ms | Seek |

These are starting values for step 3 to test. If `<video>` can't start tightly enough, particularly on phones, the fallback is to decode frames with WebCodecs. Holding every frame in memory isn't an option: one 1280×960 frame takes about 4.9 MB, so a two-second clip would need over 200 MB.

**Blending.** Live clips are drawn oldest first onto a black canvas with `screen`, so black is see-through and clips glow through each other. `lighten` is the alternative: it keeps whichever picture is brighter and never washes out, but looks harder. Step 3 shows both. If a clip's `black` is too grey, its levels are pulled down so its frame edge disappears.

**Fit.** One rule covers portrait and landscape: the clip's centre square fills the screen's shorter side. In landscape the whole 4:3 frame shows with black on either side. In portrait the sides are cropped and the centre stays. `adjust.fit` can instead be `contain` (always show the whole frame) or `cover` (fill the screen), with `x`, `y` and `scale` for framing.

**Voice limit.** At most 4 clips at once. A fifth removes the oldest clip that has passed its `fadeStart`, or the oldest of all if none has. Removal is a very short fade of sound and picture, so it doesn't click.

In a simulation of the sketch song over 3,200 bars with guessed clip lengths (kettle 1.5 s, notes 1.2 s, stings 3 s, vocals 2 s, fx 1 s), 2–3 clips were live 60% of the time and the limit was exceeded 8% of the time. If the kettle and horns also choke themselves, it is never exceeded, but 1–2 clips becomes the norm. Step 2's real lengths will settle this.

## Phases

Each phase stops for Kirk's review.

1. **Design and scaffold.** This document, `CLAUDE.md`, the project, and the sequencer with its tests.
2. **Inventory.** A script measures every file in `footage/`, takes a thumbnail and writes the manifest. Done when there is a contact sheet and a proposed tempo.
3. **Clip player.** One clip, then two overlapping. Done when sync and blending hold up in portrait and landscape.
4. **First song.** The sequencer plays a Retropolis song from the manifest, with the voice limit, on Cloudflare.

Later, perhaps: per-clip pitch shift, more songs, recording a run to video.

## Open questions

- [ ] **Should kettle hits ring over each other, or cut each other off?** Ringing is assumed: it is richer, but uses up the voice limit. Decide after step 2.
- [ ] **Can a pool name a whole category?** An entry such as `"note:*"` would let new footage join a song without editing it. Recommended before step 4.
- [ ] **Screen or lighten?** Decide by eye in step 3.
- [ ] **What does the page show besides film?** A start click is unavoidable, because browsers block sound until then. A title card in the style of a silent film would suit. Is there any caption after that?
- [ ] **Who supplies sources and licences?** They can't be read from the files. A list of source links from Kirk would be enough to fill the manifest.
- [ ] **Where will it live?** A `workers.dev` address, or a domain of its own?
