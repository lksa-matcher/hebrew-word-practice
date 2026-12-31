// Builds the single-file page GitHub Pages serves.
//
// The game ships as one self-contained index.html: the audio clips and the
// speech worker (wasm included) are inlined, so the page works from a plain
// static host with no extra requests. `vite build` already inlines everything
// (assetsInlineLimit in vite.config.ts); this script runs it, checks that the
// result really is one file, and copies it to the repository root, which is
// what Pages serves.
//
//   node scripts/release.mjs            -> build and write ./index.html
//   node scripts/release.mjs --check    -> build, check, change nothing
import { spawn } from 'node:child_process';
import { readFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const checkOnly = process.argv.includes('--check');

const run = (cmd, args) => new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], shell: process.platform === 'win32' });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.on('error', reject);
    child.on('close', code => (code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}`))));
});

// the repo's own vite, never a network fetch
await run(join(root, 'node_modules/.bin/vite'), ['build']);

// The single-file shape is the deploy contract: anything loaded from a sibling
// file would 404 on Pages, because only index.html is published from the root.
export function checkSingleFile(html) {
    const problems = [];
    if (/<script\b[^>]*\ssrc\s*=/i.test(html)) problems.push('a <script src> survived, so the bundle is not inlined');
    if (/<link[^>]+rel=["\']?stylesheet/i.test(html)) problems.push('a stylesheet link survived, so the CSS is not inlined');
    if (!html.includes('id="root"')) problems.push('no #root element');
    if (html.length < 20 * 1024 * 1024) problems.push(`only ${(html.length / 1048576).toFixed(1)} MB, the speech model is probably missing`);
    return problems;
}

// --selftest proves the guard bites: one fixture per rule, plus a clean one.
if (process.argv.includes('--selftest')) {
    const big = 'x'.repeat(20 * 1024 * 1024 + 1);
    const fixtures = [
        ['clean single file', `<div id="root"></div><script>${big}</script>`, 0],
        ['external script', `<div id="root"></div><script src="app.js"></script>${big}`, 1],
        ['external stylesheet', `<link rel="stylesheet" href="app.css"><div id="root"></div>${big}`, 1],
        ['no root element', `<script>${big}</script>`, 1],
        ['speech model missing', `<div id="root"></div><script>short</script>`, 1],
    ];
    let failed = 0;
    for (const [name, html, want] of fixtures) {
        const got = checkSingleFile(html).length;
        const ok = got === want;
        if (!ok) failed++;
        console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${got} problem(s), expected ${want}`);
    }
    console.log(`${fixtures.length - failed}/${fixtures.length} fixtures pass`);
    process.exit(failed ? 1 : 0);
}

const built = await readFile(join(root, 'dist/index.html'), 'utf8');
const problems = checkSingleFile(built);
if (problems.length) {
    throw new Error(`dist/index.html is not a single-file page:\n- ${problems.join('\n- ')}`);
}

const mb = (built.length / 1048576).toFixed(1);
if (checkOnly) {
    console.log(`release check ok: dist/index.html is one self-contained file, ${mb} MB`);
} else {
    await copyFile(join(root, 'dist/index.html'), join(root, 'index.html'));
    console.log(`wrote index.html: ${mb} MB, one self-contained file`);
}
