# Retropolis

A browser piece that plays vintage film clips as the notes of a randomised step sequencer. Read `DESIGN.md` before changing behaviour, and update it in the same commit when a decision changes.

## Commands

- `npm run dev`: local server
- `npm test`: Vitest, once
- `npm run build`: type-check, then build to `dist/`
- `npm run inventory`: measure `footage/` and rewrite the manifest and thumbnails. Run it whenever clips change. Needs `ffmpeg` and Node 22.18 or later.
- `npx wrangler deploy`: deploy `dist/` to Cloudflare Workers

## Layout

- `footage/`: Kirk's MP4s, with `manifest.json` and `thumbs/` made by the inventory script
- `scripts/`: the inventory script. `measure.ts` is the pure, tested part.
- `src/clips/manifest.ts`: the manifest's types
- `songs/`: song JSON
- `src/sequencer/`: the song clock. Pure logic: no audio, DOM or footage.
- `src/player/`: plays and draws clips in sync. `Player` is the way in.
- `src/player/silence.ts`: copies a clip without its sound track, for the picture to play from
- `src/player/drums.ts`: the synthesised kick and snare, until there is footage for them
- `src/clips/library.ts`: finds clips and their files
- `src/song.ts`: the song page. `src/songPlayer.ts` joins the sequencer to the player.
- `src/loader.ts`: loads clips in the order a run needs them, while it plays
- `src/bench.ts`: the test bench (`?bench`), for judging sync and blending
- `src/main.ts`: the page

## Rules

- Never push to `main` directly. Work on a branch and open a pull request. Kirk has said Claude may merge its own pull requests without asking (December 2026), once the checks pass.
- Work in the phases in `DESIGN.md`, and stop for review after each.
- Kirk wants the song to grow before it is pruned (December 2026). Don't play a clip less, or leave it out, without asking.
- Never rename, re-encode or edit files in `footage/`. Clip ids come from filenames, odd spellings included.
- Every clip needs a source and licence (public domain or CC0). Leave unknown ones blank and report them. Never guess.
- In the manifest, scripts write `measured` and people write `source` and `adjust`.
- `k0ik/musicbox` is the sibling project, "Coyote". It is read only from here. Share sequencer code and ideas, not its look, names or clip format.

## Code

- Vite, TypeScript and Vitest. No frameworks, and no runtime dependencies without asking.
- The audio clock is the only clock. Never time music or picture with `setTimeout` or `Date`.
- All randomness in a run goes through the sequencer's seeded `rng`, never `Math.random`, so a seed replays exactly.
- New sequencer fields are optional, and leaving them out must keep the old behaviour. `sequencer.test.ts` came from musicbox and should keep passing unedited; new features are tested in `extensions.test.ts`.
- British spelling in docs, comments and names (`licence`, `colour`).
