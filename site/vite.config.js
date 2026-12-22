import { defineConfig } from 'vite';

// Builds into the repository root, which is what GitHub Pages serves.
// File names stay fixed so each build replaces the last one.
export default defineConfig({
  base: './',
  build: {
    outDir: '..',
    emptyOutDir: false,      // the root also holds the repository itself
    modulePreload: false,
    cssMinify: false,        // the minifier rewrites 1/1 ratios in a form older browsers reject
    chunkSizeWarningLimit: 900,
    rollupOptions: { output: { entryFileNames: 'assets/[name].js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]' } },
  },
});
