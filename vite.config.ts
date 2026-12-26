import { defineConfig } from 'vite';

// Footage and songs live at the repo root and are pulled in with
// import.meta.glob, so no public dir is needed.
export default defineConfig({
  base: './',
  publicDir: false,
});
