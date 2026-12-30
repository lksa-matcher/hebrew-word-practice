// The game is German. Every visible adult-facing string lives in ./i18n/de.ts;
// this module is the single way to read one, so a missing key shows up as the
// key itself instead of an empty line.
import {de, type StringKey} from './i18n/de';

export type {StringKey};

export function tr(key: StringKey): string {
    return de[key] ?? key;
}
