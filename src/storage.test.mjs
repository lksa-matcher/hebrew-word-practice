// Plain-node tests for the save document. Run: node src/storage.test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'save-'));
const src = join(dir, 'storage.mjs');
writeFileSync(src, execFileSync('/tmp/hebrew-game-build/node_modules/.bin/esbuild', ['src/storage.ts', '--format=esm'], { encoding: 'utf8' }));
const m = await import(src);

const mem = (init = {}) => {
    const map = new Map(Object.entries(init));
    return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, v), map };
};
let pass = 0, fail = 0;
const t = (name, ok) => { ok ? pass++ : (fail++, console.log('FAIL', name)); };

// 1. corrupt current save is backed up and never silently replaced
{
    const b = mem({ [m.SAVE_KEY]: '{broken' });
    const r = m.load(b);
    const backups = [...b.map.keys()].filter((k) => k.startsWith(m.SAVE_KEY + ':corrupt:'));
    t('corrupt save backed up', r.backedUp === true && backups.length === 1 && b.map.get(backups[0]) === '{broken');
    t('corrupt save starts empty', r.source === 'empty' && Object.keys(r.save.progress).length === 0);
}
// 2. legacy three-key save is migrated, old keys untouched
{
    const b = mem({
        'hebrew-hosted-demo-v1:hebrew-progress.v1': JSON.stringify({ 'L:alef': { seen: 3, right: 2 } }),
        'hebrew-hosted-demo-v1:hebrew-tests.v1': JSON.stringify({ 0: { passed: true, attempts: 2 } }),
        'hebrew-hosted-demo-v1:hebrew-day.v1': JSON.stringify({ date: '2026-12-29', lessons: 1 }),
    });
    const r = m.load(b);
    t('legacy migrated', r.source === 'legacy' && r.save.progress['L:alef'].right === 2 && r.save.tests['0'].passed === true);
    t('legacy keys kept', b.map.get('hebrew-hosted-demo-v1:hebrew-progress.v1').includes('L:alef'));
}
// 3. garbage fields are dropped, valid ones survive
{
    const r = m.validate({ progress: { a: { seen: 1, right: 1 }, b: 'nope' }, tests: null, day: { lessons: -5 }, meadow: ['x', 3] });
    t('validation keeps good fields', r && r.progress.a.right === 1 && r.progress.b === undefined && r.day.lessons === 0 && r.meadow.length === 1);
}
// 4. a full quota does not throw
{
    const b = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    t('save reports failure instead of throwing', m.save(b, m.EMPTY_SAVE) === false);
}
console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
