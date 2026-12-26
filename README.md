# Retropolis

Short vintage film clips, played as the notes of a randomised step sequencer. It runs forever, never repeats, and always keeps time.

**Status:** phase 2 of 4. The design, the sequencer and the clip inventory are in place. The page is still a black screen.

```bash
npm install
npm run dev
npm test
npm run inventory   # after adding clips to footage/; needs ffmpeg
```

- [DESIGN.md](DESIGN.md): how it works, the file formats and the plan
- [CLAUDE.md](CLAUDE.md): conventions for working in this repo

## Deploy (Cloudflare Workers)

`wrangler.jsonc` serves the built `dist/` folder as static assets. Build with `npm run build` and deploy with `npx wrangler deploy`.
