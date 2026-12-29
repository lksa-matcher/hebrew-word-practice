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

export function detectLang(nav = typeof navigator === 'undefined' ? '' : navigator.language): Lang {
    return nav.toLowerCase().startsWith('en') ? 'en' : 'de';
}

export function useLang(): [Lang, (l: Lang) => void] {
    const [lang, setLang] = useState<Lang>(() => {
        try {
            const saved = localStorage.getItem(LANG_KEY);
            if (saved === 'de' || saved === 'en') return saved;
        } catch { /* private mode: fall back to the browser language */ }
        return detectLang();
    });
    useEffect(() => {
        try { localStorage.setItem(LANG_KEY, lang); } catch { /* nothing to do */ }
        if (typeof document !== 'undefined') document.documentElement.lang = lang;
    }, [lang]);
    const set = useCallback((l: Lang) => setLang(l), []);
    return [lang, set];
}
