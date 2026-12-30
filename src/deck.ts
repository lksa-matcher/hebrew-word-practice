// The deck behind the quizzes. A card answered wrong goes back into the queue
// and becomes due again after DUE_AFTER more draws, so it returns inside the
// same round instead of vanishing; a round may not close while a card is due.

export const DUE_AFTER = 2;

type Entry = { k: string; n: number };
let queue: Entry[] = [];

/** Only the tests need this; the app keeps one deck for the whole session. */
export function resetDeck() { queue = []; }

export function deckEnq(k: string) {
    if (!k) return;
    const hit = queue.find(e => e.k === k);
    if (hit) { hit.n = DUE_AFTER; return; }
    queue.push({ k, n: DUE_AFTER });
}

export function deckTick() { for (const e of queue) e.n--; }

export function deckDue() { return queue.some(e => e.n <= 0); }

export function deckSize() { return queue.length; }

/** Take the most recently queued card that is due and still in the pool. */
export function deckTake<T>(key: (t: T) => string, pool: T[]): T | null {
    for (let i = queue.length - 1; i >= 0; i--) {
        const e = queue[i];
        if (e.n > 0) continue;
        const hit = pool.find(t => key(t) === e.k) ?? null;
        queue.splice(i, 1);
        if (hit) return hit;
    }
    return null;
}
