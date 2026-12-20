import { defineConfig } from 'vite';

// base: './' makes every asset URL relative, so dist/ works from any static
// host or sub-path (GitHub Pages project sites, Netlify, a plain folder).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  server: { port: 5173, host: true },
});
