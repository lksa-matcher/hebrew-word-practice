import { defineConfig } from 'vite';

// `vite dev` is the dev server only. The published page is built by
// scripts/release.mjs (single self-contained file, see that script); this
// config used to import @vitejs/plugin-react, which is not a dependency, so
// `npm run build` failed on a clean checkout. esbuild's automatic JSX handles
// .tsx here, which is all the dev server needs.
export default defineConfig({
    esbuild: { jsx: 'automatic' },
    build: { assetsInlineLimit: 100 * 1024 * 1024, cssCodeSplit: false, target: 'chrome100' },
});
