import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file, so the prototype can be opened without a server.
export default defineConfig({ base: './', plugins: [viteSingleFile()] });
