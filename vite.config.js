import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import layoutSavePlugin from './scripts/layout-save-plugin.mjs';

// `base` controls the URL prefix for built assets.
// - The GitHub Pages workflow builds with VITE_BASE=/unf-gym-map/ (the repo name),
//   because project Pages sites are served from https://<user>.github.io/<repo>/.
// - Locally it defaults to './' (relative asset paths), so `npm run dev` / `preview`
//   work at the server root and the build also works from any sub-path.
// Override any time: VITE_BASE=/unf-gym-map/ npm run build
//
// layoutSavePlugin is dev-only (apply: 'serve'): it lets the ?edit=1 editor save layout files to disk.
export default defineConfig({
  plugins: [react(), layoutSavePlugin()],
  base: process.env.VITE_BASE || './',
});
