import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The built page is a single self-contained index.html because the audio clips
// are inlined at build time; keep that shape so the GitHub Pages deploy stays a
// drop-in replacement for the current file.
export default defineConfig({
    plugins: [react()],
    build: { assetsInlineLimit: 100 * 1024 * 1024, cssCodeSplit: false, target: 'chrome100' },
});
