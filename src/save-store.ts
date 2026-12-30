// The one save document for this browser, loaded through storage.ts: validated,
// migrated from the older keys on first run, and with an unreadable save copied
// aside before anything is replaced. The four older keys are still written in
// step, so a backup code from an earlier version keeps importing cleanly.

import {useEffect, useState} from 'react';
import {EMPTY_SAVE, load, save, type SaveDoc} from './storage';

const PREFIX = 'hebrew-hosted-demo-v1:';
const MIRROR = {
    progress: 'hebrew-progress.v1',
    tests: 'hebrew-tests.v1',
    day: 'hebrew-day.v1',
    meadow: 'hebrew-meadow.v1',
} as const;

export type ProgressMap = Record<string, { seen: number; right: number }>;
export type TestMap = Record<number, { passed: boolean; attempts: number }>;
export type DayMap = { date: string; lessons: number; extras: number };

type Backend = { getItem(k: string): string | null; setItem(k: string, v: string): void };

function store(): Backend | null {
    try { return window.localStorage; } catch { return null; }
}

let doc: SaveDoc = EMPTY_SAVE;
let writable = true;
let loaded = false;
const listeners = new Set<() => void>();

function loadOnce() {
    if (loaded) return;
    loaded = true;
    const b = store();
    if (!b) { writable = false; return; }
    try {
        doc = load(b).save;
    } catch {
        doc = EMPTY_SAVE;
        writable = false;
    }
}

function write(next: SaveDoc) {
    doc = next;
    const b = store();
    if (!b) { writable = false; listeners.forEach(l => l()); return; }
    writable = save(b, next);
    try {
        b.setItem(PREFIX + MIRROR.progress, JSON.stringify(next.progress));
        b.setItem(PREFIX + MIRROR.tests, JSON.stringify(next.tests));
        // keep the older shape the backup code expects (it validates day as {date,lessons,extras})
        b.setItem(PREFIX + MIRROR.day, JSON.stringify({ date: next.day.date, lessons: next.day.lessons, extras: 0 }));
        b.setItem(PREFIX + MIRROR.meadow, JSON.stringify(next.meadow));
    } catch { /* a full quota must not stop the game from running */ }
    listeners.forEach(l => l());
}

const dayOf = (d: SaveDoc['day']): DayMap => ({ date: d.date, lessons: d.lessons, extras: 0 });

export function useSave() {
    loadOnce();
    const [, force] = useState(0);
    useEffect(() => {
        const l = () => force(n => n + 1);
        listeners.add(l);
        return () => { listeners.delete(l); };
    }, []);
    return {
        progress: doc.progress as ProgressMap,
        tests: doc.tests as unknown as TestMap,
        day: dayOf(doc.day),
        meadow: doc.meadow,
        setProgress: (v: ProgressMap | ((cur: ProgressMap) => ProgressMap)) => {
            const cur = doc.progress as ProgressMap;
            write({ ...doc, progress: typeof v === 'function' ? v(cur) : v });
        },
        setTests: (v: TestMap | ((cur: TestMap) => TestMap)) => {
            const cur = doc.tests as unknown as TestMap;
            write({ ...doc, tests: (typeof v === 'function' ? v(cur) : v) as unknown as SaveDoc['tests'] });
        },
        setDay: (v: DayMap | ((cur: DayMap) => DayMap)) => {
            const cur = dayOf(doc.day);
            const next = typeof v === 'function' ? v(cur) : v;
            write({ ...doc, day: { date: next.date, lessons: next.lessons } });
        },
        setMeadow: (v: string[] | ((cur: string[]) => string[])) => {
            write({ ...doc, meadow: typeof v === 'function' ? v(doc.meadow) : v });
        },
        saved: {
            ready: true,
            message: writable
                ? 'Diese Test-Version speichert nur auf diesem Gerät.'
                : 'Der Browser speichert den Fortschritt hier nicht dauerhaft.',
        },
    };
}
