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

Clips live in `footage/` under Kirk's own filenames, `<category> - <name>.mp4`. They are 4:3, with sound, and mostly faded to black. Most are black and white. The December 2026 cartoon clips are in colour, and the player turns them grey. Kirk tried the colour and found it distracting: animation against live action is change enough, and one palette is more hypnotic. They are 640×480, and the first 19 sound for 0.4–1.7 s.

**Ids come from filenames.** Lowercase the name, drop the extension, treat everything before the first hyphen as the category, and turn each run of other characters into one hyphen. So `perc - Kettle 2.mp4` becomes `perc-kettle-2`, and `sting-callaiope.mp4` becomes `sting-callaiope`. Spelling is never corrected, because songs refer to the id. Two files that give the same id, or an unknown category, stop the script with an error.

`npm run inventory` measures every clip and writes `footage/manifest.json`, a thumbnail each in `footage/thumbs/`, and a contact sheet to open in a browser (`footage/contact-sheet.html`, not committed). The manifest has one entry per clip:

```json
{
  "id": "perc-kettle-2",
  "file": "perc - Kettle 2.mp4",
  "category": "perc",
  "source": {
    "collection": "Prelinger Archives, Internet Archive",
    "title": "Title of the film",
    "url": "https://…",
    "licence": "public-domain"
  },
  "measured": {
    "duration": 1.84,
    "width": 640,
    "height": 480,
    "fps": 29.97,
    "onset": 0.083,
    "fadeStart": 1.1,
    "end": 1.72,
    "loudness": -19.4,
    "peak": -3.1,
    "black": 0.02,
    "tail": 0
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
| `source` | Where the clip came from. `licence` is `public-domain` or `CC0-1.0`. Entered by hand. The script lists clips without a source or licence, and never guesses. `title` and `url` name the film itself, and stay blank until known. |
| `measured` | Written by the inventory script, and overwritten each time it runs |
| `onset` | When the sound comes within 12 dB of the clip's loud level, so hiss before a hit isn't mistaken for it. Playback begins here, and the hit lands on the beat. |
| `fadeStart`, `end` | When picture and sound are both fading, and when both are gone |
| `loudness`, `peak` | Loudness of the clip's loudest part in LUFS, and its peak in dBFS. They set a starting volume so clips match. |
| `black` | Brightness of the darkest part of the picture, 0–1. Old film's black is often grey, which would show as a pale box when blended. |
| `tail` | Brightness of the last frame, 0–1. Above 0, the clip stops before its fade reaches black, and the player has to finish the fade. |
| `adjust` | Optional corrections by hand, never touched by the script. Anything here wins over `measured`. |

A later `adjust.pitch`, in semitones, can be added without changing anything else. Clips play at their recorded pitch for now.

## The music

The clips aren't tuned or tempo-matched, so the music can't lean on harmony. It has to come from pulse, layering, call and response, and above all repetition.

**Repetition.** Kirk's rule (December 2026): grooves emerge from chance combinations, and listeners need time to hear them. Repeating also teaches people which picture makes which sound. So the melodic channels `hold`. Each draws a pattern when the run starts, both the clips and which steps sound, and loops it. The rhythm hardly changes: every 8 bars, each step has a 6% chance of drawing again. The patterns carry on through the sections, so a figure that drops out comes back much the same.

**Taking turns.** Repetition must not become a fixture. Kirk noticed the cork pop and then the night sky never leaving, and simulation showed that every horn and car crash did the same. So each melodic channel has a `cast`: a few clips at a time, changing one at a time. A newcomer takes over the steps of the clip it replaces, so the groove holds while its sound changes, and the clip that left stays away for a while.

| Channel | Clips at once | One changes every | Each stays |
| --- | --- | --- | --- |
| Horns | 2 | 16 bars | 32 bars, 69 s |
| Voices | 2 | 16 bars | 32 bars |
| Stings | 3 | 12 bars | 36 bars, 77 s |
| Answers | 2 | 16 bars | 32 bars |
| Car crashes | 1 | 16 bars | 16 bars, 34 s |

The changes are offset so that few land together. In simulated runs, about 7 in 10 hits stay the same from one 8 bars to the next within a section. Stings and answers share clips, so one can sometimes stay on by moving from one to the other.

**Let it grow.** Don't prune clips yet. Every clip in a category has the same chance, however long or odd.

**Kick and snare: the beat.** Kirk's pattern, in eighths: `k & s & k k s &`. That is kick on 1, 3 and the "and" of 3, and snare on 2 and 4. It never varies. The two sounds are synthesised in `src/player/drums.ts` and have no picture. They stand in until there is footage of modern-sounding drums.

**Cork pops and car crashes (perc): the colour on the beat.** These play over the kick and snare, on held loops like the melody. The cork pops off the beat, in the gaps Kirk's pattern leaves: usually the "and" of 4, sometimes the "and" of 2, over two bars. It is a guest, not a fixture: whole sections go without it, and it plays in under a third of the song. The car crashes and `perc-crash` mark the start of every four bars, and often beat 4 at the end with the snare. They too sit out some sections. The interlude drops both with the drums. `perc-crash-car-two` skips 0.02 s to reach its hit.

**Older percussion clips: muted for now.** Kirk found the endless kettles more rowing crew than breakbeat. Their channels are still in the song with `mute` on: kettle, echoes, door, crash and snare roll. Muted clips aren't downloaded.

- The kettles are quarter notes with rolls as fills, and quieter echoes on the off-beats.
- The door slams on beat 4. Its `adjust.onset` skips a 0.15 s creak.
- The snare roll fills the last bar of an 8-bar phrase and the crash lands on the next downbeat. The roll's `adjust.onset` puts its two accents within about 0.03 s of beats 1 and 3.

**Horns (note): the figure.** A two-bar loop on the beat, with 50–90% of its steps filled. Each horn clip is a double note, so its second note supplies the off-beat. Beat 1 of both bars stays empty to leave room for a sting. A new horn cuts off the last, as one player would.

**Stings: the melody.** A four-bar loop, with a sting on the first and third downbeats and usually the others. They ring on over each other.

**Answers (sting): the second line.** Quieter stings on beat 3, in a two-bar loop, so they land over the tail of the downbeat's sting.

**Vocals: the singer.** A four-bar loop, on beat 3 of the second bar and beat 1 of the fourth. A voice takes the answers' place, so it has only the main sting to compete with. Speech is most striking when the band stops, so one section drops the drums and gives the voice the floor.

**Scratches (fx): the film itself.** On the grid, a crackle can mark the start of each 8 bars, like a reel change. Off the grid, a drop lands at a random moment about once every 7 bars. It is the only thing allowed off the beat, so it reads as dirt on the film.

**Arc.** Sections play in order and loop. They bring the loops in and out one or two at a time, so each can be heard on its own first:

| Section | Bars | What plays |
| --- | --- | --- |
| Leader | 8 | Kick, snare, horns and scratches |
| Titles | 8 | Answers join, and perhaps crashes and cork pops |
| Feature | 16 | Everything, though crashes and cork pops only by chance |
| Interlude | 8 | No drums, and perhaps no horns |
| Climax | 16 | Everything, with crashes and cork pops more likely |
| Reel change | 8 | No stings or cork pops, and perhaps no voices or crashes |

At 112 bpm that is 64 bars, or about 2 minutes 17 seconds.

**Tempo and swing.** 112 bpm, lightly swung: off-beats fall 57% of the way through the beat. The first version was 98 bpm and straight, which Kirk found sparse.

- Both horn clips are double notes, about 0.305 s apart. At 98 bpm that was exactly an eighth note. At 112 bpm it is 57% of a beat, so the swing is set to match and the second note still lands on the grid. That only works for horns that start on a beat, so they all do.
- **If the tempo changes, change the swing with it:** `amount` = 0.305 × bpm ÷ 60. Straight is 98 bpm, and full triplet swing is about 131.
- Stings sound for 0.87–2.79 s, 1.31 s in the middle, apart from `sting-death-horns` at 5.2 s. A half note is 1.07 s, so most are still sounding when an answer lands.

## Song format

Songs are JSON files in `songs/`. A step is a sixteenth note, 16 to a bar, counted from 0. A quarter note is every 4 steps and an eighth every 2.

This shortened example shows every feature. The first song is `songs/retropolis.json`. The sketch in `src/sequencer/sketch.fixture.json` uses invented clip ids and is for tests.

```json
{
  "id": "sketch",
  "bpm": 98,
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
- `pool`: clip ids, `null` for a rest, or `{ "clip": id, "weight": n }`. The first entry plays first. New here: `"sting:*"` stands for every sting the pool doesn't already name, so new footage joins by itself. Percussion is named clip by clip, because hits and rolls share a category.
- `varyEveryBars` (default 4) and `varyChance` (default 0.5): how often a slot may swap clip, and how likely it is to. Swaps fall on bar lines and never pick the clip just played.
- `choke`: a new hit cuts off the channel's previous clip.
- `gain`: the channel's volume.

**New in Retropolis**

| Feature | Field | Rule |
| --- | --- | --- |
| Fire chance | slot `chance` | Rolled each time the slot comes round. Default 1. |
| Held patterns | channel `hold` | The pattern repeats exactly. Each slot draws its clip, and whether it sounds, when the run starts. It draws both again only when it varies, so `chance` is rolled then instead of every time round. |
| Casts | channel `cast` | Only `size` clips play at once. Every `everyBars` bars the one that has been on longest leaves, and one that has been away a while takes over its steps. `offset` shifts the changes. The channel's slots share the cast, drawn evenly from their pools. |
| Mute | channel `mute` | The channel is left out, as if it weren't in the song. |
| Synthesised drums | clip `drum-kick`, `drum-snare` | Named in a pool like a clip. Sound only, so they don't count towards the voice limit. |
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

A seed always plays the same run, so the page plays it through in advance, silently, to learn when each clip is first needed. It loads the clips in that order, four at a time, starting before anyone presses start. Music begins once the first 20 seconds' clips are in, and the rest arrive while it plays. If a clip is late, its hits are passed over and the rest of the run is unchanged. A new run reorders what is left, and the old run plays on until the new one is ready.

**Starting a hit**

1. The sequencer reports a hit 1.5 s ahead, and it borrows a video element.
2. The sound is scheduled on the audio clock, starting `onset` seconds into the buffer.
3. A video element already paused at `onset` starts slightly early, to allow for the time `play()` takes. How early is learned from how each hit turns out.
4. The picture isn't drawn until the sound is heard, allowing for the device's output delay.

Browsers limit how many video elements a page may hold, to about 40 on some phones. So there are at most 16, shared by all the footage. A hit takes one that already holds its clip if it can, or else loads the clip into the one idle longest. That is why hits are reported so early. Each clip is played for a moment as it loads, because some phones won't decode a frame until a video has played.

**Correcting drift.** On every video frame, compare the picture's position with where the audio clock says it should be. `requestVideoFrameCallback` reports the exact frame on show; `currentTime` is the fallback.

| Error | Action |
| --- | --- |
| Under about one film frame (40 ms) | Leave it |
| 40–500 ms | Change the playback rate once, for as long as it takes to close |
| Over 500 ms | Seek, once per hit at most |

Each correction is given time to work before the next. Kirk's phone played at about 6 frames a second, one clip at a time, when anything over 150 ms late was sought at once. The likely reason is that a phone takes longer than that to start or seek a film, so every seek caused another, and a film shows nothing while it seeks. Imitating slow starts and seeks in Chromium gave the same two symptoms.

**Going easy on phones**

- The films play from copies without their sound track, which phones treat more strictly. The files in `footage/` aren't touched.
- Every video element is made during the tap that starts the page, because a phone in low power mode only plays videos a tap has reached.
- A frame is copied to the graphics chip once, not on every screen refresh.
- If a film has no frame to give, its last one stays up.
- The canvas is at most 1600 pixels along its longer side.

In headless Chromium at 60 Hz, every frame on screen was within about 45 ms of its sound, including with the processor slowed four times. That was measured with a test film whose frames can be told apart by their brightness. Real phones still need checking, and the test bench reports its own sync there. If `<video>` can't start tightly enough on them, the fallback is to decode frames with WebCodecs. Holding every frame in memory isn't an option: one 640×480 frame takes about 1.2 MB, so 19 clips of about 30 frames would need some 700 MB.

**Blending.** Live clips are drawn with WebGL, which also handles levels and upscaling cheaply. They go oldest first onto a black canvas with `screen`, so black is see-through and clips glow through each other. `lighten` is the alternative: it keeps whichever picture is brighter and never washes out, but looks harder. The test bench switches between them. Each clip's `black` is stretched down to true black first, so greyish film doesn't veil the clips beneath it. That stops at 0.3: a clip with nothing darker, such as the snare roll on its pale pink ground, is a bright picture and stays one. It washes over whatever is beneath it.

**Fit.** One rule covers portrait and landscape: the clip's centre square fills the screen's shorter side. In landscape the whole 4:3 frame shows with black on either side. In portrait the sides are cropped and the centre stays. `adjust.fit` can instead be `contain` (always show the whole frame) or `cover` (fill the screen), with `x`, `y` and `scale` for framing.

**Volume.** Clips are brought to −18 LUFS using their measured loudness, but never so far that a peak passes −1 dBFS. The song's own gains apply on top. A limiter catches the peaks when several land together.

**Voice limit.** At most 4 clips at once. A fifth removes the oldest clip that has passed its `fadeStart`, or the oldest of all if none has. Removal is a very short fade of sound and picture, so it doesn't click. The same short fade finishes any clip whose `tail` is above 0.

In simulated runs of the first song, more than 4 clips are due about 2% of the time. The screen is black 10% of the time and shows one clip 30%, two 34%, three 19% and four or more 8%.

**The page.** A title card waits for a press, then there is nothing but film. Moving the mouse or tapping brings up pause, new run and full screen for a few seconds. Keys: space, R and F. The seed is in the address, so a run can be kept or shared.

| Address | Effect |
| --- | --- |
| `?seed=1234` | Replays a run |
| `?blend=lighten` | Changes the blend |
| `?greys` | Leaves each clip's black as it is |
| `?sync` | Shows how well picture and sound agree, the frame rate, and any pictures the browser refused or stopped |
| `?bench` | Opens the test bench |

## Phases

Each phase stops for Kirk's review.

1. **Design and scaffold.** This document, `CLAUDE.md`, the project, and the sequencer with its tests.
2. **Inventory.** A script measures every file in `footage/`, takes a thumbnail and writes the manifest. Done when there is a contact sheet and a proposed tempo.
3. **Clip player.** A test bench that loops up to three clips over a bar, with a metronome, a blend switch and a sync readout. Done when sync and blending hold up in portrait and landscape.
4. **First song.** The sequencer plays a Retropolis song from the manifest, with the voice limit, on Cloudflare.

Later, perhaps: per-clip pitch shift, more songs, recording a run to video.

## Open questions

- [x] **Should kettle hits ring over each other, or cut each other off?** Ring, if they come back. They are muted for now.
- [x] **Is one clip on screen at a time enough?** No. Kirk found it sparse, so the song is faster and denser. Fading the picture more slowly than the sound is still untried.
- [x] **Can a pool name a whole category?** Yes, as `"note:*"`.
- [x] **How much footage can one page hold?** Video elements no longer limit it. Clips load as the run needs them, so the wait at the start doesn't grow with the library. Every clip the page has loaded stays in memory, about 20 MB of files for 51 clips plus their decoded sound, so a library several times larger may need to forget old ones.
- [ ] **Screen or lighten?** Screen for now.
- [ ] **Should the title card have more of a silent-film look?** It is plain type for now.
- [x] **Where are the clips from?** All 60 come from the Prelinger Archives on the Internet Archive, marked Public Domain there (Kirk, December 2026). Which film each came from isn't recorded.
- [ ] **Where will it live?** A `workers.dev` address, or a domain of its own?
