// Plain-node tests for the quiz deck. Run: node src/deck.test.mjs
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'deck-'));
const src = join(dir, 'deck.mjs');
writeFileSync(src, execFileSync('/tmp/hebrew-game-build/node_modules/.bin/esbuild', ['src/deck.ts', '--format=esm'], { encoding: 'utf8' }));
const d = await import(src);

let pass = 0, fail = 0;
const t = (name, ok) => { ok ? pass++ : (fail++, console.log('FAIL', name)); };

const pool = ['alef', 'bet', 'gimel', 'dalet'];
const key = x => x;

// 1. a missed card is not due immediately, but comes back after two more draws
{
    d.resetDeck();
    d.deckEnq('bet');
    t('not due right away', !d.deckDue());
    d.deckTick();
    t('still not due after one draw', !d.deckDue());
    d.deckTick();
    t('due after two draws', d.deckDue());
    t('round cannot close while due', d.deckDue());
    const got = d.deckTake(key, pool);
    t('the missed card is handed back', got === 'bet');
    t('queue empty after taking', d.deckSize() === 0);
    t('nothing due again', !d.deckDue());
}

// 2. a card missed twice in a row keeps its place and is served again
{
    d.resetDeck();
    d.deckEnq('gimel');
    d.deckTick(); d.deckTick();
    const first = d.deckTake(key, pool);
    d.deckEnq(first);
    t('re-missed card queued again', d.deckSize() === 1 && !d.deckDue());
    d.deckTick(); d.deckTick();
    t('re-missed card due again', d.deckDue() && d.deckTake(key, pool) === 'gimel');
}

// 3. a queued card that left the pool is dropped, not served forever
{
    d.resetDeck();
    d.deckEnq('he');
    d.deckTick(); d.deckTick();
    t('card outside the pool is dropped', d.deckTake(key, pool) === null && d.deckSize() === 0);
    t('nothing stays due', !d.deckDue());
}

// 4. the newest due card wins when several are waiting
{
    d.resetDeck();
    d.deckEnq('alef'); d.deckEnq('dalet');
    d.deckTick(); d.deckTick();
    t('newest due card served first', d.deckTake(key, pool) === 'dalet');
    t('older due card still waiting', d.deckTake(key, pool) === 'alef');
}

// 5. an empty key is ignored
{
    d.resetDeck();
    d.deckEnq('');
    t('empty key ignored', d.deckSize() === 0);
}

console.log(`${pass}/${pass + fail}`);
if (fail) process.exit(1);
