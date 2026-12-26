# Retropolis

Short vintage film clips, played as the notes of a randomised step sequencer. It runs forever, never repeats, and always keeps time.

**Status:** the first song plays. Press space to pause, R for a new run and F for full screen.

```bash
npm install
npm run dev
npm test
npm run inventory   # after adding clips to footage/; needs ffmpeg
```

Songs are in `songs/`. Add `?bench` to the address for the test bench. DESIGN.md lists the other options.

- [DESIGN.md](DESIGN.md): how it works, the file formats and the plan
- [CLAUDE.md](CLAUDE.md): conventions for working in this repo

## Deploy (Cloudflare Workers)

`wrangler.jsonc` serves the built `dist/` folder as static assets. Build with `npm run build` and deploy with `npx wrangler deploy`.
