# Retropolis

Short vintage film clips, played as the notes of a randomised step sequencer. It runs forever, never repeats, and always keeps time.

**Status:** phase 3 of 4. The page is a test bench that loops up to three clips over one bar. The song comes next.

```bash
npm install
npm run dev
npm test
npm run inventory   # after adding clips to footage/; needs ffmpeg
```

Test bench addresses: `?layers=vocal-brand-x,perc-kettle-1,` picks the clips on beats 1, 2 and 3, `?blend=lighten` the blend, and `?metronome` adds a click.

- [DESIGN.md](DESIGN.md): how it works, the file formats and the plan
- [CLAUDE.md](CLAUDE.md): conventions for working in this repo

## Deploy (Cloudflare Workers)

`wrangler.jsonc` serves the built `dist/` folder as static assets. Build with `npm run build` and deploy with `npx wrangler deploy`.
