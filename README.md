# Hebrew word practice

A small Hebrew learning game for one 8-year-old, built as a static page on
GitHub Pages. This repository holds both the source and the built page.

## Layout

- `src/` — the app. `App.tsx` holds the journey (stops, tests, world), the quiz
  components and the content data (letters, words, phrases).
- `src/storage.ts` — the save document: one versioned object, validated on read,
  migrated from the old three-key layout, and a corrupt save is backed up
  (`…:corrupt:<timestamp>`) instead of being overwritten.
- `src/i18n/` — every adult-facing UI string, once per language (`de.ts`,
  `en.ts`). Hebrew content is data, not UI text. Adding a language is one file.
- `index.html`, `buchstaben-werkstatt.html`, `buchstabenspur.html` — the built
  pages served by GitHub Pages.
- `CREDITS.txt` — audio and image sources.

## Commands

    npm install
    npm test          # save-document and translation-key tests, plain node
    npm run typecheck
    npm run build     # writes the built page

## Deploy

Push the built page to `main`; GitHub Pages serves the repository root.

## Known constraints

- Progress lives in `localStorage` only. The parent panel can export it as a
  backup code, which is the only copy if a browser is cleared.
- The audio clips are whole-word recordings; letter names use the device's
  Hebrew voice.
