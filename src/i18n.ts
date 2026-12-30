// Every visible adult-facing string lives here, once per language. The child's
// Hebrew content (words, letters, phrases) is data, not UI text, and stays in
// App.tsx. Adding a language means adding one file with the same keys.
import { useCallback, useEffect, useState } from 'react';
import { de, type StringKey } from './i18n/de';
import { en } from './i18n/en';

export type Lang = 'de' | 'en';
export const LANGS: Lang[] = ['de', 'en'];
const TABLE: Record<Lang, Record<StringKey, string>> = { de, en };
const LANG_KEY = 'hebrew-hosted-demo-v1:lang';

export function t(lang: Lang, key: StringKey, vars?: Record<string, string | number>): string {
    let s = TABLE[lang][key] ?? TABLE.de[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
    return s;
}

// The game, its chapter names and everything a child reads are German, and German
// is the default on every device. English is a deliberate choice in the parents
// panel, not something a browser's language setting can switch on by itself.
export const DEFAULT_LANG: Lang = 'de';

export function detectLang(): Lang {
    return DEFAULT_LANG;
}

let current: Lang | null = null;
const listeners = new Set<() => void>();

function readLang(): Lang {
    if (current) return current;
    try {
        const saved = localStorage.getItem(LANG_KEY);
        if (saved === 'de' || saved === 'en') { current = saved; return saved; }
    } catch { /* private mode: keep the default */ }
    current = detectLang();
    return current;
}

export function useLang(): [Lang, (l: Lang) => void] {
    const [, force] = useState(0);
    useEffect(() => {
        const l = () => force(n => n + 1);
        listeners.add(l);
        return () => { listeners.delete(l); };
    }, []);
    const set = useCallback((l: Lang) => {
        current = l;
        try { localStorage.setItem(LANG_KEY, l); } catch { /* nothing to do */ }
        if (typeof document !== 'undefined') document.documentElement.lang = l;
        listeners.forEach(f => f());
    }, []);
    return [readLang(), set];
}
