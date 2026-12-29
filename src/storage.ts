// One versioned save document per browser, validated on read and migrated on
// version change. A save that cannot be parsed is never overwritten: the raw
// string is copied to a backup key first, so nothing a child has earned can be
// lost to a half-written or corrupted entry.

export const SAVE_VERSION = 2;
export const SAVE_KEY = 'hebrew-hosted-demo-v1:save.v2';
const LEGACY_PREFIX = 'hebrew-hosted-demo-v1:';
const LEGACY_KEYS = ['hebrew-progress.v1', 'hebrew-tests.v1', 'hebrew-day.v1', 'hebrew-meadow.v1'];

export type SaveDoc = {
    version: number;
    progress: Record<string, { seen: number; right: number }>;
    tests: Record<string, { passed: boolean; attempts: number }>;
    day: { date: string; lessons: number };
    meadow: string[];
};

export const EMPTY_SAVE: SaveDoc = {
    version: SAVE_VERSION,
    progress: {},
    tests: {},
    day: { date: '', lessons: 0 },
    meadow: [],
};

type Backend = { getItem(k: string): string | null; setItem(k: string, v: string): void };

const isObj = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validate and repair a parsed document. Returns null when it is unusable. */
export function validate(raw: unknown): SaveDoc | null {
    if (!isObj(raw)) return null;
    const progress: SaveDoc['progress'] = {};
    if (isObj(raw.progress)) {
        for (const [k, v] of Object.entries(raw.progress)) {
            if (isObj(v) && typeof v.seen === 'number' && typeof v.right === 'number') {
                progress[k] = { seen: v.seen, right: v.right };
            }
        }
    }
    const tests: SaveDoc['tests'] = {};
    if (isObj(raw.tests)) {
        for (const [k, v] of Object.entries(raw.tests)) {
            if (isObj(v) && typeof v.passed === 'boolean' && typeof v.attempts === 'number') {
                tests[k] = { passed: v.passed, attempts: v.attempts };
            }
        }
    }
    const d = isObj(raw.day) ? raw.day : {};
    const day = {
        date: typeof d.date === 'string' ? d.date : '',
        lessons: typeof d.lessons === 'number' && d.lessons >= 0 ? d.lessons : 0,
    };
    const meadow = Array.isArray(raw.meadow) ? raw.meadow.filter((x): x is string => typeof x === 'string') : [];
    return { version: SAVE_VERSION, progress, tests, day, meadow };
}

/** Read the old three-key save into the new document, without touching the old keys. */
export function readLegacy(backend: Backend): SaveDoc | null {
    const read = (suffix: string) => {
        const raw = backend.getItem(LEGACY_PREFIX + suffix);
        if (raw === null) return undefined;
        try {
            return JSON.parse(raw);
        } catch {
            return undefined;
        }
    };
    const progress = read('hebrew-progress.v1');
    const tests = read('hebrew-tests.v1');
    const day = read('hebrew-day.v1');
    const meadow = read('hebrew-meadow.v1');
    if (progress === undefined && tests === undefined && day === undefined && meadow === undefined) return null;
    return validate({ version: 1, progress, tests, day, meadow });
}

export type LoadResult = { save: SaveDoc; source: 'current' | 'legacy' | 'empty'; backedUp: boolean };

export function load(backend: Backend): LoadResult {
    const raw = backend.getItem(SAVE_KEY);
    if (raw !== null) {
        try {
            const parsed = JSON.parse(raw);
            const ok = validate(parsed);
            if (ok) return { save: ok, source: 'current', backedUp: false };
        } catch {
            /* fall through to the backup below */
        }
        // Unreadable: keep the exact bytes, then start clean.
        try {
            backend.setItem(`${SAVE_KEY}:corrupt:${Date.now()}`, raw);
        } catch {
            /* a full quota must not stop the game from opening */
        }
        const legacy = readLegacy(backend);
        return { save: legacy ?? EMPTY_SAVE, source: legacy ? 'legacy' : 'empty', backedUp: true };
    }
    const legacy = readLegacy(backend);
    if (legacy) return { save: legacy, source: 'legacy', backedUp: false };
    return { save: EMPTY_SAVE, source: 'empty', backedUp: false };
}

export function save(backend: Backend, doc: SaveDoc): boolean {
    try {
        backend.setItem(SAVE_KEY, JSON.stringify({ ...doc, version: SAVE_VERSION }));
        return true;
    } catch {
        return false;
    }
}
