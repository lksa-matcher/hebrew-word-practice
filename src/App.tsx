import { ImportProgress, ExportProgress } from './progress-transfer';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Caption, Closing, FileButton, FileCard, Group, Header, Paragraph } from './local-ui';
import {Pictogram} from './pictograms';
import {SpeakGate,CaptureCheck,stopLessonMic} from './speech-lesson';
import { CLIPS } from './audio';
import './style.css';
import './local.css';
import './adventure.css';
import {AdventureIcon} from './adventure-icons';
import {WordArt} from './word-art';
import {PICNIC_BANNER} from './picnic-banner';
import {LetterTrace} from './trace';
import {deckDue, deckEnq, deckTake, deckTick} from './deck';
import {useSave} from './save-store';
import {tr} from './i18n';
import './rose.css';

// Audio: native-speaker recordings bundled with the app (Wikimedia Commons / Lingua Libre).
// Every clip is a whole WORD recording. There are no letter-name or isolated-phoneme clips -
// letter names and reading building blocks are spoken by the device's Hebrew computer voice
// (Web Speech API) where one is installed; letter tiles and quizzes always say "das Wort".

// Playback uses Web Audio with in-memory decode: the recording never travels as a URL,
// so media-element data-URI restrictions in some in-app browsers cannot block it.
// Falls back to a media element only if Web Audio is unavailable.
type AudioStatus = { state: 'idle' | 'playing' | 'error'; detail?: string };
let audioListener: ((s: AudioStatus) => void) | null = null;
export function onAudioStatus(fn: (s: AudioStatus) => void) { audioListener = fn; }
function reportAudio(s: AudioStatus) { try { audioListener?.(s); } catch { /* noop */ } }

let actx: AudioContext | null = null;
const buffers: Record<string, Promise<AudioBuffer>> = {};
function uriToBytes(uri: string): ArrayBuffer {
    const b64 = uri.slice(uri.indexOf(',') + 1);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
}
const fallbackEl = { current: null as HTMLAudioElement | null };
const playbackNodes=new Set<AudioBufferSourceNode>();
function quietBeforeMic(){
    playbackNodes.forEach(node=>{try{node.stop();}catch{/* already stopped */}});playbackNodes.clear();
    fallbackEl.current?.pause();
    try{window.speechSynthesis?.cancel();}catch{/* no voice */}
    reportAudio({state:'idle'});
}
// Plays word clips one after another with a short breath between them (for the greeting card).
async function playSequence(keys: string[]) {
    try {
        const AC: typeof AudioContext | undefined = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) throw new Error('no-web-audio');
        actx = actx || new AC();
        if (actx.state === 'suspended') await actx.resume();
        reportAudio({ state: 'playing' });
        let t = actx.currentTime + 0.05;
        for (const key of keys) {
            buffers[key] = buffers[key] || actx.decodeAudioData(uriToBytes(CLIPS[key]));
            const buf = await buffers[key];
            const src = actx.createBufferSource();
            src.buffer = buf;
            src.connect(actx.destination);
            playbackNodes.add(src);src.onended=()=>{playbackNodes.delete(src);};
            src.start(Math.max(t, actx.currentTime + 0.02));
            t = Math.max(t, actx.currentTime + 0.02) + buf.duration + 0.35;
        }
        const totalMs = Math.max(0, (t - actx.currentTime) * 1000);
        setTimeout(() => reportAudio({ state: 'idle' }), totalMs);
        console.log('hlg: playing sequence', keys.join(','));
    } catch (e) {
        console.warn('hlg: sequence failed, falling back to first clip', String(e));
        if (keys.length) play(keys[0]); else reportAudio({ state: 'error', detail: String(e) });
    }
}

async function play(key: string, current: () => boolean = () => true) {
    console.log('hlg: play', key, typeof CLIPS, !!CLIPS[key]);
    try {
        const AC: typeof AudioContext | undefined = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) throw new Error('no-web-audio');
        actx = actx || new AC();
        if (actx.state === 'suspended') await actx.resume();
        buffers[key] = buffers[key] || actx.decodeAudioData(uriToBytes(CLIPS[key]));
        const buf = await buffers[key];
        if (!current()) return;
        const src = actx.createBufferSource();
        src.buffer = buf;
        src.connect(actx.destination);
        playbackNodes.add(src);
        src.onended = () => {playbackNodes.delete(src);reportAudio({ state: 'idle' });};
        src.start();
        reportAudio({ state: 'playing' });
        console.log('hlg: playing', key);
    } catch (webaErr) {
        if (!current()) return;
        console.warn('hlg: webaudio failed, trying media element', key, String(webaErr));
        try {
            fallbackEl.current?.pause();
            const el = new Audio(CLIPS[key]);
            fallbackEl.current = el;
            await el.play();
            reportAudio({ state: 'playing' });
            el.onended = () => reportAudio({ state: 'idle' });
            console.log('hlg: playing via element', key);
        } catch (elErr) {
            console.warn('hlg: play failed', key, String(elErr));
            reportAudio({ state: 'error', detail: String(elErr) });
        }
    }
}

// A tiny synthesized happy chime for world moments (no assets, no network - two soft notes).
async function playChime() {
    try {
        const AC: typeof AudioContext | undefined = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        actx = actx || new AC();
        if (actx.state === 'suspended') await actx.resume();
        const t0 = actx.currentTime;
        [523.25, 659.25, 783.99].forEach((f, i) => {
            const o = (actx as AudioContext).createOscillator();
            const g = (actx as AudioContext).createGain();
            o.type = 'triangle';
            o.frequency.value = f;
            const t = t0 + i * 0.09;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
            o.connect(g);
            g.connect((actx as AudioContext).destination);
            o.start(t);
            o.stop(t + 0.42);
        });
    } catch { /* the chime is decoration; silence is fine */ }
}

// The browser's speechSynthesis speaks the things no native-speaker recording exists for:
// letter NAMES and the reading building blocks under taught words. Whole words stay the
// recorded native clips - those sound better and carry her pronunciation model.
// Not every device has a Hebrew voice installed; where none exists the buttons stay hidden.
type SpeechState = 'pending' | 'yes' | 'no';
function hebrewVoiceOk(): boolean {
    try {
        if (!('speechSynthesis' in window)) return false;
        return window.speechSynthesis.getVoices().some(v => v.localService && (v.lang || '').toLowerCase().replace('_', '-').startsWith('he'));
    } catch { return false; }
}
function useHebrewSpeech(): { state: SpeechState; speak: (text: string) => void } {
    const [state, setState] = useState<SpeechState>(() => hebrewVoiceOk() ? 'yes' : 'pending');
    useEffect(() => {
        if (!('speechSynthesis' in window)) { setState('no'); return; }
        let alive = true;
        const check = () => { if (alive) setState(hebrewVoiceOk() ? 'yes' : 'no'); };
        check();
        window.speechSynthesis.addEventListener?.('voiceschanged', check);
        const t = setTimeout(check, 1500); // some browsers populate the voice list late
        return () => { alive = false; window.speechSynthesis.removeEventListener?.('voiceschanged', check); clearTimeout(t); };
    }, []);
    const speak = (text: string) => {
        try {
            const synth = window.speechSynthesis;
            synth.cancel();
            const u = new SpeechSynthesisUtterance(text);
            u.lang = 'he-IL';
            const v = synth.getVoices().find(v => v.localService && (v.lang || '').toLowerCase().replace('_', '-').startsWith('he'));
            if (v) u.voice = v;
            u.rate = 0.85; // gentle speed for a young listener
            u.onend = () => reportAudio({ state: 'idle' });
            u.onerror = () => reportAudio({ state: 'idle' });
            reportAudio({ state: 'playing' });
            synth.speak(u);
        } catch { /* the computer voice is a bonus; silence is fine */ }
    };
    return { state, speak };
}

// ---------- Data (pointed spellings cross-checked against Wiktionary; recordings by native speakers) ----------

type Letter = { glyph: string; glyphTaught?: string; name: string; sound: string; short?: string; word: string; gloss: string; emoji: string; clip: string };
type Word = { he: string; translit: string; gloss: string; emoji: string; clip: string };

const WORDS: Record<string, Word> = {
    abba:    { he: 'אַבָּא',  translit: 'abba',    gloss: 'Papa',            emoji: '👨', clip: 'abba' },
    ima:     { he: 'אִמָּא',  translit: 'ima',     gloss: 'Mama',            emoji: '👩', clip: 'ima' },
    bejza:   { he: 'בֵּיצָה', translit: 'bejtsa',   gloss: 'Ei',              emoji: '🥚', clip: 'bejza' },
    gan:     { he: 'גַּן',    translit: 'gan',     gloss: 'Garten',          emoji: '🌳', clip: 'gan' },
    dag:     { he: 'דָּג',    translit: 'dag',     gloss: 'Fisch',           emoji: '🐟', clip: 'dag' },
    majim:   { he: 'מַיִם',   translit: 'majim',   gloss: 'Wasser',          emoji: '💧', clip: 'majim' },
    har:     { he: 'הָר',     translit: 'har',     gloss: 'Berg',            emoji: '⛰️', clip: 'har' },
    ner:     { he: 'נֵר',     translit: 'ner',     gloss: 'Kerze',           emoji: '🕯️', clip: 'ner' },
    sus:     { he: 'סוּס',    translit: 'sus',     gloss: 'Pferd',           emoji: '🐴', clip: 'sus' },
    lajla:   { he: 'לַיְלָה', translit: 'lajla',   gloss: 'Nacht',           emoji: '🌙', clip: 'lajla' },
    varod:   { he: 'וָרוֹד',  translit: 'warod',   gloss: 'rosa',            emoji: '🌸', clip: 'varod' },
    zeev:    { he: 'זְאֵב',   translit: 'seew',    gloss: 'Wolf',            emoji: '🐺', clip: 'zeev' },
    ajin:    { he: 'עַיִן',   translit: 'ajin',    gloss: 'Auge',            emoji: '👁️', clip: 'ajin' },
    tsipor:  { he: 'צִפּוֹר', translit: 'tsipor',  gloss: 'Vogel',           emoji: '🐦', clip: 'tsipor' },
    kof:     { he: 'קוֹף',    translit: 'kof',     gloss: 'Affe',            emoji: '🐵', clip: 'kof' },
    schalom: { he: 'שָׁלוֹם', translit: 'schalom', gloss: 'Hallo, Frieden',  emoji: '👋', clip: 'schalom' },
    tapuach: { he: 'תַּפּוּחַ', translit: 'tapuach', gloss: 'Apfel',          emoji: '🍎', clip: 'tapuach' },
    perach:  { he: 'פֶּרַח',  translit: 'perach',  gloss: 'Blume',           emoji: '🌷', clip: 'perach' },
    kelev:   { he: 'כֶּלֶב',  translit: 'kelew',   gloss: 'Hund',            emoji: '🐶', clip: 'kelev' },
    chatul:  { he: 'חָתוּל',  translit: 'chatul',  gloss: 'Katze',           emoji: '🐱', clip: 'chatul' },
    kochav:  { he: 'כּוֹכָב', translit: 'kochaw',  gloss: 'Stern',           emoji: '⭐', clip: 'kochav' },
    tov:     { he: 'טוֹב',    translit: 'tow',     gloss: 'gut',             emoji: '👍', clip: 'tov' },
    jeled:   { he: 'יֶלֶד',   translit: 'jeled',   gloss: 'Junge',           emoji: '👦', clip: 'jeled' },
    rakevet: { he: 'רַכֶּבֶת', translit: 'rakewet', gloss: 'Zug',             emoji: '🚂', clip: 'rakevet' },
    parpar:  { he: 'פַּרְפַּר', translit: 'parpar', gloss: 'Schmetterling',  emoji: '🦋', clip: 'parpar' },
    lev:     { he: 'לֵב',     translit: 'lew',     gloss: 'Herz',            emoji: '❤️', clip: 'lev' },
    dov:     { he: 'דּוֹב',   translit: 'dow',     gloss: 'Bär',             emoji: '🐻', clip: 'dov' },
    melech:  { he: 'מֶלֶךְ',  translit: 'melech',  gloss: 'König',           emoji: '👑', clip: 'melech' },
    ets:     { he: 'עֵץ',    translit: 'etz',     gloss: 'Baum',            emoji: '🌲', clip: 'ets' },
};
const WORD_LIST = Object.values(WORDS);
// The verified sample for ets is consistently mis-transcribed. Keep teaching it,
// but do not randomly draw it as the mandatory spoken check for this test build.
const canCheckWord=(w:Word)=>w.clip!=='ets';

type Level = { name: string; emoji: string; letters: Letter[]; words: Word[]; finals?: boolean };

const LEVELS: Level[] = [
    { name: 'Erste Schritte', emoji: '🌱', letters: [
        { glyph: 'א', name: 'alef', sound: 'fast lautlos - trägt den Vokal', short: 'fast lautlos', word: WORDS.abba.he, gloss: 'Papa', emoji: '👨', clip: 'abba' },
        { glyph: 'ב', glyphTaught: 'בּ', name: 'bet', sound: 'b mit Punkt - ohne Punkt weich: w (wie in זְאֵב)', short: 'b (mit Punkt)', word: WORDS.bejza.he, gloss: 'Ei', emoji: '🥚', clip: 'bejza' },
        { glyph: 'ג', name: 'gimel', sound: 'g', word: WORDS.gan.he, gloss: 'Garten', emoji: '🌳', clip: 'gan' },
        { glyph: 'ד', name: 'dalet', sound: 'd', word: WORDS.dag.he, gloss: 'Fisch', emoji: '🐟', clip: 'dag' },
        { glyph: 'מ', name: 'mem', sound: 'm', word: WORDS.majim.he, gloss: 'Wasser', emoji: '💧', clip: 'majim' },
    ], words: [WORDS.abba, WORDS.ima, WORDS.bejza, WORDS.gan, WORDS.dag, WORDS.majim] },
    { name: 'Neue Freunde', emoji: '🌿', letters: [
        { glyph: 'ה', name: 'he', sound: 'h', word: WORDS.har.he, gloss: 'Berg', emoji: '⛰️', clip: 'har' },
        { glyph: 'נ', name: 'nun', sound: 'n', word: WORDS.ner.he, gloss: 'Kerze', emoji: '🕯️', clip: 'ner' },
        { glyph: 'ס', name: 'samech', sound: 'ss, stimmlos (wie in „Wasser“) - nicht weich wie in „Sonne“', short: 'ss', word: WORDS.sus.he, gloss: 'Pferd', emoji: '🐴', clip: 'sus' },
        { glyph: 'ל', name: 'lamed', sound: 'l', word: WORDS.lajla.he, gloss: 'Nacht', emoji: '🌙', clip: 'lajla' },
        { glyph: 'ו', name: 'vav', sound: 'w', word: WORDS.varod.he, gloss: 'rosa', emoji: '🌸', clip: 'varod' },
        { glyph: 'ז', name: 'sajin', sound: 'weiches s (wie in „Sonne“)', short: 's (weich)', word: WORDS.zeev.he, gloss: 'Wolf', emoji: '🐺', clip: 'zeev' },
    ], words: [WORDS.har, WORDS.ner, WORDS.sus, WORDS.lajla, WORDS.varod, WORDS.zeev] },
    { name: 'Weiter geht es', emoji: '🌷', letters: [
        { glyph: 'ע', name: 'ajin', sound: 'fast lautlos - trägt den Vokal', short: 'fast lautlos', word: WORDS.ajin.he, gloss: 'Auge', emoji: '👁️', clip: 'ajin' },
        { glyph: 'צ', name: 'tsadi', sound: 'ts (wie in „Zwiebel“)', short: 'ts', word: WORDS.tsipor.he, gloss: 'Vogel', emoji: '🐦', clip: 'tsipor' },
        { glyph: 'ק', name: 'kuf', sound: 'k', word: WORDS.kof.he, gloss: 'Affe', emoji: '🐵', clip: 'kof' },
        { glyph: 'ש', name: 'schin', sound: 'sch', word: WORDS.schalom.he, gloss: 'Hallo', emoji: '👋', clip: 'schalom' },
        { glyph: 'ת', name: 'tav', sound: 't', word: WORDS.tapuach.he, gloss: 'Apfel', emoji: '🍎', clip: 'tapuach' },
        { glyph: 'פ', glyphTaught: 'פּ', name: 'pe', sound: 'p mit Punkt - ohne Punkt weich: f (wie in קוֹף)', short: 'p (mit Punkt)', word: WORDS.perach.he, gloss: 'Blume', emoji: '🌷', clip: 'perach' },
    ], words: [WORDS.ajin, WORDS.tsipor, WORDS.kof, WORDS.schalom, WORDS.tapuach, WORDS.perach] },
    { name: 'Starke Buchstaben', emoji: '🌳', letters: [
        { glyph: 'ח', name: 'chet', sound: 'ch hinten im Hals (wie in „Bach“, nicht wie in „ich“)', short: 'ch (hinten im Hals)', word: WORDS.chatul.he, gloss: 'Katze', emoji: '🐱', clip: 'chatul' },
        { glyph: 'ט', name: 'tet', sound: 't', word: WORDS.tov.he, gloss: 'gut', emoji: '👍', clip: 'tov' },
        { glyph: 'י', name: 'jod', sound: 'j (wie in „Jacke“)', word: WORDS.jeled.he, gloss: 'Junge', emoji: '👦', clip: 'jeled' },
        { glyph: 'כ', glyphTaught: 'כּ', name: 'kaf', sound: 'k mit Punkt - ohne Punkt weich: ch (כּוֹכָב hat beides)', word: WORDS.kochav.he, gloss: 'Stern', emoji: '⭐', clip: 'kochav' },
        { glyph: 'ר', name: 'resch', sound: 'r (hinten im Hals)', word: WORDS.rakevet.he, gloss: 'Zug', emoji: '🚂', clip: 'rakevet' },
    ], words: [WORDS.chatul, WORDS.tov, WORDS.jeled, WORDS.kochav, WORDS.kelev, WORDS.rakevet] },
    { name: 'Verwandlung', emoji: '🎭', finals: true, letters: [
        { glyph: 'ם', name: 'mem am Ende', sound: 'm - am Wortende schreibt sich mem so', word: WORDS.majim.he, gloss: 'Wasser', emoji: '💧', clip: 'majim' },
        { glyph: 'ן', name: 'nun am Ende', sound: 'n - am Wortende schreibt sich nun so', word: WORDS.gan.he, gloss: 'Garten', emoji: '🌳', clip: 'gan' },
        { glyph: 'ף', name: 'pe am Ende', sound: 'f - pe ohne Punkt klingt weich; am Wortende sieht pe so aus', word: WORDS.kof.he, gloss: 'Affe', emoji: '🐵', clip: 'kof' },
        { glyph: 'ך', name: 'kaf am Ende', sound: 'ch wie in Bach - kaf ohne Punkt klingt weich; am Wortende sieht kaf so aus', word: WORDS.melech.he, gloss: 'König', emoji: '👑', clip: 'melech' },
        { glyph: 'ץ', name: 'tsadi am Ende', sound: 'ts - am Wortende schreibt sich tsadi so', word: WORDS.ets.he, gloss: 'Baum', emoji: '🌲', clip: 'ets' },
    ], words: [WORDS.gan, WORDS.majim, WORDS.kof, WORDS.schalom, WORDS.ajin, WORDS.melech, WORDS.ets] },
    { name: 'Kleine Schätze', emoji: '🦋', letters: [], words: [WORDS.parpar, WORDS.lev, WORDS.dov] },
];

const CONFUSABLES: [string, string, string][] = [
    ['ב', 'כ', 'bet / kaf'],
    ['ד', 'ר', 'dalet / resch'],
    ['ה', 'ח', 'he / chet'],
    ['ח', 'ת', 'chet / tav'],
    ['ו', 'ז', 'vav / sajin'],
    ['י', 'ו', 'jod / vav'],
    ['ס', 'ם', 'samech / mem am Ende'],
    ['כ', 'ך', 'kaf / kaf am Ende'],
    ['נ', 'ן', 'nun / nun am Ende'],
];

// Hebrew names of the letters, spoken by the computer voice (Web Speech) in the letter explorer.
const LETTER_HE_NAME: Record<string, string> = {
    'א': 'אָלֶף', 'ב': 'בֵּית', 'ג': 'גִּימֶל', 'ד': 'דָּלֶת', 'ה': 'הֵי', 'ו': 'וָו', 'ז': 'זַיִן',
    'ח': 'חֵית', 'ט': 'טֵית', 'י': 'יוֹד', 'כ': 'כַּף', 'ל': 'לָמֶד', 'מ': 'מֵם', 'נ': 'נוּן',
    'ס': 'סָמֶךְ', 'ע': 'עַיִן', 'פ': 'פֵּא', 'צ': 'צָדִי', 'ק': 'קוֹף', 'ר': 'רֵישׁ', 'ש': 'שִׁין', 'ת': 'תָּו',
    'ם': 'מֵם סוֹפִית', 'ן': 'נוּן סוֹפִית', 'ף': 'פֵּא סוֹפִית', 'ך': 'כַּף סוֹפִית', 'ץ': 'צָדִי סוֹפִית',
};

// ---------- Vowel helpers (Klang-Helfer): the five vowel sounds, taught from the early stops ----------
// Source-grounded (gen13 audit): patach+qamatz = a, chirik = i, tsere+segol = e, cholam (with vav) = o, shuruk = u.
// shva is NOT taught (word-specific: silent in lajla/parpar/melech, spoken in zeev); furtive patach (tapuach) NOT taught.
const VOWEL_INFO: Record<string, { label: string; hint: string; word: keyof typeof WORDS; sign: string }> = {
    a: { label: 'a', hint: 'a wie in „Mama“', word: 'gan', sign: 'בַּ בָּ' },
    i: { label: 'i', hint: 'i wie in „Insel“', word: 'ima', sign: 'בִּ' },
    e: { label: 'e', hint: 'e - kurz und klar', word: 'lev', sign: 'בֵּ בֶּ' },
    o: { label: 'o', hint: 'o wie in „Foto“ - das ו schweigt', word: 'tov', sign: 'בּוֹ' },
    u: { label: 'u', hint: 'u wie in „Hut“', word: 'sus', sign: 'בּוּ' },
};
const VOWEL_ORDER = ['a', 'i', 'e', 'o', 'u'];

type Seg = { letter: string; marks: string[] };
function segmentsOf(he: string): Seg[] {
    const segs: Seg[] = [];
    for (const ch of he) {
        const o = ch.codePointAt(0)!;
        if (o >= 0x0591 && o <= 0x05C7) { if (segs.length) segs[segs.length - 1].marks.push(ch); }
        else segs.push({ letter: ch, marks: [] });
    }
    return segs;
}
function segVowel(seg: Seg): string | null {
    for (const m of seg.marks) {
        const o = m.codePointAt(0)!;
        if (o === 0x05B7 || o === 0x05B8) return 'a';
        if (o === 0x05B4) return 'i';
        if (o === 0x05B5 || o === 0x05B6) return 'e';
        if (o === 0x05B9) return 'o';
    }
    if (seg.letter === 'ו' && seg.marks.some(m => m.codePointAt(0) === 0x05BC)) return 'u';
    return null;
}
// Vowel-letter pairs count as ONE vowel unit (gen13 audit): cholam/shuruk vav, tsere-yod, final qamatz-he/alef are not consonants.
function isMater(segs: Seg[], i: number): boolean {
    const s = segs[i], prev = segs[i - 1];
    if (s.letter === 'ו' && (segVowel(s) === 'o' || segVowel(s) === 'u')) return true;
    if (s.letter === 'י' && prev && prev.marks.some(m => m.codePointAt(0) === 0x05B5)) return true;
    if ((s.letter === 'ה' || s.letter === 'א') && i === segs.length - 1 && prev && prev.marks.some(m => m.codePointAt(0) === 0x05B8)) return true;
    return false;
}
function vowelsOf(he: string): string[] {
    const segs = segmentsOf(he);
    const out: string[] = [];
    segs.forEach((seg, i) => {
        if (isMater(segs, i)) {
            if (seg.letter === 'ו') { const v = segVowel(seg); if (v && !out.includes(v)) out.push(v); }
            if (seg.letter === 'י') { if (!out.includes('e')) out.push('e'); }
            return;
        }
        const v = segVowel(seg);
        if (v && !out.includes(v)) out.push(v);
    });
    return out;
}

// A word with its vowel signs tinted per sound: support for supported reading (teach steps, word tab).
// The reading quiz keeps the plain word - that is the clean decoding check.
function HebrewWord({ he }: { he: string }) {
    const segs = segmentsOf(he);
    return <span dir="rtl" lang="he">{segs.map((seg, i) => {
        const v = isMater(segs, i) && seg.letter === 'י' ? 'e' : segVowel(seg);
        return <span key={i} className={v ? 'hlg-vw hlg-vw-' + v : undefined}>{seg.letter}{seg.marks.join('')}</span>;
    })}</span>;
}

// Reading scaffold: sound keys per written unit, German approximations consistent with the audited letter captions.
// Dagesh decides bet/kaf/pe (בּ=b, ב=w; כּ=k, כ=ch; פּ=p, פ=f). Carriers א/ע contribute only their vowel.
// shva and furtive patach stay word-by-word (gen13 audit): words containing them get no ladder, never a guessed rule.
const CONS_DE: Record<string, string> = { 'א': '', 'ע': '', 'ב': 'w', 'ג': 'g', 'ד': 'd', 'ה': 'h', 'ו': 'w', 'ז': 's', 'ח': 'ch', 'ט': 't', 'י': 'j', 'כ': 'ch', 'ך': 'ch', 'ל': 'l', 'מ': 'm', 'ם': 'm', 'נ': 'n', 'ן': 'n', 'ס': 'ss', 'פ': 'f', 'ף': 'f', 'צ': 'ts', 'ץ': 'ts', 'ק': 'k', 'ר': 'r', 'ש': 'sch', 'ת': 't' };
const DOT_BC = '\u05BC', SHIN_L = '\u05C2', SHVA = '\u05B0', PATACH = '\u05B7';
const DOTTED_DE: Record<string, string> = { 'ב': 'b', 'כ': 'k', 'פ': 'p' };

function ladderUnits(he: string): { text: string; key: string }[] | null {
    const segs = segmentsOf(he);
    if (segs.some(s => s.marks.includes(SHVA))) return null;
    const last = segs[segs.length - 1];
    if ((last.letter === 'ח' || last.letter === 'ע' || last.letter === 'ה') && last.marks.includes(PATACH)) return null;
    const units: { text: string; key: string }[] = [];
    segs.forEach((seg, i) => {
        if (isMater(segs, i)) {
            const u = units[units.length - 1];
            u.text += seg.letter + seg.marks.join('');
            if (seg.letter === 'ו') { const v = segVowel(seg); if (v) u.key += v; }
            return;
        }
        let cons = CONS_DE[seg.letter] ?? '';
        if (seg.marks.includes(DOT_BC) && DOTTED_DE[seg.letter]) cons = DOTTED_DE[seg.letter];
        if (seg.letter === 'ש' && seg.marks.includes(SHIN_L)) cons = 's';
        units.push({ text: seg.letter + seg.marks.join(''), key: cons + (segVowel(seg) ?? '') });
    });
    return units;
}

// "So liest du es": the teach word broken into its sounding units, in reading order (right to left).
// Rungs are VISUAL only - no recording exists for isolated units, so nothing here plays audio.
// Whole-word playback is the big word tile above (the only thing that plays the full recording).
function SegmentLadder({ he }: { he: string }) {
    const units = useMemo(() => ladderUnits(he), [he]);
    const speech = useHebrewSpeech();
    if (!units) return null;
    const canSpeak = speech.state === 'yes';
    return <>
        <Caption>{canSpeak
            ? 'So liest du es - von rechts nach links, Baustein für Baustein. Tippe einen Baustein an: die Computerstimme liest ihn vor. Das ganze Wort hörst du oben.'
            : 'So liest du es - von rechts nach links, Baustein für Baustein. Hören: tippe das große Wort oben an.'}</Caption>
        <div className="hlg-ladder" dir="rtl">
            {units.map((u, i) => canSpeak
                ? <button key={i} className="hlg-rung hlg-rung-btn" onClick={() => speech.speak(u.text)}>
                    <span className="hlg-rung-he" lang="he">{u.text}</span>
                    <span className="hlg-rung-key">{u.key}</span>
                </button>
                : <div key={i} className="hlg-rung">
                    <span className="hlg-rung-he" lang="he">{u.text}</span>
                    <span className="hlg-rung-key">{u.key}</span>
                </div>)}
        </div>
    </>;
}

// Syllable blending: 10 consonants x 5 vowel helpers. cholam/shuruk written with vav (the corpus spelling).
// [letter, German consonant, post-vowel dot]: dagesh on ב ג ד ת and shin dot on ש, matching the corpus spelling (בַּ, תַּפּוּחַ, שָׁלוֹם).
// The dot changes the sound only for bet (undotted ב reads /v/, not /b/); on ג ד ת it is written but does not change pronunciation in modern Hebrew.
const SYL_LETTERS: [string, string, string][] = [['ב', 'b', '\u05BC'], ['ג', 'g', '\u05BC'], ['ד', 'd', '\u05BC'], ['ל', 'l', ''], ['מ', 'm', ''], ['נ', 'n', ''], ['ס', 's', ''], ['ש', 'sch', '\u05C1'], ['ת', 't', '\u05BC'], ['ק', 'k', '']];
const SYL_VOWELS: [string, string][] = [['\u05B7', 'a'], ['\u05B4', 'i'], ['\u05B5', 'e'], ['וֹ', 'o'], ['וּ', 'u']];
// For a/i/e the corpus order is letter+vowel+dot (בַּ, תַּ); for o/u it is letter+dot+vav+mark (כּוֹ, תַּפּוּחַ).
const makeSyl = (h: string, dot: string, mark: string) => mark.startsWith('ו') ? h + dot + mark : h + mark + dot;
const SYLLABLES: string[] = SYL_LETTERS.flatMap(([h, , dot]) => SYL_VOWELS.map(([mark]) => makeSyl(h, dot, mark)));
const SYL_SOUND: Record<string, string> = Object.fromEntries(SYL_LETTERS.flatMap(([h, de, dot]) => SYL_VOWELS.map(([mark, v]) => [makeSyl(h, dot, mark), de + v])));

// Which printed words fit her curriculum so far: every consonant (incl. end-of-word shapes) has been introduced by her stop.
// This is letter COVERAGE, not proven decoding skill - vowel helpers are taught as sounds, not yet every sign.
// ---------- Sentences stop ("Erste Sätze"): first two-word phrases from known words ----------
// Grammar-safe by construction: only masculine nouns pair with the recorded masculine
// adjective forms tov/varod; greetings need no agreement. Audio reuses her existing
// native-speaker clips word by word via playSequence - no new recordings needed.
type Phrase = { id: string; words: [Word, Word]; he: string; gloss: string; emoji: string };
const PHRASES: Phrase[] = [
    { id: 'lajla-tov', words: [WORDS.lajla, WORDS.tov], he: 'לַיְלָה טוֹב', gloss: 'Gute Nacht!', emoji: '🌙👍' },
    { id: 'jeled-tov', words: [WORDS.jeled, WORDS.tov], he: 'יֶלֶד טוֹב', gloss: 'ein braver Junge', emoji: '👦👍' },
    { id: 'kelev-tov', words: [WORDS.kelev, WORDS.tov], he: 'כֶּלֶב טוֹב', gloss: 'ein braver Hund', emoji: '🐶👍' },
    { id: 'sus-varod', words: [WORDS.sus, WORDS.varod], he: 'סוּס וָרוֹד', gloss: 'ein rosa Pferd', emoji: '🐴🌸' },
    { id: 'dag-varod', words: [WORDS.dag, WORDS.varod], he: 'דָּג וָרוֹד', gloss: 'ein rosa Fisch', emoji: '🐟🌸' },
    { id: 'schalom-abba', words: [WORDS.schalom, WORDS.abba], he: 'שָׁלוֹם אַבָּא', gloss: 'Hallo, Papa!', emoji: '👋👨' },
    { id: 'schalom-ima', words: [WORDS.schalom, WORDS.ima], he: 'שָׁלוֹם אִמָּא', gloss: 'Hallo, Mama!', emoji: '👋👩' },
    { id: 'tapuach-tov', words: [WORDS.tapuach, WORDS.tov], he: 'תַּפּוּחַ טוֹב', gloss: 'ein leckerer Apfel', emoji: '🍎👍' },
];
// The sentences stop sits after the six word stops; its test record lives at tests[SENTENCE_STOP].
const SENTENCE_STOP = LEVELS.length;
const playPhrase = (p: Phrase) => playSequence(p.words.map(w => w.clip));

function coveredByTaughtLetters(w: Word, letters: Set<string>): boolean {
    const segs = segmentsOf(w.he);
    return segs.every((seg, i) => isMater(segs, i) || letters.has(seg.letter));
}
const taughtUpTo = (level: number) => new Set(LEVELS.slice(0, level + 1).flatMap(l => l.letters.map(x => x.glyph)));

// ---------- Small building blocks ----------

function shuffle<T>(arr: T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}

type Progress = Record<string, { seen: number; right: number }>;
type Mark = (key: string, ok: boolean) => void;

const seenOf = (p: Progress, k: string) => p[k]?.seen ?? 0;
const rightOf = (p: Progress, k: string) => p[k]?.right ?? 0;
const wordTouched = (p: Progress, w: Word) => rightOf(p, 'W:' + w.he) + rightOf(p, 'P:' + w.he) + rightOf(p, 'R:' + w.he) + rightOf(p, 'RA:' + w.he) + rightOf(p, 'M:' + w.he) >= 1;
const wordBloomed = (p: Progress, w: Word) => rightOf(p, 'W:' + w.he) + rightOf(p, 'P:' + w.he) >= 3;

// Adaptive target pick: with practice history, draw from the least-mastered half of the pool
// and never serve the same target twice in a row. Without history it stays a plain random pick.
function pickAdaptive<T>(pool: T[], key: (t: T) => string, progress: Progress | undefined, last: string | null): T {
    deckTick();
    const due = deckTake(key, pool);
    if (due) return due;
    let cand = pool;
    if (progress && pool.length > 3) {
        const sorted = [...pool].sort((a, b) => rightOf(progress, key(a)) - rightOf(progress, key(b)));
        cand = sorted.slice(0, Math.max(2, Math.ceil(sorted.length / 2)));
    }
    const fresh = cand.filter(t => key(t) !== last);
    const src = fresh.length > 0 ? fresh : cand;
    return src[Math.floor(Math.random() * src.length)];
}

const wordFirstLetter = (w: Word) => segmentsOf(w.he)[0]?.letter ?? '';
// Hard word distractors begin with the same letter as the target (sound-alike choices);
// when none exist yet, they fall back to ordinary random words - never to untaught material.
function pickWordDistractors(target: Word, words: Word[], hard: boolean, n = 3): Word[] {
    const rest = words.filter(w => w.he !== target.he);
    if (!hard) return shuffle(rest).slice(0, n);
    const same = shuffle(rest.filter(w => wordFirstLetter(w) === wordFirstLetter(target)));
    const diff = shuffle(rest.filter(w => wordFirstLetter(w) !== wordFirstLetter(target)));
    return [...same, ...diff].slice(0, n);
}

function Tile({ text, onPress, big, state }: { text: string; onPress?: () => void; big?: boolean; state?: 'idle' | 'right' | 'wrong' }) {
    return <button
        className={`hlg-tile${big ? ' hlg-tile-big' : ''}${state && state !== 'idle' ? ' hlg-' + state : ''}`}
        onClick={onPress} dir="rtl" lang="he">{text}</button>;
}

// The picture tile is a picture only, so the word itself is its accessible name:
// screen readers and tests get "Ei", "Papa", ... instead of an unnamed button.
function PicTile({ emoji, label, clip, onPress, state }: { emoji: string; label?:string; clip?:string; onPress: () => void; state?: 'idle' | 'right' | 'wrong' }) {
    return <button
        className={`hlg-tile hlg-pic${state && state !== 'idle' ? ' hlg-' + state : ''}`}
        aria-label={label || emoji}
        onClick={onPress}><WordArt clip={clip} emoji={emoji} label={label||emoji}/></button>;
}

// ---------- Reusable quiz blocks ----------

// One correction panel for every quiz: on a wrong answer it names what she
// picked, names the right answer, offers the recording again and lets her try
// the same card once more instead of moving on.
function CorrectionPanel({ picked, correct, explanation, onHear, onRetry, onNext }: {
    picked?: React.ReactNode; correct: React.ReactNode; explanation?: React.ReactNode;
    onHear?: () => void; onRetry?: () => void; onNext?: () => void;
}) {
    const wrong = picked !== undefined && picked !== null;
    return <div className="hlg-center hlg-correction" role="status">
        {wrong && <Paragraph><b>{tr('yourChoice')}</b> {picked}</Paragraph>}
        {wrong && <Paragraph><b>{tr('correctIs')}</b> {correct}</Paragraph>}
        {!wrong && <Paragraph>{correct}</Paragraph>}
        {explanation && <Paragraph>{explanation}</Paragraph>}
        {wrong && onHear && <FileButton variant="secondary" compact onClick={onHear}>Richtiges Wort anhören</FileButton>}
        {wrong && onRetry
            ? <FileButton onClick={onRetry}>{tr('tryAgain')}</FileButton>
            : onNext ? <FileButton variant="primary" onClick={onNext}>{tr('next')}</FileButton> : null}
    </div>;
}

// Hear a WORD, pick its starting letter. The prompt says "the word", never "the letter sound".
function LetterQuiz({ letters, mark, onDone, excludeClips, rounds = 1, hard = false, progress }: { letters: Letter[]; mark: Mark; onDone?: () => void; excludeClips?: string[]; rounds?: number; hard?: boolean; progress?: Progress }) {
    // hard mode (review): distractors prefer the look-alike twins from CONFUSABLES before random fillers.
    const pickOthers = (target: Letter): Letter[] => {
        if (!hard) return shuffle(letters.filter(l => l.glyph !== target.glyph)).slice(0, 3);
        const cg = CONFUSABLES.filter(([a, b]) => a === target.glyph || b === target.glyph).map(([a, b]) => a === target.glyph ? b : a);
        const confL = shuffle(letters.filter(l => cg.includes(l.glyph)));
        const rest = shuffle(letters.filter(l => l.glyph !== target.glyph && !cg.includes(l.glyph)));
        return [...confL, ...rest].slice(0, 3);
    };
    const lastRef = useRef<string | null>(null);
    const pickTarget = (): Letter => {
        const cand = excludeClips?.length ? letters.filter(l => !excludeClips.includes(l.clip)) : letters;
        const pool = cand.length > 0 ? cand : letters;
        const t = pickAdaptive(pool, l => 'L:' + l.glyph, progress, lastRef.current);
        lastRef.current = t.glyph;
        return t;
    };
    const [quiz, setQuiz] = useState<{ target: Letter; options: Letter[]; picked: string | null }>(() => {
        const target = pickTarget();
        const others = pickOthers(target);
        return { target, options: shuffle([target, ...others]), picked: null };
    });
    const played = useRef(false);
    if (!played.current) { played.current = true; setTimeout(() => play(quiz.target.clip), 50); }
    const next = () => {
        const target = pickTarget();
        const others = pickOthers(target);
        setQuiz({ target, options: shuffle([target, ...others]), picked: null });
        play(target.clip);
    };
    const [round, setRound] = useState(0);
    const goNext = () => {
        if (!onDone) { next(); return; }
        // A card is still due: the round keeps going until every card came back right.
        if (round + 1 >= rounds && !deckDue()) { onDone(); return; }
        setRound(round + 1); next();
    };
    return <>
        <Paragraph>Hör gut zu: <b>Mit welchem Buchstaben fängt das Wort an?</b></Paragraph>
        <div className="hlg-center">
            <FileButton variant="secondary" compact onClick={() => play(quiz.target.clip)}>Nochmal hören</FileButton>
        </div>
        <div className="hlg-grid">
            {quiz.options.map(o => <Tile key={o.glyph} text={o.glyphTaught ?? o.glyph}
                state={quiz.picked === o.glyph ? (o.glyph === quiz.target.glyph ? 'right' : 'wrong') : 'idle'}
                onPress={() => {
                    if (quiz.picked) return;
                    const ok = o.glyph === quiz.target.glyph;
                    mark('L:' + quiz.target.glyph, ok);
                    if (!ok) deckEnq('L:' + quiz.target.glyph);
                    setQuiz({ ...quiz, picked: o.glyph });
                    if (ok) play(quiz.target.clip);
                }} />)}
        </div>
        {quiz.picked && <CorrectionPanel
            picked={quiz.picked === quiz.target.glyph ? undefined : quiz.picked}
            correct={<>Richtig! Das ist <b>{quiz.target.name}</b>, wie in <span dir="rtl" lang="he">{quiz.target.word}</span> ({quiz.target.gloss}).</>}
            explanation={quiz.picked === quiz.target.glyph ? undefined : <>Gesucht war <b>{quiz.target.name}</b> wie in <span dir="rtl" lang="he">{quiz.target.word}</span> ({quiz.target.gloss}).</>}
            onHear={() => play(quiz.target.clip)}
            onRetry={() => setQuiz({ ...quiz, picked: null })}
            onNext={goNext} />}
    </>;
}

// Hear a WORD, pick its picture - the receptive spoken-meaning task (no reading needed).
function PictureQuiz({ words, mark, onDone, fixedTarget, rounds = 1, hard = false, progress, speakRequired = false, onSpeechSkip }: { words: Word[]; mark: Mark; onDone?: () => void; fixedTarget?: Word; rounds?: number; hard?: boolean; progress?: Progress; speakRequired?: boolean; onSpeechSkip?:()=>void }) {
    const lastRef = useRef<string | null>(null);
    const pickTarget = (): Word => {
        const t = fixedTarget ?? pickAdaptive(speakRequired?words.filter(canCheckWord):words, w => 'P:' + w.he, progress, lastRef.current);
        lastRef.current = t.he;
        return t;
    };
    const [quiz, setQuiz] = useState<{ target: Word; options: Word[]; picked: string | null }>(() => {
        const target = pickTarget();
        const others = pickWordDistractors(target, words, hard);
        return { target, options: shuffle([target, ...others]), picked: null };
    });
    const played = useRef(false);
    if (!played.current) { played.current = true; setTimeout(() => play(quiz.target.clip), 50); }
    const next = () => {
        const target = pickTarget();
        const others = pickWordDistractors(target, words, hard);
        setQuiz({ target, options: shuffle([target, ...others]), picked: null });
        play(target.clip);
    };
    const [round, setRound] = useState(0);
    const goNext = () => {
        if (!onDone) { next(); return; }
        // A card is still due: the round keeps going until every card came back right.
        if (round + 1 >= rounds && !deckDue()) { onDone(); return; }
        setRound(round + 1); next();
    };
    return <>
        <Paragraph><b>{speakRequired?'1. Was hörst du?':'Was hörst du?'}</b> Tippe das Bild an.</Paragraph>
        <div className="hlg-center">
            <FileButton variant="secondary" compact onClick={() => play(quiz.target.clip)}>Nochmal hören</FileButton>
        </div>
        <div className="hlg-grid">
            {quiz.options.map(o => <PicTile key={o.he} emoji={o.emoji} label={o.gloss} clip={o.clip}
                state={quiz.picked === o.he ? (o.he === quiz.target.he ? 'right' : 'wrong') : 'idle'}
                onPress={() => {
                    if (quiz.picked) return;
                    const ok = o.he === quiz.target.he;
                    if(!speakRequired||!ok)mark('P:' + quiz.target.he, ok);
                    if (!ok) deckEnq('P:' + quiz.target.he);
                    setQuiz({ ...quiz, picked: o.he });
                }} />)}
        </div>
        {quiz.picked && <CorrectionPanel
            picked={quiz.picked === quiz.target.he ? undefined : <Pictogram value={quiz.target.emoji}/>}
            correct={<>Richtig! <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> heißt {quiz.target.gloss}.</>}
            onHear={() => play(quiz.target.clip)}
            onRetry={speakRequired ? undefined : () => setQuiz({ ...quiz, picked: null })}
            onNext={speakRequired ? undefined : goNext} />}
        {speakRequired&&quiz.picked===quiz.target.he&&<SpeakGate key={round+':'+quiz.target.he} he={quiz.target.he} listen={()=>play(quiz.target.clip)} locked={false} beforeRecord={quietBeforeMic} others={WORD_LIST.map(w=>w.he)} onSkip={onSpeechSkip?()=>{onSpeechSkip();goNext();}:undefined} onPass={()=>{mark('P:'+quiz.target.he,true);goNext();}}/>}
    </>;
}

// See a pointed word, decode it, pick its meaning - the print -> sound -> meaning direction.
// Words are filtered by the caller to only letters she has already met; the recording stays one tap away as scaffold.
function ReadQuiz({ words, mark, onDone, fixedTarget, rounds = 1, hard = false, progress }: { words: Word[]; mark: Mark; onDone?: () => void; fixedTarget?: Word; rounds?: number; hard?: boolean; progress?: Progress }) {
    // Distractors come only from the same covered pool as the target; fewer covered words means fewer options, never untaught filler.
    const pool = words;
    const lastRef = useRef<string | null>(null);
    const pickTarget = (): Word => {
        const t = fixedTarget ?? pickAdaptive(pool, w => 'R:' + w.he, progress, lastRef.current);
        lastRef.current = t.he;
        return t;
    };
    const [quiz, setQuiz] = useState<{ target: Word; options: Word[]; picked: string | null; heard: boolean }>(() => {
        const target = pickTarget();
        const others = pickWordDistractors(target, pool, hard);
        return { target, options: shuffle([target, ...others]), picked: null, heard: false };
    });
    const next = () => {
        const target = pickTarget();
        const others = pickWordDistractors(target, pool, hard);
        setQuiz({ target, options: shuffle([target, ...others]), picked: null, heard: false });
    };
    const [round, setRound] = useState(0);
    const goNext = () => {
        if (!onDone) { next(); return; }
        // A card is still due: the round keeps going until every card came back right.
        if (round + 1 >= rounds && !deckDue()) { onDone(); return; }
        setRound(round + 1); next();
    };
    return <>
        <Paragraph><b>Lies das Wort</b> in Ruhe. Was bedeutet es?</Paragraph>
        <div className="hlg-center"><button className="hlg-tile hlg-tile-big" dir="rtl" lang="he" onClick={() => { play(quiz.target.clip); setQuiz({ ...quiz, heard: true }); }}>{quiz.target.he}</button></div>
        <Caption>Erst selbst lesen. Dann kannst du es anhören.</Caption>
        <div className="hlg-grid">
            {quiz.options.map(o => <PicTile key={o.he} emoji={o.emoji} label={o.gloss} clip={o.clip}
                state={quiz.picked === o.he ? (o.he === quiz.target.he ? 'right' : 'wrong') : 'idle'}
                onPress={() => {
                    if (quiz.picked) return;
                    const ok = o.he === quiz.target.he;
                    // R: = read without hearing the answer first; RA: = read with audio help.
                    // Both count as practice exposure; only unassisted reads may ever count as decoding.
                    mark(quiz.heard ? 'RA:' + quiz.target.he : 'R:' + quiz.target.he, ok);
                    if (!ok) deckEnq('R:' + quiz.target.he);
                    setQuiz({ ...quiz, picked: o.he });
                    if (ok) play(quiz.target.clip);
                }} />)}
        </div>
        {quiz.picked && <div className="hlg-center">
            <Paragraph>{quiz.picked === quiz.target.he
                ? <>Richtig gelesen! <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> heißt {quiz.target.gloss}.</>
                : <>Gesucht war <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> ({quiz.target.gloss}).</>}</Paragraph>
            <FileButton variant="primary" onClick={goNext}>Weiter</FileButton>
        </div>}
    </>;
}

// Hear a WORD, pick its written form.
function WordQuiz({ words, mark, onDone, fixedTarget, rounds = 1, hard = false, progress }: { words: Word[]; mark: Mark; onDone?: () => void; fixedTarget?: Word; rounds?: number; hard?: boolean; progress?: Progress }) {
    const lastRef = useRef<string | null>(null);
    const pickTarget = (): Word => {
        const t = fixedTarget ?? pickAdaptive(words, w => 'W:' + w.he, progress, lastRef.current);
        lastRef.current = t.he;
        return t;
    };
    const [quiz, setQuiz] = useState<{ target: Word; options: Word[]; picked: string | null }>(() => {
        const target = pickTarget();
        const others = pickWordDistractors(target, words, hard);
        return { target, options: shuffle([target, ...others]), picked: null };
    });
    const played = useRef(false);
    if (!played.current) { played.current = true; setTimeout(() => play(quiz.target.clip), 50); }
    const next = () => {
        const target = pickTarget();
        const others = pickWordDistractors(target, words, hard);
        setQuiz({ target, options: shuffle([target, ...others]), picked: null });
        play(target.clip);
    };
    const [round, setRound] = useState(0);
    const goNext = () => {
        if (!onDone) { next(); return; }
        // A card is still due: the round keeps going until every card came back right.
        if (round + 1 >= rounds && !deckDue()) { onDone(); return; }
        setRound(round + 1); next();
    };
    return <>
        <Paragraph>Welches Wort hörst du?</Paragraph>
        <div className="hlg-center"><FileButton variant="secondary" compact onClick={() => play(quiz.target.clip)}>Nochmal hören</FileButton></div>
        <div className="hlg-grid">
            {quiz.options.map(o => <Tile key={o.he} text={o.he}
                state={quiz.picked === o.he ? (o.he === quiz.target.he ? 'right' : 'wrong') : 'idle'}
                onPress={() => {
                    if (quiz.picked) return;
                    const ok = o.he === quiz.target.he;
                    mark('W:' + quiz.target.he, ok);
                    if (!ok) deckEnq('W:' + quiz.target.he);
                    setQuiz({ ...quiz, picked: o.he });
                    if (ok) play(quiz.target.clip);
                }} />)}
        </div>
        {quiz.picked && <div className="hlg-center">
            <Paragraph>{quiz.picked === quiz.target.he ? <>Richtig! <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> heißt {quiz.target.gloss}.</> : <>Gesucht war <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> ({quiz.target.gloss}).</>}</Paragraph>
            <FileButton variant="primary" onClick={goNext}>Weiter</FileButton>
        </div>}
    </>;
}

// ---------- Garden: the growing collection of her words ----------

function Garden({ progress }: { progress: Progress }) {
    const planted = WORD_LIST.filter(w => wordTouched(progress, w));
    const [hopped, setHopped] = useState<string | null>(null);
    return <Group label="Mein Garten" heading>
        {planted.length === 0
            ? <Paragraph>Hier wächst bald dein Garten. Jedes Wort, das du übst, pflanzt sich ein. Spiele zuerst deine Lektion - der große Knopf auf der Startseite!</Paragraph>
            : <>
                <Paragraph>Tippe eine Pflanze an - du hörst dein Wort.</Paragraph>
                <div className="hlg-garden">
                    {planted.map(w => {
                        const n = rightOf(progress, 'W:' + w.he) + rightOf(progress, 'P:' + w.he) + rightOf(progress, 'R:' + w.he) + rightOf(progress, 'RA:' + w.he);
                        const bloom = wordBloomed(progress, w);
                        const stage = bloom ? 3 : n >= 3 ? 2 : 1;
                        return <button key={w.he} className={`hlg-plant hlg-stage${stage}${bloom ? ' hlg-bloom' : ''}${hopped === w.he ? ' hlg-hop' : ''}`}
                            onClick={() => { play(w.clip); setHopped(w.he); setTimeout(() => setHopped(null), 600); }} title={w.gloss}>
                            <span className="hlg-plant-emoji"><WordArt clip={w.clip} emoji={w.emoji}/></span>
                            {bloom && <span className="hlg-plant-he" dir="rtl" lang="he">{w.he}</span>}
                            {bloom && <span className="hlg-plant-star" aria-hidden="true">✨</span>}
                        </button>;
                    })}
                </div>
                <Caption>{planted.length} {planted.length === 1 ? 'Pflanze wächst' : 'Pflanzen wachsen'} hier. Wer oft übt, sieht das Wort auf Hebräisch aufblühen.</Caption>
            </>}
    </Group>;
}

// ---------- Zauberwiese: listening changes the world - understood words move in ----------

const MEADOW_KEYS = ['majim', 'ets', 'perach', 'parpar', 'tsipor', 'kelev', 'dag', 'kochav'];
const MEADOW_SLOTS: Record<string, { style: React.CSSProperties; fx: string }> = {
    kochav: { style: { top: '6%', left: '12%' }, fx: 'hlg-fx-twinkle' },
    majim: { style: { top: '10%', right: '14%' }, fx: 'hlg-fx-bob' },
    parpar: { style: { top: '34%', left: '26%' }, fx: 'hlg-fx-flutter' },
    tsipor: { style: { top: '26%', right: '34%' }, fx: 'hlg-fx-bob' },
    ets: { style: { bottom: '16%', right: '20%' }, fx: 'hlg-fx-sway' },
    perach: { style: { bottom: '8%', left: '16%' }, fx: 'hlg-fx-sway' },
    kelev: { style: { bottom: '6%', left: '44%' }, fx: 'hlg-fx-bob' },
    dag: { style: { bottom: '5%', right: '6%' }, fx: 'hlg-fx-bob' },
};

function Meadow({ mark, coveredWords }: { mark: Mark; coveredWords: Word[] }) {
    const [mBoxRef, mw, mh] = useBox<HTMLDivElement>();
    const { meadow: placedAll, setMeadow: setPlaced, saved } = useSave();
    const [round, setRound] = useState<{ target: string; options: string[] } | null>(null);
    const [wrong, setWrong] = useState<string | null>(null);
    const [hard, setHard] = useState(false);
    const [justPlaced, setJustPlaced] = useState<string | null>(null);
    const [hopped, setHopped] = useState<string | null>(null);
    const [critter, setCritter] = useState<string | null>(null);
    // Free play stays inside discovered land: only words her lessons have reached live on the meadow.
    const poolKeys = MEADOW_KEYS.filter(k => coveredWords.some(w => w.he === WORDS[k].he));
    const placed = placedAll.filter(k => poolKeys.includes(k));
    const nOpts = hard && poolKeys.length >= 3 ? 3 : 2;
    const remaining = poolKeys.filter(k => !placed.includes(k));

    useEffect(() => {
        if (remaining.length === 0) { setRound(null); return; }
        const target = remaining[Math.floor(Math.random() * remaining.length)];
        const rest = poolKeys.filter(k => k !== target);
        setRound({ target, options: shuffle([target, ...shuffle(rest).slice(0, nOpts - 1)]) });
    }, [placedAll.join('|'), hard]);

    useEffect(() => {
        if (!round) return;
        // 900ms so the placement chime (~0.6s) fully ends before Hebrew playback starts - the word must never be masked.
        const t = setTimeout(() => play(WORDS[round.target].clip), 900);
        return () => clearTimeout(t);
    }, [round]);

    const pick = (key: string) => {
        if (!round) return;
        if (key === round.target) {
            mark('P:' + WORDS[key].he, true);
            setPlaced([...placed, key]);
            setJustPlaced(key);
            playChime();
            setTimeout(() => setJustPlaced(null), 1600);
        } else {
            setWrong(key);
            play(WORDS[round.target].clip);
            setTimeout(() => setWrong(null), 650);
        }
    };

    if (poolKeys.length < 2) return <Group label="Zauberwiese" heading>
        <Paragraph>Hier zieht bald Leben ein! Spiele zuerst deine Lektion - dann warten die ersten Wiesen-Bewohner auf dich. 🌱</Paragraph>
    </Group>;
    return <Group label="Zauberwiese" heading>
        <div className="hlg-step">
        <Paragraph>Hör gut zu! Jedes Wort, das du verstehst, zieht auf die Wiese ein. Tippe die Wolke an, die zu dem Wort passt.</Paragraph>
        {poolKeys.length >= 3 && <div className="hlg-center">
            <FileButton variant={hard ? 'secondary' : 'primary'} compact onClick={() => setHard(false)}>leicht: 2 Wolken</FileButton>
            <FileButton variant={hard ? 'primary' : 'secondary'} compact onClick={() => setHard(true)}>schwer: 3 Wolken</FileButton>
        </div>}
        <div className="hlg-meadow" ref={mBoxRef}>
            {mw > 0 && mh > 0 && <SceneArt w={mw} h={mh} className="hlg-meadow-bg" />}
            {placed.includes('dag') && <div className="hlg-pond" />}
            <span className="hlg-wander" aria-hidden="true">🐝</span>
            <button className="hlg-critter" style={{ bottom: '2%', left: '6%' }} title="?" onClick={() => { setCritter('Pssst! 🐞 Ein Käfer. Der kann noch kein Hebräisch.'); setTimeout(() => setCritter(null), 2600); }}>🐞</button>
            <button className="hlg-critter" style={{ bottom: '1%', right: '32%' }} title="?" onClick={() => { setCritter('🍄 Ein Pilz! Ganz still wohnt er hier.'); setTimeout(() => setCritter(null), 2600); }}>🍄</button>
            {placed.map(k => {
                const w = WORDS[k]; const s = MEADOW_SLOTS[k];
                return <button key={k} className={`hlg-mobj ${s.fx}${justPlaced === k ? ' hlg-arrive' : ''}${hopped === k ? ' hlg-hop' : ''}`} style={s.style} title={`${w.translit} = ${w.gloss}`}
                    onClick={() => { play(w.clip); setHopped(k); setTimeout(() => setHopped(null), 600); }}><WordArt clip={w.clip} emoji={w.emoji}/></button>;
            })}
            {justPlaced && MEADOW_SLOTS[justPlaced] && [[-16, -30], [18, -22], [-24, 2], [22, 10], [0, -38]].map(([dx, dy], i) =>
                <span key={i} className="hlg-spark" style={{ ...MEADOW_SLOTS[justPlaced].style, '--sx': `${dx}px`, '--sy': `${dy}px` } as React.CSSProperties}>✨</span>)}
        </div>
        {critter && <Caption>{critter}</Caption>}
        {remaining.length === 0 ? <>
            <Paragraph><b>Deine Wiese lebt!</b> Tippe ihre Bewohner an - sie sagen dir ihre hebräischen Namen.</Paragraph>
            <div className="hlg-center"><FileButton variant="secondary" compact onClick={() => setPlaced([])}>Neue Wiese</FileButton></div>
        </> : round && <>
            <div className="hlg-center hlg-bubbles">
                {round.options.map(k => <button key={k} className={`hlg-bubble${wrong === k ? ' hlg-bubble-wrong' : ''}`} onClick={() => pick(k)}><WordArt clip={WORDS[k].clip} emoji={WORDS[k].emoji}/></button>)}
                <FileButton variant="ghost" compact onClick={() => play(WORDS[round.target].clip)}>🔊 nochmal hören</FileButton>
            </div>
        </>}
        {saved.message ? <Caption>{saved.message}</Caption> : null}
        </div>
    </Group>;
}

// Each pair has two different clues, and each card has one clue.
type MemoKind = 'he' | 'pic' | 'audio';
type MemoCard = { id: number; word: Word; kind: MemoKind; open: boolean; matched: boolean };
const MEMO_KINDS: [MemoKind, MemoKind][] = [['he','pic'], ['pic','audio'], ['audio','he']];

function Memory({mark, coveredWords}: {mark: Mark; coveredWords: Word[]}) {
    const [hard, setHard] = useState(false);
    const [round, setRound] = useState(0);
    if (coveredWords.length < 3) return <Group label="Memo" heading>
        <Paragraph>Hier spielst du bald Memo mit deinen hebräischen Wörtern! Spiele zuerst deine Lektion. 🎴</Paragraph>
    </Group>;
    const large = hard && coveredWords.length >= 6;
    return <Group label="Memo" heading>
        {coveredWords.length >= 6 && <div className="hlg-center">
            <FileButton variant={large ? 'secondary' : 'primary'} selected={!large} compact onClick={() => setHard(false)}>leicht: 3 Paare</FileButton>
            <FileButton variant={large ? 'primary' : 'secondary'} selected={large} compact onClick={() => setHard(true)}>schwer: 6 Paare</FileButton>
        </div>}
        <MemoryBoard key={`${large}-${round}-${coveredWords.length}`} mark={mark} coveredWords={coveredWords} nPairs={large ? 6 : 3} again={() => setRound(r => r + 1)} />
    </Group>;
}

function MemoryBoard({mark, coveredWords, nPairs, again}: {mark: Mark; coveredWords: Word[]; nPairs: number; again: () => void}) {
    const [cards, setCards] = useState<MemoCard[]>(() => shuffle(shuffle(coveredWords).slice(0, nPairs).flatMap((word, i) =>
        MEMO_KINDS[i % MEMO_KINDS.length].map((kind, j) => ({id: i * 2 + j, word, kind, open:false, matched:false})))));
    const [first, setFirst] = useState<number | null>(null);
    const [lock, setLock] = useState(false);
    const [moves, setMoves] = useState(0);
    const [balloons, setBalloons] = useState(2);
    const [hinted, setHinted] = useState<number[]>([]);
    const timer = useRef<number | undefined>(undefined);
    const audioRequest = useRef(0);
    useEffect(() => () => {
        window.clearTimeout(timer.current);
        audioRequest.current++;
        quietBeforeMic();
    }, []);

    const foundPairs = cards.filter(c => c.matched).length / 2;
    const done = foundPairs === nPairs;
    const selected = first === null ? null : cards[first];
    const canHint = !lock && !!selected && selected.kind !== 'audio' && balloons > 0 && !hinted.includes(selected.id);
    const hear = (clip: string) => {
        const current = ++audioRequest.current;
        quietBeforeMic();
        void play(clip, () => current === audioRequest.current);
    };
    const tap = (i: number) => {
        const c = cards[i];
        if (lock || !c || c.matched) return;
        if (c.open) { if (c.kind === 'audio') hear(c.word.clip); return; }
        if (c.kind === 'audio') hear(c.word.clip);
        const next = cards.map((x, xi) => xi === i ? { ...x, open: true } : x);
        if (first === null) { setCards(next); setFirst(i); return; }
        setMoves(m => m + 1);
        if (cards[first].word.he === c.word.he) {
            mark('M:' + c.word.he, true);
            setCards(next.map((x, xi) => (xi === i || xi === first) ? { ...x, matched: true } : x));
            setFirst(null);
        } else {
            setCards(next);
            setLock(true);
            timer.current = window.setTimeout(() => {
                setCards(cur => cur.map((x, xi) => (xi === i || xi === first) ? { ...x, open: false } : x));
                setFirst(null); setLock(false);
            }, 1250);
        }
    };

    return <div className="hlg-step adv-memo">
        <Paragraph><b>Finde die Paare!</b> Jede Karte zeigt ein Bild, zeigt ein hebräisches Wort oder spielt einen Ton. Welche zwei meinen dasselbe?</Paragraph>
        <div className={nPairs === 6 ? 'hlg-memo-grid hlg-memo-grid-hard' : 'hlg-memo-grid'}>
            {cards.map((c, i) => <button key={c.id} type="button"
                className={`hlg-memo-card${c.open || c.matched ? ' hlg-memo-open' : ''}${c.matched ? ' hlg-memo-matched' : ''}`}
                aria-label={c.open || c.matched ? c.kind === 'audio' ? 'Tonkarte' : c.kind === 'pic' ? `Bild: ${c.word.gloss}` : undefined : `Karte ${i + 1} aufdecken`}
                disabled={lock || c.matched || (c.open && c.kind !== 'audio')}
                onClick={() => tap(i)}>
                {c.open || c.matched
                    ? c.kind === 'he'
                        ? <span className="hlg-memo-he" dir="rtl" lang="he">{c.word.he}</span>
                        : c.kind === 'pic'
                            ? <span className="hlg-memo-pic"><WordArt clip={c.word.clip} emoji={c.word.emoji}/></span>
                            : <span className="hlg-memo-pic" aria-hidden="true"><AdventureIcon name="sound"/></span>
                    : <span className="hlg-memo-back" aria-hidden="true"><AdventureIcon name="gem"/></span>}
            </button>)}
        </div>
        {done ? <>
            <div className="hlg-confetti" aria-hidden="true"><AdventureIcon name="done"/></div>
            <Paragraph><b>Alle {nPairs} Paare gefunden!</b> Du hast {moves} Runden gebraucht.</Paragraph>
            <div className="hlg-center"><FileButton variant="primary" onClick={again}>Nochmal spielen</FileButton></div>
        </> : <>
            <div className="hlg-center hlg-memo-help">
                <FileButton compact aria-label="Ton-Tipp (1 Ballon)" disabled={!canHint} onClick={() => {
                    if (!canHint || !selected) return;
                    setBalloons(n => n - 1);
                    setHinted(ids => [...ids, selected.id]);
                    hear(selected.word.clip);
                }}>Ton-Tipp (1 Ballon)</FileButton>
                <span role="status">{balloons} {balloons === 1 ? 'Ballon' : 'Ballons'} übrig</span>
            </div>
            <Caption>Der Ton-Tipp ist für die erste aufgedeckte Bild- oder Wortkarte. {foundPairs} von {nPairs} Paaren gefunden.</Caption>
        </>}
    </div>;
}

// ---------- Lesson test: 3 questions gate the next stop; >=2 right passes. Practice, not mastery proof ----------

function TestGame({ level, progress, mark, onDone, taughtLetters, taughtWords }: { level: number; progress: Progress; mark: Mark; onDone: (passed: boolean, score: number, total: number) => void; taughtLetters?: Letter[]; taughtWords?: Word[] }) {
    const lv = LEVELS[level];
    // The test may only draw on what THIS lesson actually introduced (caller's taught pools),
    // Content-aligned check: the test draws from THIS stop's own words/letters (distractors may range wider),
    // not a mixed grab-bag, so its honest claim is only about the stop just practiced.
    const tLetters = taughtLetters ?? lv.letters;
    const baseWords = taughtWords ?? lv.words;
    const words = baseWords.length >= 3 ? baseWords : LEVELS.slice(0, level + 1).flatMap(l => l.words);
    const readable = words.filter(w => coveredByTaughtLetters(w, taughtUpTo(level)));
    const kinds: string[] = ['picture', 'word'];
    if (lv.letters.length > 0 && !lv.finals) kinds.push('letter');
    else if (readable.length >= 3) kinds.push('read');
    // Distinct targets across the word-based questions: the same word twice would test less and look broken.
    const [qTargets] = useState(() => shuffle(words));
    const [qi, setQi] = useState(0);
    const resultsRef = useRef<boolean[]>([]);
    const testMark: Mark = (key, ok) => { mark(key, ok); resultsRef.current[qi] = ok; };
    const nextQ = () => {
        if (qi + 1 >= kinds.length) { const score = resultsRef.current.filter(Boolean).length; onDone(score >= 2, score, kinds.length); }
        else setQi(qi + 1);
    };
    const kind = kinds[qi];
    return <>
        <Paragraph><b>Kleiner Test:</b> Aufgabe {qi + 1} von {kinds.length} - alles aus dieser Lektion. Zeig, was du dir gemerkt hast - Fehler sind erlaubt!</Paragraph>
        <div className="hlg-progress">{kinds.map((_, i) => <span key={i} className={`hlg-dot${i < qi ? ' hlg-dot-done' : i === qi ? ' hlg-dot-now' : ''}`} />)}</div>
        {kind === 'picture' && <PictureQuiz key={qi} words={words} mark={testMark} onDone={nextQ} fixedTarget={qTargets[0]} hard />}
        {kind === 'word' && <WordQuiz key={qi} words={words} mark={testMark} onDone={nextQ} fixedTarget={qTargets[1] ?? qTargets[0]} hard />}
        {kind === 'letter' && <LetterQuiz key={qi} letters={tLetters.length >= 4 ? tLetters : LEVELS.slice(0, level + 1).flatMap(l => l.letters)} mark={testMark} onDone={nextQ} excludeClips={qTargets.slice(0, 2).map(w => w.clip)} hard />}
        {kind === 'read' && <ReadQuiz key={qi} words={readable} mark={testMark} onDone={nextQ} fixedTarget={qTargets.find(w => readable.some(r => r.he === w.he) && w.he !== qTargets[0]?.he && w.he !== qTargets[1]?.he)} />}
    </>;
}

// ---------- Guided session: one mixed round on the current journey stop ----------

type Step =
    | { kind: 'warmup'; words: Word[] }
    | { kind: 'letterrounds' }
    | { kind: 'trace'; letters: Letter[] }
    | { kind: 'wordrounds' }
    | { kind: 'letterquiz' }
    | { kind: 'picturequiz' }
    | { kind: 'wordquiz' }
    | { kind: 'readquiz' }
    | { kind: 'test' }
    | { kind: 'close' };

// Lesson meadow: a small world that fills up only through things SHE does in the lesson.
// (Trial 2026-11-02: the old opener's only action was replaying audio, so she just replayed it.
// Now every step does something with a visible effect; the filled meadow is the lesson's celebration.)
type MeadowItem = { emoji: string; clip: string };

function LessonMeadow({ items, big, onTap }: { items: MeadowItem[]; big?: boolean; onTap?: (clip: string) => void }) {
    const [boxRef, bw, bh] = useBox<HTMLDivElement>();
    return <div className={`hlg-lmeadow${big ? ' hlg-lmeadow-big' : ''}`} ref={boxRef} aria-label="Deine Wiese">
        {bw > 0 && bh > 0 && <SceneArt w={bw} h={bh} className="hlg-meadow-bg" />}
        {items.length === 0 && !big && <span className="hlg-lmeadow-hint">Was du entdeckst, zieht hier ein</span>}
        {items.map((it, i) => big
            ? <button key={i} className="hlg-lmeadow-item" style={{ left: `${7 + (i % 6) * 14}%`, bottom: `${10 + Math.floor(i / 6) * 34 + (i % 2) * 10}%` }}
                onClick={() => onTap?.(it.clip)}><WordArt clip={it.clip} emoji={it.emoji}/></button>
            : <span key={i} className="hlg-lmeadow-item hlg-arrive" style={{ left: `${7 + (i % 6) * 14}%`, bottom: `${10 + Math.floor(i / 6) * 34 + (i % 2) * 10}%` }}><WordArt clip={it.clip} emoji={it.emoji}/></span>)}
    </div>;
}

// Warm-up: hear a familiar word, tap its picture - active recall with a visible effect, not a passive card.
// Review session (all six stops passed): mixed recall across the whole journey - no teaching
// cards, no show phase, targets and distractors drawn from every covered stop. Quota-free,
// because App only routes here when every stop is already passed (finishTest skips day.lessons).
function ReviewSession({ mark, progress, onTest, onHome }: { mark: Mark; progress: Progress; onTest: (passed: boolean) => void; onHome: () => void }) {
    const allLetters = LEVELS.flatMap(l => l.letters);
    const allWords = LEVELS.flatMap(l => l.words);
    const readable = allWords.filter(w => coveredByTaughtLetters(w, taughtUpTo(LEVELS.length - 1)));
    const resultsRef = useRef<boolean[]>([]);
    const reviewMark: Mark = (key, ok) => { mark(key, ok); resultsRef.current.push(ok); };
    const steps: string[] = ['letterquiz', 'picturequiz', 'wordquiz', 'readquiz', 'close']
        .filter(k => k !== 'readquiz' || readable.length >= 3);
    const [pos, setPos] = useState(0);
    const step = steps[pos];
    const advance = () => {
        if (steps[pos + 1] === 'close') {
            const r = resultsRef.current;
            const score = r.filter(Boolean).length;
            onTest(score * 3 >= r.length * 2);
        }
        setPos(p => Math.min(p + 1, steps.length - 1));
    };
    const label: Record<string, string> = { letterquiz: 'Buchstaben-Quiz', picturequiz: 'Was hörst du?', wordquiz: 'Wort-Rätsel', readquiz: 'Lese-Quiz', close: 'Geschafft!' };
    const right = resultsRef.current.filter(Boolean).length;
    const total = resultsRef.current.length;
    return <div className="hlg-step">
        <div className="hlg-stephead">
            <div className="hlg-stepdots">{steps.map((k, i) => <span key={k} className={`hlg-stepdot ${i < pos ? 'done' : i === pos ? 'active' : ''}`} />)}</div>
            <span className="hlg-steplabel">{label[step]}</span>
        </div>
        {step === 'letterquiz' && <LetterQuiz letters={allLetters} mark={reviewMark} onDone={advance} rounds={3} hard progress={progress} />}
        {step === 'picturequiz' && <PictureQuiz words={allWords} mark={reviewMark} onDone={advance} rounds={3} hard progress={progress} speakRequired onSpeechSkip={()=>{}} />}
        {step === 'wordquiz' && <WordQuiz words={allWords} mark={reviewMark} onDone={advance} rounds={3} hard progress={progress} />}
        {step === 'readquiz' && <ReadQuiz words={readable} mark={reviewMark} onDone={advance} rounds={3} hard progress={progress} />}
        {step === 'close' && <>
            <Paragraph><b>Wiederholung geschafft! 🌟</b> {right} von {total} richtig. {total > 0 && right * 3 >= total * 2 ? 'Du kannst dich an fast alles erinnern!' : 'Gut geübt - beim nächsten Mal klappt noch mehr!'}</Paragraph>
            <FileButton variant="primary" onClick={onHome}>Zu meiner Welt</FileButton>
        </>}
    </div>;
}

// ---------- Sentence stop components ("Erste Sätze") ----------

// Phrase warm-up: every card is demonstrated once (free replay), then she answers one recall
// question per card. Wrong picks only replay the phrase - no gate, no penalty.
function PhraseWarm({ targets, mark, onSolved }: { targets: Phrase[]; mark: Mark; onSolved: () => void }) {
    const [phase, setPhase] = useState<'show' | 'pick'>('show');
    const [cards] = useState(() => shuffle(targets));
    const [order] = useState(() => shuffle(targets));
    const [qi, setQi] = useState(0);
    const [lit, setLit] = useState(-1);
    const [picked, setPicked] = useState<string | null>(null);
    const phrase = order[qi];
    useEffect(() => {
        if (phase !== 'show') return;
        let i = -1; let tm: ReturnType<typeof setTimeout>;
        const tick = () => { i++; if (i >= cards.length) { setLit(-1); return; } setLit(i); playPhrase(cards[i]); tm = setTimeout(tick, 2800); };
        tm = setTimeout(tick, 500);
        return () => clearTimeout(tm);
    }, [phase]);
    useEffect(() => {
        if (phase !== 'pick') return;
        const tm = setTimeout(() => playPhrase(phrase), 450);
        return () => clearTimeout(tm);
    }, [phase, qi]);
    if (phase === 'show') return <>
        <Paragraph><b>Schau und hör:</b> zwei Wörter, die du schon kannst, werden jetzt ein Satz! Tippe die Karten ruhig alle an.</Paragraph>
        <div className="hlg-grid">
            {cards.map((p, i) => <button key={p.id} className={`hlg-tile hlg-tile-big${lit === i ? ' hlg-lit' : ''}`} onClick={() => playPhrase(p)}>
                <span><Pictogram value={p.emoji}/></span>
                <span dir="rtl" lang="he"><b>{p.he}</b></span>
                <span className="hlg-pick-sub">{p.gloss}</span>
            </button>)}
        </div>
        <div className="hlg-center"><FileButton variant="primary" onClick={() => setPhase('pick')}>Jetzt raten ▶</FileButton></div>
    </>;
    return <>
        <Paragraph><b>Welcher Satz war das?</b> Tippe das Bild dazu. (Frage {qi + 1} von {order.length})</Paragraph>
        <div className="hlg-center"><FileButton variant="secondary" compact onClick={() => playPhrase(phrase)}>🔊 Nochmal hören</FileButton></div>
        <div className="hlg-grid">
            {cards.map(p => <PicTile key={p.id} emoji={p.emoji} label={p.gloss}
                state={picked === p.id ? (p.id === phrase.id ? 'right' : 'wrong') : 'idle'}
                onPress={() => {
                    if (picked === phrase.id) return;
                    const ok = p.id === phrase.id;
                    mark('S:' + phrase.id, ok);
                    setPicked(p.id);
                    if (ok) {
                        if (qi + 1 >= order.length) setTimeout(onSolved, 900);
                        else setTimeout(() => { setPicked(null); setQi(qi + 1); }, 900);
                    } else {
                        playPhrase(phrase);
                        setTimeout(() => setPicked(null), 900);
                    }
                }} />)}
        </div>
    </>;
}

// Phrase distractors prefer phrases that share a word with the target - the choice stays a
// real listening decision - then fill with any other phrases.
function pickPhraseDistractors(target: Phrase, phrases: Phrase[], n = 3): Phrase[] {
    const rest = phrases.filter(p => p.id !== target.id);
    const shares = (p: Phrase) => p.words.some(w => target.words.some(t => t.he === w.he));
    return [...shuffle(rest.filter(shares)), ...shuffle(rest.filter(p => !shares(p)))].slice(0, n);
}

// Hear a PHRASE, pick its picture - the same receptive task as PictureQuiz, one level up.
function PhraseListenQuiz({ phrases, mark, onDone, fixedTarget, rounds = 1, progress, speakRequired = false, onSpeechSkip }: { phrases: Phrase[]; mark: Mark; onDone?: () => void; fixedTarget?: Phrase; rounds?: number; progress?: Progress; speakRequired?: boolean; onSpeechSkip?:()=>void }) {
    const lastRef = useRef<string | null>(null);
    const pickTarget = (): Phrase => {
        const t = fixedTarget ?? pickAdaptive(phrases, p => 'S:' + p.id, progress, lastRef.current);
        lastRef.current = t.id;
        return t;
    };
    const [quiz, setQuiz] = useState<{ target: Phrase; options: Phrase[]; picked: string | null }>(() => {
        const target = pickTarget();
        return { target, options: shuffle([target, ...pickPhraseDistractors(target, phrases)]), picked: null };
    });
    const played = useRef(false);
    if (!played.current) { played.current = true; setTimeout(() => playPhrase(quiz.target), 50); }
    const next = () => {
        const target = pickTarget();
        setQuiz({ target, options: shuffle([target, ...pickPhraseDistractors(target, phrases)]), picked: null });
        playPhrase(target);
    };
    const [round, setRound] = useState(0);
    const speakWord=quiz.target.words.find(canCheckWord) ?? quiz.target.words[0];
    const goNext = () => {
        if (!onDone) { next(); return; }
        // A card is still due: the round keeps going until every card came back right.
        if (round + 1 >= rounds && !deckDue()) { onDone(); return; }
        setRound(round + 1); next();
    };
    return <>
        <Paragraph><b>Was hörst du?</b> Tippe das Bild dazu. Jetzt sind es zwei Wörter!</Paragraph>
        <div className="hlg-center"><FileButton variant="secondary" compact onClick={() => playPhrase(quiz.target)}>Nochmal hören</FileButton></div>
        <div className="hlg-grid">
            {quiz.options.map(p => <PicTile key={p.id} emoji={p.emoji} label={p.gloss}
                state={quiz.picked === p.id ? (p.id === quiz.target.id ? 'right' : 'wrong') : 'idle'}
                onPress={() => {
                    if (quiz.picked) return;
                    const ok = p.id === quiz.target.id;
                    if(!speakRequired||!ok)mark('S:' + quiz.target.id, ok);
                    setQuiz({ ...quiz, picked: p.id });
                    if (ok&&!speakRequired) playPhrase(quiz.target);
                }} />)}
        </div>
        {quiz.picked && <div className="hlg-center">
            <Paragraph>{quiz.picked === quiz.target.id
                ? <>Richtig! <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> heißt {quiz.target.gloss}.</>
                : <>Das war <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> ({quiz.target.gloss}) <Pictogram value={quiz.target.emoji}/>.</>}</Paragraph>
            {!speakRequired?<FileButton variant="primary" onClick={goNext}>Weiter</FileButton>:quiz.picked!==quiz.target.id?<FileButton onClick={()=>setQuiz({...quiz,picked:null})}>Noch einmal wählen</FileButton>:null}
        </div>}
        {speakRequired&&quiz.picked===quiz.target.id&&<SpeakGate key={round+':'+quiz.target.id} he={speakWord.he} listen={()=>play(speakWord.clip)} locked={false} beforeRecord={quietBeforeMic} others={WORD_LIST.map(w=>w.he)} onSkip={onSpeechSkip?()=>{onSpeechSkip();goNext();}:undefined} onPass={()=>{mark('S:'+quiz.target.id,true);goNext();}}/>}
    </>;
}

// See a pointed phrase, decode it word by word, pick its meaning - reading two words as one unit.
// The recording stays one tap away as scaffold; only unassisted reads count as decoding.
function PhraseReadQuiz({ phrases, mark, onDone, fixedTarget, rounds = 1, progress }: { phrases: Phrase[]; mark: Mark; onDone?: () => void; fixedTarget?: Phrase; rounds?: number; progress?: Progress }) {
    const lastRef = useRef<string | null>(null);
    const pickTarget = (): Phrase => {
        const t = fixedTarget ?? pickAdaptive(phrases, p => 'SR:' + p.id, progress, lastRef.current);
        lastRef.current = t.id;
        return t;
    };
    const [quiz, setQuiz] = useState<{ target: Phrase; options: Phrase[]; picked: string | null; heard: boolean }>(() => {
        const target = pickTarget();
        return { target, options: shuffle([target, ...pickPhraseDistractors(target, phrases)]), picked: null, heard: false };
    });
    const next = () => {
        const target = pickTarget();
        setQuiz({ target, options: shuffle([target, ...pickPhraseDistractors(target, phrases)]), picked: null, heard: false });
    };
    const [round, setRound] = useState(0);
    const goNext = () => {
        if (!onDone) { next(); return; }
        // A card is still due: the round keeps going until every card came back right.
        if (round + 1 >= rounds && !deckDue()) { onDone(); return; }
        setRound(round + 1); next();
    };
    return <>
        <Paragraph><b>Lies den Satz</b> in Ruhe. Was bedeutet er?</Paragraph>
        <div className="hlg-center"><button className="hlg-tile hlg-tile-big" dir="rtl" lang="he" onClick={() => { playPhrase(quiz.target); setQuiz({ ...quiz, heard: true }); }}>{quiz.target.he}</button></div>
        <Caption>Erst selbst lesen. Dann kannst du ihn anhören.</Caption>
        <div className="hlg-grid">
            {quiz.options.map(p => <PicTile key={p.id} emoji={p.emoji} label={p.gloss}
                state={quiz.picked === p.id ? (p.id === quiz.target.id ? 'right' : 'wrong') : 'idle'}
                onPress={() => {
                    if (quiz.picked) return;
                    const ok = p.id === quiz.target.id;
                    mark(quiz.heard ? 'SA:' + quiz.target.id : 'SR:' + quiz.target.id, ok);
                    setQuiz({ ...quiz, picked: p.id });
                    if (ok) playPhrase(quiz.target);
                }} />)}
        </div>
        {quiz.picked && <div className="hlg-center">
            <Paragraph>{quiz.picked === quiz.target.id
                ? <>Richtig gelesen! <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> heißt {quiz.target.gloss}.</>
                : <>Gesucht war <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> ({quiz.target.gloss}) <Pictogram value={quiz.target.emoji}/>.</>}</Paragraph>
            <FileButton variant="primary" onClick={goNext}>Weiter</FileButton>
        </div>}
    </>;
}

// Hear a PHRASE, build it: tap the written words in reading order - right to left.
// A wrong tap shows the answer without penalty; the round still counts for practice.
function PhraseBuildQuiz({ phrases, words, mark, onDone, fixedTarget, rounds = 1, progress }: { phrases: Phrase[]; words: Word[]; mark: Mark; onDone?: () => void; fixedTarget?: Phrase; rounds?: number; progress?: Progress }) {
    const lastRef = useRef<string | null>(null);
    const pickTarget = (): Phrase => {
        const t = fixedTarget ?? pickAdaptive(phrases, p => 'SB:' + p.id, progress, lastRef.current);
        lastRef.current = t.id;
        return t;
    };
    const makeOptions = (target: Phrase): Word[] => {
        const fillers = shuffle(words.filter(w => !target.words.some(t => t.he === w.he))).slice(0, 2);
        return shuffle([...target.words, ...fillers]);
    };
    const [quiz, setQuiz] = useState<{ target: Phrase; options: Word[]; picked: string[]; done: boolean; ok: boolean; wrong: string | null }>(() => {
        const target = pickTarget();
        return { target, options: makeOptions(target), picked: [], done: false, ok: false, wrong: null };
    });
    const played = useRef(false);
    if (!played.current) { played.current = true; setTimeout(() => playPhrase(quiz.target), 50); }
    const next = () => {
        const target = pickTarget();
        setQuiz({ target, options: makeOptions(target), picked: [], done: false, ok: false, wrong: null });
        playPhrase(target);
    };
    const [round, setRound] = useState(0);
    const goNext = () => {
        if (!onDone) { next(); return; }
        // A card is still due: the round keeps going until every card came back right.
        if (round + 1 >= rounds && !deckDue()) { onDone(); return; }
        setRound(round + 1); next();
    };
    const tap = (w: Word) => {
        if (quiz.done || quiz.picked.includes(w.he)) return;
        const expected = quiz.target.words[quiz.picked.length];
        if (w.he === expected.he) {
            const np = [...quiz.picked, w.he];
            if (np.length === quiz.target.words.length) {
                mark('SB:' + quiz.target.id, true);
                setQuiz({ ...quiz, picked: np, done: true, ok: true });
                playPhrase(quiz.target);
            } else setQuiz({ ...quiz, picked: np });
        } else {
            mark('SB:' + quiz.target.id, false);
            setQuiz({ ...quiz, done: true, ok: false, wrong: w.he });
        }
    };
    return <>
        <Paragraph><b>Bau den Satz!</b> Tippe die Wörter in der richtigen Reihenfolge an - von rechts nach links, so liest man Hebräisch.</Paragraph>
        <div className="hlg-center"><FileButton variant="secondary" compact onClick={() => playPhrase(quiz.target)}>Nochmal hören</FileButton></div>
        <div className="hlg-grid" dir="rtl">
            {quiz.options.map((w, i) => {
                const isTarget = quiz.target.words.some(t => t.he === w.he);
                const state: 'idle' | 'right' | 'wrong' = quiz.done
                    ? (isTarget ? 'right' : (quiz.wrong === w.he ? 'wrong' : 'idle'))
                    : (quiz.picked.includes(w.he) ? 'right' : 'idle');
                return <Tile key={i} text={w.he} state={state} onPress={() => tap(w)} />;
            })}
        </div>
        {quiz.picked.length > 0 && !quiz.done && <Caption>{quiz.picked.length} von {quiz.target.words.length} Wörtern - weiter so!</Caption>}
        {quiz.done && <div className="hlg-center">
            <Paragraph>{quiz.ok
                ? <>Richtig gebaut! <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> heißt {quiz.target.gloss}.</>
                : <>Gesucht war <span dir="rtl" lang="he"><b>{quiz.target.he}</b></span> ({quiz.target.gloss}). Beim nächsten Mal klappt die Reihenfolge!</>}</Paragraph>
            <FileButton variant="primary" onClick={goNext}>Weiter</FileButton>
        </div>}
    </>;
}

// Sentence test: one listen, one read, one build question - only phrases from this stop.
// Two of three right passes, exactly like the word-stop tests.
function SentenceTest({ phrases, words, progress, mark, onDone }: { phrases: Phrase[]; words: Word[]; progress: Progress; mark: Mark; onDone: (passed: boolean, score: number, total: number) => void }) {
    const kinds = ['listen', 'read', 'build'];
    const [qTargets] = useState(() => shuffle(phrases));
    const [qi, setQi] = useState(0);
    const resultsRef = useRef<boolean[]>([]);
    const testMark: Mark = (key, ok) => { mark(key, ok); resultsRef.current[qi] = ok; };
    const nextQ = () => {
        if (qi + 1 >= kinds.length) { const score = resultsRef.current.filter(Boolean).length; onDone(score >= 2, score, kinds.length); }
        else setQi(qi + 1);
    };
    const kind = kinds[qi];
    return <>
        <Paragraph><b>Kleiner Test:</b> Aufgabe {qi + 1} von {kinds.length} - alles aus dieser Lektion. Zeig, was du dir gemerkt hast - Fehler sind erlaubt!</Paragraph>
        <div className="hlg-progress">{kinds.map((_, i) => <span key={i} className={`hlg-dot${i < qi ? ' hlg-dot-done' : i === qi ? ' hlg-dot-now' : ''}`} />)}</div>
        {kind === 'listen' && <PhraseListenQuiz key={qi} phrases={phrases} mark={testMark} onDone={nextQ} fixedTarget={qTargets[0]} progress={progress} />}
        {kind === 'read' && <PhraseReadQuiz key={qi} phrases={phrases} mark={testMark} onDone={nextQ} fixedTarget={qTargets[1]} progress={progress} />}
        {kind === 'build' && <PhraseBuildQuiz key={qi} phrases={phrases} words={words} mark={testMark} onDone={nextQ} fixedTarget={qTargets[2]} progress={progress} />}
    </>;
}

// The sentence stop's guided lesson: phrase warm-up, listening, building, test, celebration.
function SentenceSession({ mark, progress, onTest, onHome }: { mark: Mark; progress: Progress; onTest: (passed: boolean) => void; onHome: () => void }) {
    const [speechSkipped,setSpeechSkipped]=useState(false);
    const [testResult, setTestResult] = useState<{ passed: boolean; score: number; total: number } | null>(null);
    const [pos, setPos] = useState(0);
    const [collected, setCollected] = useState<MeadowItem[]>([]);
    const collect = (emoji: string, clip: string) => { setCollected(c => c.some(x => x.clip === clip) ? c : [...c, { emoji, clip }]); playChime(); };
    const steps = ['warmup', 'listen', 'build', 'test', 'close'] as const;
    const step = steps[pos];
    const advance = () => setPos(p => Math.min(p + 1, steps.length - 1));
    const [warmTargets] = useState(() => shuffle(PHRASES).slice(0, 3));
    const showStrip = step === 'warmup' || step === 'listen' || step === 'build';
    return <div className="hlg-step">
        <div className="hlg-stephead">
            <div className="hlg-progress">{steps.map((_, i) => <span key={i} className={`hlg-dot${i < pos ? ' hlg-dot-done' : i === pos ? ' hlg-dot-now' : ''}`} />)}</div>
            <div className="hlg-stepcap">Schritt {pos + 1} von {steps.length}</div>
        </div>
        {showStrip && <LessonMeadow items={collected} />}
        {!showStrip && step !== 'close' && collected.length > 0 &&
            <div className="hlg-lmeadow-mini" aria-hidden>{collected.map((c, i) => <span key={i}><Pictogram value={c.emoji}/></span>)}</div>}
        {step === 'warmup' && <PhraseWarm targets={warmTargets} mark={mark}
            onSolved={() => { warmTargets.forEach(p => collect(p.emoji, p.words[0].clip)); advance(); }} />}
        {step === 'listen' && <PhraseListenQuiz phrases={PHRASES} mark={mark} onDone={advance} rounds={3} progress={progress} speakRequired onSpeechSkip={()=>setSpeechSkipped(true)} />}
        {step === 'build' && <PhraseBuildQuiz phrases={PHRASES} words={WORD_LIST} mark={mark} onDone={advance} rounds={2} progress={progress} />}
        {step === 'test' && <SentenceTest phrases={PHRASES} words={WORD_LIST} progress={progress} mark={mark}
            onDone={(passed, score, total) => { const credited=passed&&!speechSkipped;setTestResult({ passed:credited, score, total }); if(!speechSkipped)onTest(credited); advance(); }} />}
        {step === 'close' && <>
            <LessonMeadow items={collected} big onTap={(clip) => play(clip)} />
            <Paragraph><b>{speechSkipped ? 'Runde gespielt!' : testResult?.passed ? 'Lektion geschafft!' : 'Fast!'}</b> {speechSkipped ? 'Du kannst weiterspielen. Als geschafft zählt die Lektion, sobald du den Sprechteil gemacht hast.' : testResult
                ? testResult.passed
                    ? `Test bestanden - ${testResult.score} von ${testResult.total} richtig! Du kannst schon echte hebräische Sätze lesen und bauen! Tippe deine Wiesenfreunde an - sie sagen ihre Wörter.`
                    : `${testResult.score} von ${testResult.total} richtig - noch nicht ganz. Spiel erst in deiner Welt. Dann kannst du den Test heute nochmal machen. Du schaffst das!`
                : ''}</Paragraph>
            <div className="hlg-center">
                <FileButton variant="primary" onClick={onHome}>{testResult?.passed ? 'Zu meiner Welt' : 'In meiner Welt üben'}</FileButton>
            </div>
        </>}
    </div>;
}

function WarmPick({ targets, mark, onSolved }: { targets: Word[]; mark: Mark; onSolved: () => void }) {
    // Revision warm-up: every card is demonstrated once (free replay), then she answers one recall
    // question per card. Wrong picks only replay the word - no gate, no penalty.
    const [phase, setPhase] = useState<'show' | 'pick'>('show');
    const [cards] = useState(() => shuffle(targets));
    const [order] = useState(() => shuffle(targets));
    const [qi, setQi] = useState(0);
    const [lit, setLit] = useState(-1);
    const [picked, setPicked] = useState<string | null>(null);
    const word = order[qi];
    useEffect(() => {
        if (phase !== 'show') return;
        let i = -1; let tm: ReturnType<typeof setTimeout>;
        const tick = () => { i++; if (i >= cards.length) { setLit(-1); return; } setLit(i); play(cards[i].clip); tm = setTimeout(tick, 1700); };
        tm = setTimeout(tick, 500);
        return () => clearTimeout(tm);
    }, [phase]);
    useEffect(() => {
        if (phase !== 'pick') return;
        const tm = setTimeout(() => play(word.clip), 450);
        return () => clearTimeout(tm);
    }, [phase, qi]);
    if (phase === 'show') return <>
        <Paragraph><b>Schau und hör:</b> jedes Bild sagt sein Wort. Tippe sie ruhig alle an!</Paragraph>
        <div className="hlg-grid">
            {cards.map((o, i) => <button key={o.he} className={`hlg-tile hlg-tile-big${lit === i ? ' hlg-lit' : ''}`} onClick={() => play(o.clip)}>
                <span><WordArt clip={o.clip} emoji={o.emoji}/></span>
                <span className="hlg-pick-sub">{o.translit} = {o.gloss}</span>
            </button>)}
        </div>
        <div className="hlg-center"><FileButton variant="primary" onClick={() => setPhase('pick')}>Jetzt raten ▶</FileButton></div>
    </>;
    return <>
        <Paragraph><b>Welches war {word.translit}?</b> Tippe das Bild dazu. (Frage {qi + 1} von {order.length})</Paragraph>
        <div className="hlg-center"><FileButton variant="secondary" compact onClick={() => play(word.clip)}>🔊 Nochmal hören</FileButton></div>
        <div className="hlg-grid">
            {cards.map(o => <PicTile key={o.he} emoji={o.emoji} label={o.gloss} clip={o.clip}
                state={picked === o.he ? (o.he === word.he ? 'right' : 'wrong') : 'idle'}
                onPress={() => {
                    if (picked === word.he) return;
                    const ok = o.he === word.he;
                    mark('P:' + word.he, ok);
                    setPicked(o.he);
                    if (ok) {
                        if (qi + 1 >= order.length) setTimeout(onSolved, 900);
                        else setTimeout(() => { setPicked(null); setQi(qi + 1); }, 900);
                    }
                    else { play(word.clip); setTimeout(() => setPicked(null), 650); }
                }} />)}
        </div>
        {picked === word.he && <Caption>Richtig! Es zieht in deine Wiese ein. ✨</Caption>}
    </>;
}

// Letter rounds: every letter of the stop is introduced inside the lesson - she picks the order,
// two least-seen at a time; each pick is taught right away and moves into her meadow.
function LetterRounds({ letters, isFinals, mark, collect, onDone }: { letters: Letter[]; isFinals?: boolean; mark: Mark; collect: (emoji: string, clip: string) => void; onDone: () => void }) {
    const [remaining, setRemaining] = useState(letters);
    const [current, setCurrent] = useState<Letter | null>(null);
    if (current) {
        const l = current;
        const tw = Object.values(WORDS).find(w => w.he === l.word);
        return <>
            <Paragraph><b>{l.name}</b> sagt „{l.short ?? l.sound}“. <b>{tw?.translit}</b> ({l.gloss} <WordArt clip={l.clip} emoji={l.emoji}/>) fängt damit an. Tippe das Wort an und hör es:</Paragraph>
            <div className="hlg-center">
                <button className="hlg-tile hlg-tile-big" onClick={() => play(l.clip)}><HebrewWord he={l.word} /></button>
                <button className="hlg-tile" onClick={() => play(l.clip)} dir="rtl" lang="he" style={{ fontSize: '34px', padding: '10px 14px' }}>{l.glyphTaught ?? l.glyph}</button>
            </div>
            {isFinals && <Caption>Dieser Buchstabe steht nur am Wortende. Hör das Wort - ganz am Ende ist er.</Caption>}
            <SegmentLadder he={l.word} />
            <div className="hlg-center"><FileButton variant="primary" onClick={() => { mark('L:' + l.glyph, true); setCurrent(null); if (remaining.length === 0) onDone(); }}>Gemerkt, weiter</FileButton></div>
        </>;
    }
    const options = remaining.slice(0, 2);
    return <>
        <Paragraph><b>Du darfst wählen!</b> Tippe einen Buchstaben an - sein Wort zieht in deine Wiese ein. (Noch {remaining.length})</Paragraph>
        <div className="hlg-grid">
            {options.map(l => <button key={l.glyph} className="hlg-tile hlg-tile-big" onClick={() => { play(l.clip); collect(l.emoji, l.clip); setRemaining(r => r.filter(x => x.glyph !== l.glyph)); setCurrent(l); }}>
                <span dir="rtl" lang="he">{l.glyphTaught ?? l.glyph}</span>
                <span className="hlg-pick-sub"><WordArt clip={l.clip} emoji={l.emoji}/> {l.gloss}</span>
            </button>)}
        </div>
    </>;
}

// Word rounds: same shape for stops that teach words instead of letters.
function WordRounds({ words, mark, collect, onDone }: { words: Word[]; mark: Mark; collect: (emoji: string, clip: string) => void; onDone: () => void }) {
    const [remaining, setRemaining] = useState(words);
    const [current, setCurrent] = useState<Word | null>(null);
    if (current) {
        const w = current;
        return <>
            <Paragraph><b>{w.translit}</b> heißt {w.gloss} <WordArt clip={w.clip} emoji={w.emoji}/>. Tippe das Wort an und hör es noch einmal:</Paragraph>
            <div className="hlg-center"><button className="hlg-tile hlg-tile-big" onClick={() => play(w.clip)}><HebrewWord he={w.he} /></button></div>
            <Caption>Die Punkte sagen: {vowelsOf(w.he).map(v => VOWEL_INFO[v].label).join(' · ')}</Caption>
            <SegmentLadder he={w.he} />
            <div className="hlg-center"><FileButton variant="primary" onClick={() => { mark('W:' + w.he, true); setCurrent(null); if (remaining.length === 0) onDone(); }}>Gemerkt, weiter</FileButton></div>
        </>;
    }
    const options = remaining.slice(0, 2);
    return <>
        <Paragraph><b>Du darfst wählen!</b> Tippe ein Wort an - es zieht in deine Wiese ein. (Noch {remaining.length})</Paragraph>
        <div className="hlg-grid">
            {options.map(w => <button key={w.he} className="hlg-tile hlg-tile-big" onClick={() => { play(w.clip); collect(w.emoji, w.clip); setRemaining(r => r.filter(x => x.he !== w.he)); setCurrent(w); }}>
                <span><WordArt clip={w.clip} emoji={w.emoji}/></span>
                <span className="hlg-pick-sub">{w.gloss}</span>
            </button>)}
        </div>
    </>;
}

function Session({ mark, progress, level, onTest, onHome }: { mark: Mark; progress: Progress; level: number; onTest: (passed: boolean) => void; onHome: () => void }) {
    const [run] = useState(0);
    const [speechSkipped,setSpeechSkipped]=useState(false);
    const [testResult, setTestResult] = useState<{ passed: boolean; score: number; total: number } | null>(null);
    const [pos, setPos] = useState(0);
    const [collected, setCollected] = useState<MeadowItem[]>([]);
    const collect = (emoji: string, clip: string) => { setCollected(c => c.some(x => x.clip === clip) ? c : [...c, { emoji, clip }]); playChime(); };
    // The level is pinned when the lesson opens. It used to follow live progress,
    // so earning a letter could rebuild the steps mid-lesson and swap the letter
    // under her finger while she was tracing it.
    const [level0] = useState(level);
    const lv = LEVELS[level0];

    const steps: Step[] = useMemo(() => {
        const poolWords = lv.words;
        const earlierWords = LEVELS.slice(0, level0).flatMap(l => l.words).filter(w => wordTouched(progress, w));
        // Warm-up revisits up to 3 already-touched earlier words; first-ever lesson shows this stop's first 3.
        const warmPool = earlierWords.length >= 2 ? earlierWords : poolWords.slice(0, 3);
        const warmTargets = shuffle(warmPool).slice(0, 3);
        const stepsOut: Step[] = [{ kind: 'warmup', words: warmTargets }];
        if (lv.letters.length > 0) {
            stepsOut.push({ kind: 'letterrounds' });
            // writing comes right after the letters are introduced: trace two of them
            stepsOut.push({ kind: 'trace', letters: lv.letters.slice(0, 2) });
            if (!lv.finals) stepsOut.push({ kind: 'letterquiz' });
        } else {
            stepsOut.push({ kind: 'wordrounds' });
        }
        stepsOut.push({ kind: 'picturequiz' });
        stepsOut.push({ kind: 'test' });
        stepsOut.push({ kind: 'close' });
        return stepsOut;
    }, [run, level0]);

    const step = steps[pos];
    const advance = () => setPos(p => Math.min(p + 1, steps.length - 1));
    // Writing practice: two real strokes on the step are enough to move on, so a
    // trackpad that never fills the bar cannot leave her stuck. Counted here,
    // next to the step position, so a re-render cannot lose the count.
    const [traceStrokes, setTraceStrokes] = useState(0);
    useEffect(() => { setTraceStrokes(0); }, [pos]);
    const quizWords = poolWords();
    function poolWords(): Word[] {
        const earlier = LEVELS.slice(0, level0 + 1).flatMap(l => l.words);
        return earlier.length >= 4 ? earlier : lv.words;
    }
    const showStrip = step.kind === 'warmup' || step.kind === 'letterrounds' || step.kind === 'wordrounds';

    return <div className="hlg-step">
        <div className="hlg-stephead">
            <div className="hlg-progress">{steps.map((_, i) => <span key={i} className={`hlg-dot${i < pos ? ' hlg-dot-done' : i === pos ? ' hlg-dot-now' : ''}`} />)}</div>
            <div className="hlg-stepcap">Schritt {pos + 1} von {steps.length}</div>
        </div>
        {showStrip && <LessonMeadow items={collected} />}
        {!showStrip && step.kind !== 'close' && collected.length > 0 &&
            <div className="hlg-lmeadow-mini" aria-hidden>{collected.map((c, i) => <span key={i}><Pictogram value={c.emoji}/></span>)}</div>}

        {step.kind === 'warmup' && <WarmPick targets={step.words} mark={mark}
            onSolved={() => { step.words.forEach(w => collect(w.emoji, w.clip)); advance(); }} />}

        {step.kind === 'letterrounds' && <LetterRounds
            letters={[...lv.letters].sort((a, b) => seenOf(progress, 'L:' + a.glyph) - seenOf(progress, 'L:' + b.glyph))}
            isFinals={lv.finals} mark={mark} collect={collect} onDone={advance} />}
        {step.kind === 'wordrounds' && <WordRounds
            words={[...lv.words].sort((a, b) => seenOf(progress, 'W:' + a.he) - seenOf(progress, 'W:' + b.he))}
            mark={mark} collect={collect} onDone={advance} />}
        {step.kind === 'trace' && <TraceStep letters={step.letters} mark={mark} strokes={traceStrokes} onStroke={() => setTraceStrokes(n => n + 1)} onDone={advance} />}
        {step.kind === 'letterquiz' && <LetterQuiz letters={lv.letters.length >= 4 ? lv.letters : LEVELS.slice(0, level0 + 1).flatMap(l => l.letters)} mark={mark} onDone={advance} rounds={3} progress={progress} />}
        {step.kind === 'picturequiz' && <PictureQuiz words={quizWords.length >= 4 ? quizWords : WORD_LIST.slice(0, 6)} mark={mark} onDone={advance} rounds={3} progress={progress} speakRequired onSpeechSkip={()=>setSpeechSkipped(true)} />}
        {step.kind === 'wordquiz' && <WordQuiz words={quizWords.length >= 4 ? quizWords : WORD_LIST.slice(0, 6)} mark={mark} onDone={advance} rounds={3} progress={progress} />}
        {step.kind === 'readquiz' && (() => {
            const readableNow = LEVELS.slice(0, level0 + 1).flatMap(l => l.words).filter(w => coveredByTaughtLetters(w, taughtUpTo(level0)));
            return <ReadQuiz words={readableNow} mark={mark} onDone={advance} />;
        })()}
        {step.kind === 'test' && <TestGame level={level} progress={progress} mark={mark} taughtLetters={lv.letters}
            taughtWords={lv.letters.length > 0
                ? lv.letters.map(l => Object.values(WORDS).find(w => w.he === l.word)).filter((w): w is Word => !!w)
                : lv.words}
            onDone={(passed, score, total) => { const credited=passed&&!speechSkipped;setTestResult({ passed:credited, score, total }); if(!speechSkipped)onTest(credited); advance(); }} />}

        {step.kind === 'close' && <>
            <LessonMeadow items={collected} big onTap={(clip) => play(clip)} />
            <Paragraph><b>{speechSkipped ? 'Runde gespielt!' : testResult?.passed ? 'Lektion geschafft!' : 'Fast!'}</b> {speechSkipped ? 'Du kannst weiterspielen. Als geschafft zählt die Lektion, sobald du den Sprechteil gemacht hast.' : testResult
                ? testResult.passed
                    ? `Test bestanden - ${testResult.score} von ${testResult.total} richtig! Schau, wer alles in deine Wiese eingezogen ist. Tippe sie an - sie sagen ihre Wörter.`
                    : `${testResult.score} von ${testResult.total} richtig - noch nicht ganz. Spiel erst in deiner Welt. Dann kannst du den Test heute nochmal machen. Du schaffst das!`
                : ''}</Paragraph>
            <div className="hlg-center">
                <FileButton variant="primary" onClick={onHome}>{testResult?.passed ? 'Zu meiner Welt' : 'In meiner Welt üben'}</FileButton>
            </div>
        </>}
    </div>;
}

// ---------- Free-play tabs ----------

function Letters({ mark, progress, onQuiz, coveredLevels }: { mark: Mark; progress: Progress; onQuiz: (letters: Letter[]) => void; coveredLevels: Level[] }) {
    const speech = useHebrewSpeech();
    const [group, setGroup] = useState(0);
    const [index, setIndex] = useState(0);
    if (coveredLevels.length === 0) return <Group label="Buchstaben kennenlernen" heading>
        <Paragraph>Hier siehst du bald alle Buchstaben, die du schon kennst. Spiele zuerst deine erste Lektion! 🔤</Paragraph>
    </Group>;
    const g = Math.min(group, coveredLevels.length - 1);
    const letters = coveredLevels[g].letters;
    const isFinals = !!coveredLevels[g].finals;
    const letter = letters[index % letters.length];

    return <Group label="Buchstaben kennenlernen" heading>
        <div className="hlg-center">
            {coveredLevels.map((lv, i) => lv.letters.length > 0 && <FileButton key={i} variant="ghost" compact selected={g === i}
                onClick={() => { setGroup(i); setIndex(0); }}><Pictogram value={lv.emoji}/></FileButton>)}
        </div>
        <div className="hlg-center"><Tile big text={letter.glyph} onPress={() => play(letter.clip)} /></div>
        <div className="hlg-center"><Paragraph><b>{letter.name}</b> ({letter.sound}) - hör dir das Wort an: <span dir="rtl" lang="he"><b>{letter.word}</b></span> <WordArt clip={letter.clip} emoji={letter.emoji}/> ({letter.gloss})</Paragraph></div>
        {speech.state === 'yes' && LETTER_HE_NAME[letter.glyph] && <div className="hlg-center">
            <FileButton variant="secondary" compact onClick={() => speech.speak(LETTER_HE_NAME[letter.glyph])}>🗣️ Name anhören</FileButton>
        </div>}
        <div className="hlg-center">
            <FileButton variant="secondary" compact onClick={() => setIndex(i => (i + letters.length - 1) % letters.length)}>Zurück</FileButton>
            <FileButton variant="secondary" compact onClick={() => { mark('L:' + letter.glyph, true); setIndex(i => (i + 1) % letters.length); }}>Nächster</FileButton>
            {!isFinals && <FileButton variant="primary" compact onClick={() => onQuiz(letters)}>Quiz spielen</FileButton>}
        </div>
        {isFinals
            ? <Caption>Diese fünf Buchstaben stehen nur am Wortende. Tippe einen an - du hörst ein Wort, in dem er ganz am Ende steckt.</Caption>
            : <Caption>Tippe einen Buchstaben an - du hörst ein Wort, das mit ihm anfängt. Alef und ajin hört man kaum: bei ihnen schaust du, welcher Buchstabe am Anfang steht.{speech.state === 'yes' && ' Mit 🗣️ hörst du seinen Namen - den liest die Computerstimme deines Geräts vor.'}</Caption>}
    </Group>;
}

function Pairs({ coveredGlyphs }: { coveredGlyphs: Set<string> }) {
    const [open, setOpen] = useState<number | null>(null);
    const pairs = CONFUSABLES.filter(([a, b]) => coveredGlyphs.has(a) && coveredGlyphs.has(b));
    if (pairs.length === 0) return <Group label="Zwillinge unterscheiden" heading>
        <Paragraph>Manche Buchstaben sehen fast gleich aus. Sobald deine Lektionen dir zwei Zwillinge gezeigt haben, kannst du sie hier vergleichen. 👯</Paragraph>
    </Group>;
    return <Group label="Zwillinge unterscheiden" heading>
        <Paragraph>Manche Buchstaben sehen fast gleich aus. Schau sie dir genau an und finde den Unterschied.</Paragraph>
        <div className="hlg-grid">
            {pairs.map(([a, b, label], i) => <button key={i} className={`hlg-pair${open === i ? ' hlg-open' : ''}`} onClick={() => setOpen(open === i ? null : i)}>
                <span dir="rtl" lang="he" className="hlg-pair-glyphs">{a} {b}</span>
                <span className="hlg-pair-label">{label}</span>
            </button>)}
        </div>
        {coveredGlyphs.has('ם') && <Caption>Endformen: diese fünf Buchstaben schreiben sich am Wortende anders. mem, nun und tsadi klingen gleich. Achtung bei kaf und pe: mit Punkt hart (k, p), ohne Punkt weich - ch wie in Bach (מֶלֶךְ) und f (קוֹף).</Caption>}
    </Group>;
}

function Syllables({ mark, coveredGlyphs, coveredWords }: { mark: Mark; coveredGlyphs: Set<string>; coveredWords: Word[] }) {
    const speech = useHebrewSpeech();
    const [quiz, setQuiz] = useState<{ target: string; options: string[]; picked: string | null } | null>(null);
    // Difficulty: start with the three stop-1 vowels; widen to every covered vowel.
    const [allVowels, setAllVowels] = useState(false);
    const sylLetters = SYL_LETTERS.filter(([h]) => coveredGlyphs.has(h));
    const coveredVowelKeys = new Set<string>();
    coveredWords.forEach(w => vowelsOf(w.he).forEach(v => coveredVowelKeys.add(v)));
    const vowelSet = (allVowels ? SYL_VOWELS : SYL_VOWELS.filter(v => ['a', 'i', 'e'].includes(v[1]))).filter(v => coveredVowelKeys.has(v[1]));
    const sylls = sylLetters.flatMap(([h, , dot]) => vowelSet.map(([mv]) => makeSyl(h, dot, mv)));
    const start = () => {
        if (sylls.length < 2) return;
        const target = sylls[Math.floor(Math.random() * sylls.length)];
        const others = shuffle(sylls.filter(s => s !== target && SYL_SOUND[s].slice(0, -1) === SYL_SOUND[target].slice(0, -1))).slice(0, 3).map(s => SYL_SOUND[s]);
        setQuiz({ target, options: shuffle([SYL_SOUND[target], ...others]), picked: null });
    };
    if (!quiz && coveredWords.length === 0) return <Group label="Laute und Silben" heading>
        <Paragraph>Hier lernst du bald die Klang-Helfer kennen - die Punkte und Striche, die dir den Vokal sagen. Sie kommen mit deinen ersten Lektionen! 🎵</Paragraph>
    </Group>;
    if (!quiz) return <Group label="Laute und Silben" heading>
        <Paragraph><b>Die Klang-Helfer:</b> die Punkte und Striche unter den Buchstaben sagen dir den Vokal. Tippe einen Helfer an - du hörst ein Wort, in dem er steckt:</Paragraph>
        <div className="hlg-grid">
            {VOWEL_ORDER.filter(v => coveredVowelKeys.has(v)).map(v => { const info = VOWEL_INFO[v]; const w = coveredWords.find(cw => vowelsOf(cw.he).includes(v)) ?? WORDS[info.word]; return <button key={v} className="hlg-tile hlg-tile-big" onClick={() => { play(w.clip); mark('V:' + v, true); }}>
                <span dir="rtl" lang="he" className={'hlg-vw hlg-vw-' + v}>{info.sign}</span>
                <span className="hlg-pick-sub">{info.hint}</span>
            </button>; })}
        </div>
        <Caption>Manche Vokale haben zwei Zeichen (a und e) - der Klang ist derselbe. Das kleine Zeichen unter בְ (schwa) ist manchmal stumm, manchmal ein Hauch von e: das lernst du Wort für Wort beim Hören.</Caption>
        {sylls.length >= 2 ? <>
            <Paragraph><b>Misch-Maschine:</b> ein Buchstabe plus ein Klang-Helfer wird eine Silbe. Wie klingt sie?</Paragraph>
            <div className="hlg-center">
                <FileButton variant={allVowels ? 'secondary' : 'primary'} compact onClick={() => setAllVowels(false)}>nur a · i · e</FileButton>
                <FileButton variant={allVowels ? 'primary' : 'secondary'} compact onClick={() => setAllVowels(true)}>alle gelernten Vokale</FileButton>
            </div>
            <div className="hlg-center"><FileButton variant="primary" onClick={start}>Anfangen</FileButton></div>
        </> : <Paragraph><b>Misch-Maschine:</b> sobald du mehr Buchstaben kennst, kannst du hier Silben mischen. ✨</Paragraph>}
    </Group>;
    return <Group label="Misch-Maschine" heading>
        <Paragraph>Wie klingt diese Silbe?</Paragraph>
        <div className="hlg-center"><span className="hlg-tile hlg-tile-big" dir="rtl" lang="he" style={{ cursor: 'default' }}>{quiz.target}</span></div>
        <div className="hlg-grid">
            {quiz.options.map(o => <button key={o}
                className={`hlg-tile hlg-latin${quiz.picked === o ? (o === SYL_SOUND[quiz.target] ? ' hlg-right' : ' hlg-wrong') : ''}`}
                onClick={() => {
                    if (quiz.picked) return;
                    mark('S:' + quiz.target, o === SYL_SOUND[quiz.target]);
                    setQuiz({ ...quiz, picked: o });
                }}>{o}</button>)}
        </div>
        {quiz.picked && <div className="hlg-center">
            <Paragraph>{quiz.picked === SYL_SOUND[quiz.target] ? 'Richtig!' : <>Gesucht war „{SYL_SOUND[quiz.target]}“.</>}</Paragraph>
            {speech.state === 'yes' && <FileButton variant="secondary" compact onClick={() => speech.speak(quiz.target)}>🔊 Silbe anhören</FileButton>}
            <FileButton variant="primary" onClick={start}>Weiter</FileButton>
        </div>}
    </Group>;
}

function Words({ mark, coveredWords }: { mark: Mark; coveredWords: Word[] }) {
    const [mode, setMode] = useState<'learn' | 'quiz' | 'pics'>('learn');
    const [index, setIndex] = useState(0);
    const list = coveredWords;
    const word = list[index % list.length];
    const canQuiz = list.length >= 4;

    if (!word) return <Group label="Erste Wörter" heading>
        <Paragraph>Sobald deine erste Lektion fertig ist, kannst du hier deine Wörter wiedersehen und spielen. 📖</Paragraph>
    </Group>;

    if (mode === 'quiz' && canQuiz) {
        return <Group label="Wörter-Quiz" heading>
            <WordQuiz words={list} mark={mark} />
            <div className="hlg-center"><FileButton variant="ghost" compact onClick={() => setMode('learn')}>Zurück</FileButton></div>
        </Group>;
    }
    if (mode === 'pics' && canQuiz) {
        return <Group label="Bilder hören" heading>
            <PictureQuiz words={list} mark={mark} />
            <div className="hlg-center"><FileButton variant="ghost" compact onClick={() => setMode('learn')}>Zurück</FileButton></div>
        </Group>;
    }
    return <Group label="Erste Wörter" heading>
        <div className="hlg-center"><button className="hlg-tile hlg-tile-big" onClick={() => play(word.clip)}><HebrewWord he={word.he} /></button></div>
        <div className="hlg-center"><Paragraph><span className="hlg-pic-inline"><WordArt clip={word.clip} emoji={word.emoji}/></span> <b>{word.translit}</b> heißt {word.gloss}</Paragraph></div>
        <Caption>Die Punkte sagen: {vowelsOf(word.he).map(v => VOWEL_INFO[v].label).join(' · ')}</Caption>
        <div className="hlg-center">
            <FileButton variant="secondary" compact onClick={() => setIndex(i => (i + list.length - 1) % list.length)}>Zurück</FileButton>
            <FileButton variant="secondary" compact onClick={() => { mark('W:' + word.he, true); setIndex(i => (i + 1) % list.length); }}>Nächstes</FileButton>
            {canQuiz && <>
                <FileButton variant="primary" compact onClick={() => setMode('quiz')}>Quiz</FileButton>
                <FileButton variant="primary" compact onClick={() => setMode('pics')}>Bilder</FileButton>
            </>}
        </div>
        <Caption>Tippe das Wort an, um es zu hören. Bei „Bilder“ hörst du ein Wort und tippst das passende Bild an - ganz ohne Lesen.{!canQuiz && ' Mit mehr Lektionen kommen hier noch Quiz und Bilder dazu.'}</Caption>
    </Group>;
}

function ParentMicCheck() {
    const [active,setActive]=useState(false);
    const [index,setIndex]=useState(0);
    const [attempt,setAttempt]=useState(0);
    const [seen,setSeen]=useState<Set<number>>(()=>new Set());
    const [matched,setMatched]=useState<Set<number>>(()=>new Set());
    const [passed,setPassed]=useState(false);
    const w=WORD_LIST[index];
    const pick=(i:number)=>{stopLessonMic();setIndex(i);setAttempt(n=>n+1);setPassed(false);setSeen(old=>new Set(old).add(i));};
    if(!active)return <Group label="Parent mic test" heading>
        <Paragraph>Check the microphone and retry behavior without playing a lesson or changing progress.</Paragraph>
        <FileButton onClick={()=>{setActive(true);pick(0);}}>Open the parent mic test</FileButton>
    </Group>;
    return <Group label="Parent mic test" heading>
        <CaptureCheck/>
        <Paragraph>Say something different first, then try the prompted word. For fish, try <b>dak</b> first, then <b>dag</b>. The app reports what word it heard. It does not grade pronunciation.</Paragraph>
        <div className="hlg-center"><label htmlFor="hlg-parent-word">Word</label><select id="hlg-parent-word" value={index} onChange={e=>pick(Number(e.target.value))}>
            {WORD_LIST.map((word,i)=><option value={i} key={word.clip}>{i+1}. {word.gloss}</option>)}
        </select><FileButton compact onClick={()=>pick(WORD_LIST.findIndex(word=>word.clip==='dag'))}>Try dag / dak</FileButton><FileButton compact onClick={()=>pick(WORD_LIST.findIndex(word=>word.clip==='gan'))}>Try gan</FileButton></div>
        <Caption>{WORD_LIST.length} words · {seen.size} opened · {matched.size} recognized in this test. Nothing counts toward the lesson.</Caption>
        {passed?<div className="hlg-center"><Caption>Word recognized.</Caption><FileButton onClick={()=>pick(index)}>Try the same word again</FileButton></div>:<SpeakGate key={attempt} he={w.he} listen={()=>play(w.clip)} locked={false} beforeRecord={quietBeforeMic} debug others={WORD_LIST.map(w=>w.he)} onPass={()=>{stopLessonMic();setMatched(old=>new Set(old).add(index));setPassed(true);}}/>}
    </Group>;
}

function Parents({ progress, saved }: { progress: Progress; saved: { ready: boolean; message: string } }) {
    const entries = Object.entries(progress);
    const practiced = entries.length;
    const bloomed = WORD_LIST.filter(w => wordBloomed(progress, w)).length;
    return <Group label="For parents" heading>
        <Paragraph>In this separate speaking test, the listening round in each guided lesson needs both the correct picture and a recognized spoken word before it can move on. It checks which word the computer heard, not pronunciation quality. Matching goes by sound, not letters: spellings that share the exact pronunciation count (צִפּוֹר = ציפור); a word that sounds different never passes (דָּג ≠ דּוֹג, כלב ≠ כוכב, dag ≠ dak), and short words are strictest. The accepted-spelling list was set word by word for all 29 words. If the mic is blocked or the model needs a first download, the step is not passed. Test progress stays in this browser.</Paragraph>
        <Paragraph>The app has two paths. "Heutige Lektion" is the guided daily lesson on a six-stop journey that introduces all 22 letters, their five end-of-word shapes and 29 first words in a fixed, gentle order. Once all six stops are passed, a seventh stop, "Erste Sätze", opens: it combines those known words into first two-word phrases (Hebrew word order, adjective after the noun), read aloud word by word with the same recordings. One lesson runs about 5 to 8 minutes: something familiar first, then she picks the new letter or word herself from two suggestions, then small listening and reading practice, then a short test, and it always ends on something familiar. The second path, "Meine Welt", is free play she can revisit as often as she likes - but only with content her lessons have already reached: the meadow, the memory game, the letter explorer, the word list, syllables and the card builder all filter themselves to discovered land, so nothing untaught pops up there. Where it fits, she can pick a difficulty herself (two or three clouds on the meadow; only the first three vowels or all learned ones in the syllable mixer).</Paragraph>
        <Paragraph>Use "Anderes Kapitel ausprobieren" to try any chapter without changing the guided path or writing practice progress. It still asks for the correct picture and spoken word. In Memo, each card has only a picture, a Hebrew word or a sound. There are two audio hints per board; balloons are never taken away for guesses.</Paragraph>
        <Paragraph>How the test works: each lesson ends in a small check of three tasks drawn only from that stop's own material. Two of three right passes marks that stop as mastered. Read that as a familiarity signal for today's material, not as proven mastery - a 2/3 can include a lucky guess, and answers she heard before tapping count as supported practice, not independent decoding. A failed test is never a dead end: it does not use up the day. She can play the same lesson again, practise the same content in her world, and retry the test the same day, as often as she needs. Every stop is open: she can pick any of them, in any order, as often as she likes. </Paragraph>
        <Paragraph>"Mein Garten" is her collection: every word she practises plants itself there - quizzes, listening and Memo matches all count - and words she meets often in the quizzes bloom and show their Hebrew spelling. The growing garden is the lasting reward, and mistakes cost nothing. The "Karte" tab lets her place words she has practised onto a little picture card for someone at home and say them aloud to that person - early speaking practice with a real audience, single words rather than sentences. Off-screen ideas that need no app: spot her letters on packaging and street signs, or hide a pointed word she knows as a treasure-hunt clue. The "Wiese" tab is the magic meadow: she hears a Hebrew word and taps the matching cloud, and only a word she understood moves into her meadow and changes it. Understanding is what makes things happen there; wrong guesses change nothing and cost nothing. Tapping any meadow dweller replays its Hebrew name, so a finished meadow is her own little living picture dictionary.</Paragraph>
        <Paragraph>Sound: every Hebrew word she hears is a complete word recorded by a native Israeli speaker and bundled into this page, so it needs no speech or voice setting on the device. Each letter comes with an example word that starts with it - tap and you hear that whole word. Letter names have no recordings; on devices with a Hebrew computer voice installed, a 🗣️ button in the letter explorer speaks each letter's name, and the reading building blocks under each taught word (and answered syllables in the Misch-Maschine) can be tapped to hear that computer voice read them aloud. It uses the browser's built-in speech (Web Speech API); where no Hebrew voice is installed, those buttons simply stay hidden and everything works as before. The quiz asks which letter the heard word starts with: for most letters that is listening for the first sound; alef and ayin are nearly silent carriers of the opening vowel, so there it is letter recognition on the written word. The dots and dashes (nikud) are the vowel signs children learn with; the app teaches five of them as colour-coded sound helpers and marks the bet/kaf/pe dot rule on those letters. Hebrew runs right to left: when you read together, start at the right.</Paragraph>
        <Paragraph>Sound check: <FileButton variant="secondary" compact onClick={() => play('schalom')}>Test sound</FileButton> You should hear "shalom" (hello). If you hear nothing: check the media volume (not the ringtone volume), tap once more, and if it stays silent open this link in a browser like Chrome instead of inside WhatsApp.</Paragraph>
        <Paragraph>On this device: {practiced === 0 ? 'nothing practised yet' : `${practiced} items touched, ${bloomed} words blooming in the garden`}. {saved.message}</Paragraph>
        <Caption>Practice state stays on this device only; nothing is sent anywhere. Hebrew word recordings: Lingua Libre via Wikimedia Commons, speakers Buffer, Ijon, YaronSh, Uziel302 (CC BY-SA 4.0 / CC0), 29 words.</Caption>
    </Group>;
}

// ---------- Greeting card: she composes real Hebrew for someone at home ----------

const CARD_FOR: [string, string][] = [['👩', 'Mama'], ['👨', 'Papa'], ['👵', 'Oma'], ['👴', 'Opa'], ['🐶', 'den Hund'], ['❤️', 'jemand Liebes']];

function Greetings({ progress }: { progress: Progress }) {
    const taught = WORD_LIST.filter(w => wordTouched(progress, w));
    const pool = taught; // free revisits stay inside words already discovered
    const [picked, setPicked] = useState<Word[]>([]);
    const [forWhom, setForWhom] = useState(0);
    const toggle = (w: Word) => {
        play(w.clip);
        setPicked(p => p.some(x => x.he === w.he) ? p.filter(x => x.he !== w.he) : (p.length >= 4 ? p : [...p, w]));
    };
    if (pool.length < 2) return <Group label="Eine Karte mit Hebräisch" heading>
        <Paragraph><b>Hier kannst du bald eine Bild-Karte für jemanden zu Hause bauen.</b> Spiele erst einmal deine Lektion - dann warten hier deine entdeckten Wörter auf dich. 💌</Paragraph>
    </Group>;
    return <Group label="Eine Karte mit Hebräisch" heading>
        <Paragraph><b>Baue eine Bild-Karte für jemanden zu Hause.</b> Wähle, für wen sie ist, und tippe bis zu vier Wörter an, die dir gefallen. Jedes Wort hörst du dabei.</Paragraph>
        <div className="hlg-center">
            {CARD_FOR.map(([emoji, label], i) => <FileButton key={label} variant={i === forWhom ? 'primary' : 'secondary'} compact onClick={() => setForWhom(i)}><Pictogram value={emoji}/> {label}</FileButton>)}
        </div>
        <div className="hlg-grid">
            {pool.map(w => {
                const on = picked.some(x => x.he === w.he);
                return <button key={w.he} className={`hlg-tile hlg-pic${on ? ' hlg-right' : ''}`} onClick={() => toggle(w)}><WordArt clip={w.clip} emoji={w.emoji}/><span className="hlg-pick-sub">{w.gloss}</span></button>;
            })}
        </div>
        {taught.length < 4 && <Caption>Spiele ein paar Runden auf der Reise - dann hast du hier mehr Wörter zur Auswahl.</Caption>}
        {picked.length > 0 && <div className="hlg-card">
            <div className="hlg-card-for">Für {CARD_FOR[forWhom][1]} {CARD_FOR[forWhom][0]}</div>
            <div className="hlg-card-words" dir="rtl" lang="he">
                {picked.map(w => <button key={w.he} className="hlg-card-word" onClick={() => play(w.clip)}>{w.he}<span className="hlg-card-emoji"><WordArt clip={w.clip} emoji={w.emoji}/></span></button>)}
            </div>
            <div className="hlg-center">
                <FileButton variant="primary" onClick={() => playSequence(picked.map(w => w.clip))}>Wörter anhören 🔊</FileButton>
                <FileButton variant="ghost" compact onClick={() => setPicked([])}>Neu anfangen</FileButton>
            </div>
            <Caption>Zeig deine Karte und sag die Wörter darauf laut auf Hebräisch - eines nach dem anderen.</Caption>
        </div>}
    </Group>;
}


// ---------- One illustrated world: a storybook scene composed for its real size ----------
// Every scene measures its box and draws for that exact width and height - nothing is cropped,
// so sun, hills, trail and flowers stay fully visible on phone and computer alike.
// Pure inline SVG: no external assets, no services; all motion dies under reduced-motion.
function useBox<T extends HTMLElement>(): [React.RefObject<T | null>, number, number] {
    const ref = useRef<T | null>(null);
    const [size, setSize] = useState<[number, number]>([0, 0]);
    useEffect(() => {
        const el = ref.current; if (!el) return;
        const read = () => { const r = el.getBoundingClientRect(); setSize([Math.round(r.width), Math.round(r.height)]); };
        read();
        const ro = new ResizeObserver(read);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return [ref, size[0], size[1]];
}

function SceneArt({ w, h, trail, className }: { w: number; h: number; trail?: boolean; className?: string }) {
    const gid = useMemo(() => 'hlgsc' + Math.random().toString(36).slice(2, 8), []);
    const s = Math.min(1, h / 130); // decorative scale: caps growth on tall scenes, shrinks on strips
    const sunX = w - Math.max(52, w * 0.085), sunY = h * 0.27, sunR = 4 + 13 * s;
    const farY = h * 0.60, midY = h * 0.74, nearY = h * 0.82;
    const fl = (fx: number, fy: number, col: string, cls: string) => {
        const r = 1.6 + 3 * s, stem = 4 + 9 * s;
        return <g transform={`translate(${w * fx} ${h * fy})`}><g className={cls}>
            <line x1="0" y1="0" x2="0" y2={-stem} stroke="#5e8c4a" strokeWidth={1.6} />
            {[0, 72, 144, 216, 288].map(a => <circle key={a} cx={r * Math.cos(a * Math.PI / 180)} cy={-stem + r * Math.sin(a * Math.PI / 180)} r={r * 0.62} fill={col} />)}
            <circle cx="0" cy={-stem} r={r * 0.5} fill="#f8c954" />
        </g></g>;
    };
    const tree = (tx: number, ty: number, cls: string) => {
        const th = 5 + 13 * s, tr = 3 + 8 * s;
        return <g transform={`translate(${w * tx} ${h * ty})`}><g className={cls}>
            <rect x={-1.6} y={-th} width={3.2} height={th} rx={1.6} fill="#8a6f4d" />
            <circle cx="0" cy={-th - tr * 0.7} r={tr} fill="#6fa05c" />
            <circle cx={-tr * 0.8} cy={-th - tr * 0.1} r={tr * 0.72} fill="#7cab64" />
            <circle cx={tr * 0.8} cy={-th - tr * 0.1} r={tr * 0.72} fill="#7cab64" />
        </g></g>;
    };
    const trailPath = `M ${w * 0.03} ${h} Q ${w * 0.1} ${h * 0.84} ${w * 0.22} ${h * 0.85} T ${w * 0.44} ${h * 0.74} Q ${w * 0.56} ${h * 0.66} ${w * 0.64} ${h * 0.62} T ${w * 0.70} ${h * 0.45}`;
    const flagX = w * 0.70, flagY = h * 0.47, poleH = 10 + 14 * s;
    return <svg className={className} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
            <linearGradient id={`${gid}-sky`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#aed9f2" /><stop offset="0.62" stopColor="#dcefd9" /><stop offset="1" stopColor="#eef7e4" />
            </linearGradient>
            <radialGradient id={`${gid}-glow`}>
                <stop offset="0" stopColor="#fff3c4" stopOpacity="0.85" /><stop offset="1" stopColor="#fff3c4" stopOpacity="0" />
            </radialGradient>
        </defs>
        <rect width={w} height={h} fill={`url(#${gid}-sky)`} />
        <circle cx={sunX} cy={sunY} r={sunR * 2.6} fill={`url(#${gid}-glow)`} />
        <g transform={`translate(${sunX} ${sunY})`}><g className="hlg-anim-sun">
            {[0, 45, 90, 135, 180, 225, 270, 315].map(a => <line key={a} x1={(sunR + 2.5) * Math.cos(a * Math.PI / 180)} y1={(sunR + 2.5) * Math.sin(a * Math.PI / 180)}
                x2={(sunR + 6.5) * Math.cos(a * Math.PI / 180)} y2={(sunR + 6.5) * Math.sin(a * Math.PI / 180)}
                stroke="#f0b93e" strokeWidth={1.8 + s} strokeLinecap="round" />)}
            <circle cx="0" cy="0" r={sunR} fill="#f8c954" />
            <circle cx={-sunR * 0.3} cy={-sunR * 0.3} r={sunR * 0.55} fill="#fbe08a" />
        </g></g>
        <g transform={`translate(${w * 0.17} ${h * 0.2})`}><g className="hlg-anim-cloud" fill="#ffffff" opacity="0.92">
            <ellipse cx="0" cy="0" rx={7 + 16 * s} ry={2.6 + 6 * s} /><ellipse cx={9 + 12 * s} cy={2.5 + 3 * s} rx={5 + 10 * s} ry={2 + 4.4 * s} />
        </g></g>
        <g transform={`translate(${w * 0.56} ${h * 0.13})`}><g className="hlg-anim-cloud2" fill="#ffffff" opacity="0.75">
            <ellipse cx="0" cy="0" rx={6 + 13 * s} ry={2.2 + 5 * s} /><ellipse cx={7 + 9 * s} cy={2 + 2.5 * s} rx={4 + 8 * s} ry={1.8 + 3.6 * s} />
        </g></g>
        <path d={`M0 ${farY} Q ${w * 0.22} ${farY - h * 0.24} ${w * 0.48} ${farY - h * 0.03} T ${w} ${farY - h * 0.08} L ${w} ${h} L 0 ${h} Z`} fill="#bcd9a8" />
        <path d={`M0 ${midY} Q ${w * 0.3} ${midY - h * 0.18} ${w * 0.62} ${midY - h * 0.02} T ${w} ${midY - h * 0.06} L ${w} ${h} L 0 ${h} Z`} fill="#9cc484" />
        {trail && <>
            <path d={trailPath} fill="none" stroke="#e8dcc4" strokeWidth={3 + 3.5 * s} strokeLinecap="round" />
            <path d={trailPath} fill="none" stroke="#b09a72" strokeWidth={3 + 3.5 * s} strokeLinecap="round" strokeDasharray="0.1 11" />
            <g transform={`translate(${flagX} ${flagY})`}>
                <line x1="0" y1="1" x2="0" y2={-poleH} stroke="#8a6f4d" strokeWidth={1.8} strokeLinecap="round" />
                <path d={`M0 ${-poleH} L ${8 + 7 * s} ${-poleH + 3 + 2.5 * s} L 0 ${-poleH + 6 + 5 * s} Z`} fill="#0e7c7b" />
            </g>
        </>}
        <path d={`M0 ${nearY} Q ${w * 0.35} ${nearY - h * 0.1} ${w * 0.7} ${nearY - h * 0.02} T ${w} ${nearY - h * 0.04} L ${w} ${h} L 0 ${h} Z`} fill="#7fb06a" />
        {tree(0.08, 0.86, 'hlg-anim-sway')}
        {h > 120 && tree(0.88, 0.88, 'hlg-anim-sway2')}
        {fl(0.26, 0.97, '#e8879b', 'hlg-anim-sway')}
        {fl(0.52, 0.99, '#f6b26b', 'hlg-anim-sway2')}
        {fl(0.72, 0.96, '#b48ec9', 'hlg-anim-sway')}
        <g transform={`translate(${w * 0.36} ${h * 0.34})`}><g className="hlg-anim-flutter">
            <ellipse cx={-2 - 3 * s} cy="0" rx={2 + 3.4 * s} ry={1.4 + 2.2 * s} fill="#e8879b" transform="rotate(-30)" />
            <ellipse cx={2 + 3 * s} cy="0" rx={2 + 3.4 * s} ry={1.4 + 2.2 * s} fill="#b48ec9" transform="rotate(30)" />
            <rect x={-0.9} y={-1.4 - 2.2 * s} width={1.8} height={2.8 + 4.4 * s} rx={0.9} fill="#5d4a2f" />
        </g></g>
    </svg>;
}

// Home header: the journey trail through the hills, drawn for the banner's real width.
function JourneyScene() {
    const [ref, w, h] = useBox<HTMLDivElement>();
    return <div className="hlg-scene-box" ref={ref} role="img" aria-label="Ein Weg durch die Huegel">
        {w > 0 && h > 0 && <SceneArt w={w} h={h} trail className="hlg-scene" />}
    </div>;
}

// ---------- App ----------

const DAILY_LESSONS = 1;


type DayState = { date: string; lessons: number; extras: number };
type Tests = Record<number, { passed: boolean; attempts: number }>;
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Next lesson stop: first stop whose test is not yet passed; if all passed, review the least-bloomed stop.
function lessonStop(progress: Progress, tests: Tests): number {
    for (let i = 0; i < LEVELS.length; i++) { if (!tests[i]?.passed) return i; }
    let best = 0, bestN = Infinity;
    LEVELS.forEach((lv, i) => { const n = lv.words.filter(w => wordBloomed(progress, w)).length; if (n < bestN) { bestN = n; best = i; } });
    return best;
}

type AreaId = 'garden' | 'meadow' | 'memo' | 'greetings' | 'letters' | 'pairs' | 'syllables' | 'words';
const AREAS: { id: AreaId; key: 'gameGarden' | 'gameMeadow' | 'gameMemo' | 'gameWords' | 'gameLetters' | 'gameCards' | 'gameSounds' | 'gameTwins'; label: string; emoji: string; hint: string; need: number | null }[] = [
    { id: 'garden', key: 'gameGarden', label: 'Garten', emoji: '🌱', hint: 'deine gesammelten Wörter', need: null },
    { id: 'meadow', key: 'gameMeadow', label: 'Zauberwiese', emoji: '🦋', hint: 'hören und einziehen lassen', need: null },
    { id: 'memo', key: 'gameMemo', label: 'Memo', emoji: '🎴', hint: 'Paare finden', need: null },
    { id: 'words', key: 'gameWords', label: 'Wörter', emoji: '📖', hint: 'alle Wörter hören und üben', need: null },
    { id: 'letters', key: 'gameLetters', label: 'Buchstaben', emoji: 'א', hint: 'anschauen und anhören', need: null },
    { id: 'greetings', key: 'gameCards', label: 'Karte', emoji: '💌', hint: 'für jemanden zu Hause', need: 0 },
    { id: 'syllables', key: 'gameSounds', label: 'Laute', emoji: '🧩', hint: 'Silben mischen', need: 1 },
    { id: 'pairs', key: 'gameTwins', label: 'Zwillinge', emoji: '👯', hint: 'wer ist wer?', need: 2 },
];

// One tracing step per lesson: the newly taught letters, one after the other.
function TraceStep({ letters, mark, strokes, onStroke, onDone }: { letters: Letter[]; mark: Mark; strokes: number; onStroke: () => void; onDone: () => void }) {
    const [i, setI] = useState(0);
    const l = letters[i];
    // order-independent: the step can re-render with the letters swapped
    const step = [...letters].map(x => x.glyph).sort().join('|');
    if (!l) { onDone(); return null; }
    const next = (count: boolean) => {
        if (count) mark('L:' + l.glyph, true);
        if (i + 1 >= letters.length) onDone(); else setI(i + 1);
    };
    return <LetterTrace key={l.glyph} step={step} strokes={strokes} onStroke={onStroke} glyph={l.glyphTaught ?? l.glyph} name={l.name}
        onDone={() => next(true)} onSkip={() => next(false)} />;
}

// ---------- Picknick im Zauberwald ----------
// A microphone-free side game with its own three picnic words: find the letter
// that stands rightmost in a word (Hebrew reads right to left), or find the word
// that starts with a letter. It touches no lesson progress, and the two bigger
// standalone games (Buchstaben-Werkstatt, Buchstabenspur) are linked from here.

const PICNIC_WORDS: Word[] = [
    { he: 'לֶחֶם', translit: 'lechem', gloss: 'Brot', emoji: '🍞', clip: 'picnic_bread' },
    { he: 'תַּפּוּז', translit: 'tapuz', gloss: 'Orange', emoji: '🍊', clip: 'picnic_orange' },
    { he: 'בָּנָנָה', translit: 'banana', gloss: 'Banane', emoji: '🍌', clip: 'picnic_banana' },
];

// Each picnic letter carries one picnic word of its own and one word from her
// lesson list, so the second trail never leaves ground she has already met.
const PICNIC_LETTERS: { glyph: string; label: string; word: Word; transfer: Word }[] = [
    { glyph: 'ל', label: 'Lamed', word: PICNIC_WORDS[0], transfer: WORDS.lajla },
    { glyph: 'ת', label: 'Tav', word: PICNIC_WORDS[1], transfer: WORDS.tapuach },
    { glyph: 'ב', label: 'Bet', word: PICNIC_WORDS[2], transfer: WORDS.bejza },
    { glyph: 'מ', label: 'Mem', word: WORDS.majim, transfer: WORDS.melech },
];

function HebrewGlyph({ text }: { text: string }) {
    return <b lang="he" dir="rtl">{text}</b>;
}

// "לֶחֶם beginnt mit ל." The first letter of a pointed Hebrew word is the base
// letter plus its points, so compare the base letter only.
function StartsWith({ word, glyph }: { word: string; glyph: string }) {
    const first = word.match(/^.\p{M}*/u)?.[0] ?? '';
    const bare = first.normalize('NFD').replace(/\p{M}/gu, '');
    return bare === glyph
        ? <><span dir="rtl" lang="he"><mark>{first}</mark>{word.slice(first.length)}</span> beginnt mit <HebrewGlyph text={glyph}/>.</>
        : <><HebrewGlyph text={glyph}/> gehört zu <HebrewGlyph text={word}/>.</>;
}

function PicnicTile({ text, onPress, state }: { text: string; onPress: () => void; state?: 'idle' | 'right' | 'wrong' }) {
    return <button className={`hlg-tile hlg-tile-big${state && state !== 'idle' ? ' hlg-' + state : ''}`}
        onClick={onPress} dir="rtl" lang="he">{text}</button>;
}

function PicnicTrail({ mode, onBack }: { mode: 'shape' | 'word'; onBack: () => void }) {
    const [started, setStarted] = useState(false);
    const [round, setRound] = useState(0);
    const [picked, setPicked] = useState<string | null>(null);
    const [wasWrong, setWasWrong] = useState(false);
    const card = PICNIC_LETTERS[round];
    const options = useMemo(() => {
        const me = PICNIC_LETTERS[round];
        if (!me) return [];
        const rest = PICNIC_LETTERS.filter(l => l !== me);
        const four = mode === 'shape' ? [me, ...rest.slice(0, 2)] : [me, ...rest.slice(-2)];
        return four.map((_, i) => four[(i + round + 1) % four.length]);
    }, [round, mode]);

    if (!started) return <>
        <Paragraph>{mode === 'shape'
            ? 'Tippe eine Karte an. Schau, wie der Buchstabe im Wort aussieht.'
            : 'Gesucht ist immer der erste Buchstabe. Du findest ihn rechts im hebräischen Wort.'}</Paragraph>
        <div className="picnic-study">
            {PICNIC_LETTERS.map(l => <button className="picnic-study-card" key={l.glyph} onClick={() => play(l.word.clip)}>
                <HebrewGlyph text={l.glyph}/>
                <span>{l.label}</span>
                <span><StartsWith word={l.word.he} glyph={l.glyph}/></span>
                <small>{l.word.gloss} · ▶</small>
            </button>)}
        </div>
        <div className="hlg-center"><FileButton variant="primary" onClick={() => setStarted(true)}>Losspielen</FileButton></div>
    </>;

    if (!card) return <>
        <Paragraph><b>Vier Buchstaben gefunden!</b> Hebräische Wörter fangen rechts an.</Paragraph>
        <div className="hlg-center">
            <FileButton onClick={() => { setRound(0); setPicked(null); setWasWrong(false); setStarted(false); }}>Noch einmal spielen</FileButton>
            <FileButton variant="primary" onClick={onBack}>Zum Picknick</FileButton>
        </div>
    </>;

    const target = mode === 'shape' ? card.word : card.transfer;
    const correct = picked === card.glyph;
    const pickedOption = options.find(o => o.glyph === picked);
    const explanation = <><StartsWith word={target.he} glyph={card.glyph}/> Der Buchstabe heißt {card.label}. Das Wort heißt {target.gloss}.</>;
    const nextRound = () => { setPicked(null); setWasWrong(false); setRound(r => r + 1); };

    return <div className="picnic-round">
        <Caption>Runde {round + 1} von {PICNIC_LETTERS.length}</Caption>
        {mode === 'shape' ? <>
            <Paragraph><b>Welcher Buchstabe steht ganz rechts?</b></Paragraph>
            <p className="picnic-target"><HebrewGlyph text={target.he}/></p>
            <div className="hlg-center"><FileButton compact onClick={() => play(target.clip)}>Wort anhören</FileButton></div>
        </> : <>
            <Paragraph><b>Welches Wort beginnt mit <HebrewGlyph text={card.glyph}/> ({card.label})?</b></Paragraph>
            <Caption>Schau auf den ersten Buchstaben rechts.</Caption>
        </>}
        <div className="picnic-options">
            {options.map(o => <PicnicTile key={o.glyph}
                text={mode === 'shape' ? o.glyph : o.transfer.he}
                state={picked ? (o.glyph === card.glyph ? 'right' : o.glyph === picked ? 'wrong' : 'idle') : 'idle'}
                onPress={() => {
                    if (picked) return;
                    setPicked(o.glyph);
                    if (o.glyph !== card.glyph) setWasWrong(true);
                }}/>)}
        </div>
        {picked && (correct
            ? <Paragraph><b>{wasWrong ? 'Jetzt gefunden!' : 'Gefunden!'}</b> {explanation}</Paragraph>
            : <CorrectionPanel
                picked={<HebrewGlyph text={mode === 'shape' ? picked : pickedOption?.transfer.he ?? ''}/>}
                correct={<HebrewGlyph text={mode === 'shape' ? card.glyph : target.he}/>}
                explanation={explanation}
                onHear={() => play(target.clip)}/>)}
        {picked && <div className="hlg-center">{correct
            ? <FileButton variant="primary" onClick={nextRound}>Weiter</FileButton>
            : <FileButton variant="primary" onClick={() => setPicked(null)}>Noch einmal wählen</FileButton>}</div>}
    </div>;
}

export function Picnic({ onHome }: { onHome: () => void }) {
    const [mode, setMode] = useState<'menu' | 'shape' | 'word'>('menu');
    const label = mode === 'shape' ? 'Spur 1 · Buchstaben finden' : mode === 'word' ? 'Spur 2 · Wörter suchen' : 'Picknick im Zauberwald';
    return <Group label={label} heading>
        <div className="hlg-center">
            <FileButton compact variant="ghost" onClick={mode === 'menu' ? onHome : () => setMode('menu')}>{mode === 'menu' ? 'Zurück zum Spiel' : 'Zurück zum Picknick'}</FileButton>
        </div>
        {mode === 'menu' ? <>
            <img className="picnic-banner" src={PICNIC_BANNER} alt="Cremefarbenes Einhorn mit rosa Mähne und einem Picknickkorb im Wald"/>
            <Paragraph>Hilf dem Einhorn, Buchstaben und Wörter für sein Picknick zu finden.</Paragraph>
            <div className="picnic-menu">
                <FileButton variant="primary" onClick={() => setMode('shape')}>Spur 1 · Buchstaben finden</FileButton>
                <FileButton onClick={() => setMode('word')}>Spur 2 · Wörter suchen</FileButton>
                <a className="local-btn local-secondary" href="./buchstaben-werkstatt.html" style={{ textAlign: 'center', textDecoration: 'none' }}>Die Buchstaben-Werkstatt</a>
                <a className="local-btn local-secondary" href="./buchstabenspur.html" style={{ textAlign: 'center', textDecoration: 'none' }}>Die Buchstabenspur</a>
            </div>
            <Caption>Beide Spiele funktionieren ohne Mikrofon. Dein Lernfortschritt bleibt unverändert.</Caption>
        </> : <PicnicTrail key={mode} mode={mode} onBack={() => setMode('menu')}/>}
    </Group>;
}

export function App() {
    const [view, setView] = useState<'home' | 'lesson' | 'world' | 'parents' | 'picnic'>('home');
    // Identity of the stop being played is captured at lesson start: passing its test advances `stop`
    // while the close screen is still up, and the close must keep the completed stop's name, not the next one.
    const [lessonLevel, setLessonLevel] = useState<number | null>(null);
    // Review mode must be latched when the session starts: allPassed flips true the moment the
    // sentences test is passed, and reading it live would swap the session's own close screen
    // (her journey-completion celebration) for a review session mid-flow.
    const [lessonReview, setLessonReview] = useState(false);
    const [chapterPractice, setChapterPractice] = useState(false);
    const [chapter, setChapter] = useState(0);
    const [area, setArea] = useState<AreaId | null>(null);
    const [quizLetters, setQuizLetters] = useState<Letter[] | null>(null);
    const [audio, setAudio] = useState<AudioStatus>({ state: 'idle' });
    useEffect(() => { onAudioStatus(setAudio); }, []);
    const { progress, tests, day: dayRaw, setProgress, setTests, setDay, saved } = useSave();
    const mark = (key: string, ok: boolean) => {
        if (!saved.ready) return;
        setProgress(p => ({ ...p, [key]: { seen: (p[key]?.seen ?? 0) + 1, right: (p[key]?.right ?? 0) + (ok ? 1 : 0) } }));
    };
    const day: DayState = dayRaw.date === todayKey() ? dayRaw : { date: todayKey(), lessons: 0, extras: 0 };
    const lessonsLeft = DAILY_LESSONS + day.extras - day.lessons;
    const allSix = LEVELS.every((_, i) => tests[i]?.passed);
    const sentencesPassed = !!tests[SENTENCE_STOP]?.passed;
    // The journey's last stop is the sentences stop: it opens once all six word stops are passed.
    const stop = allSix && !sentencesPassed ? SENTENCE_STOP : lessonStop(progress, tests);
    const allPassed = allSix && sentencesPassed;
    // Coverage = land actually discovered: a stop counts once its lesson has been played (passed or attempted).
    // A failed attempt still unlocks its content for same-day practice and retry; an untouched stop stays hidden.
    const frontier = LEVELS.reduce((m, _, i) => (tests[i]?.passed || (tests[i]?.attempts ?? 0) > 0) ? i : m, -1);
    const coveredLevels = LEVELS.slice(0, frontier + 1);
    const coveredWords = coveredLevels.flatMap(l => l.words);
    const coveredGlyphs = new Set(coveredLevels.flatMap(l => l.letters.map(x => x.glyph)));

    const goHome = () => {
        stopLessonMic();
        setLessonLevel(null); setChapterPractice(false); setView('home'); setArea(null); setQuizLetters(null); };
    const finishTest = (passed: boolean) => {
        stopLessonMic();
        if (chapterPractice) return;
        // A failed test never blocks anything: she may retry at once, and no slot is consumed.
        // she may practice in her world and retry the same lesson the same day. (Supportive retry, not failure-as-fee.)
        // Replaying an already-passed stop neither consumes the slot nor advances anything.
        // The result is recorded against the stop she actually played (captured at lesson start),
        // never a stop recomputed from progress that changed while she was playing.
        const lvl = lessonLevel ?? stop;
        const alreadyPassed = !!tests[lvl]?.passed;
        setTests(t => ({ ...t, [lvl]: { passed: (t[lvl]?.passed ?? false) || passed, attempts: (t[lvl]?.attempts ?? 0) + 1 } }));
        if (passed && !alreadyPassed) setDay({ ...day, lessons: day.lessons + 1 });
    };

    return <FileCard>
        {view === 'home' && <>
            <header className="adv-hero"><p className="adv-kicker"><AdventureIcon name="gem"/> {tr('appKicker')}</p><h1>{tr('appTitle')}</h1></header>
            <p className="local-preview-note">{import.meta.env.PREVIEW ? "Separate Vorschau. Der Spielstand des normalen Spiels bleibt unverändert." : tr('progressNote')}</p>
        </>}
        {audio.state === 'playing' && <div className="hlg-sound" role="status" aria-label="Ton wird abgespielt"><AdventureIcon name="sound"/></div>}
        {audio.state === 'error' && <div className="hlg-sound-err" role="alert">
            {tr('soundError')}
        </div>}

        {view === 'home' && <>
            <div className="hlg-today">
                <h2 className="adv-home-label">{tr('pathLabel')}</h2>
                <div className="hlg-center">
                    <FileButton variant="primary" onClick={() => setView('picnic')}>Picknick im Zauberwald</FileButton>
                </div>
                {allPassed ? <>
                    <div className="hlg-center hlg-start-top">
                        <FileButton variant="primary" onClick={() => { setLessonLevel(stop); setLessonReview(true); setView('lesson'); }}>{tr('startReview')}</FileButton>
                    </div>
                    {lessonsLeft <= 0 && <Paragraph><b>Alles geschafft! 🌟</b> Du hast alle sieben Lektionen bestanden. Wiederholen kostet keine Tages-Lektion - du kannst so oft üben, wie du magst. In deiner Welt kannst du spielen, so oft du willst.</Paragraph>}
                </> : <div className="hlg-center hlg-start-top">
                    <FileButton variant="primary" onClick={() => { setLessonLevel(stop); setLessonReview(false); setView('lesson'); }}>{stop === SENTENCE_STOP ? tr('startSentences') : tr('startLesson')}</FileButton>
                </div>}
                <details className="hlg-chapter-picker">
                    <summary>{tr('otherChapter')}</summary>
                    <Caption>{tr('otherChapterHint')}</Caption>
                    <div className="hlg-center">
                        <label htmlFor="hlg-chapter">Kapitel</label>
                        <select id="hlg-chapter" value={chapter} onChange={e => setChapter(Number(e.target.value))}>
                            {LEVELS.map((lv, i) => <option key={i} value={i}>{i + 1}. {lv.name}</option>)}
                            <option value={SENTENCE_STOP}>{SENTENCE_STOP + 1}. Erste Sätze</option>
                        </select>
                        <FileButton compact onClick={() => { setLessonLevel(chapter); setLessonReview(false); setChapterPractice(true); setView('lesson'); }}>Kapitel üben</FileButton>
                    </div>
                </details>
                <div className="hlg-path">
                    {LEVELS.map((lv, i) => {
                        const passed = !!tests[i]?.passed;
                        const locked = i > 0 && !tests[i - 1]?.passed;
                        const isNext = i === stop && !allPassed && lessonsLeft > 0;
                        return <div key={i} className={`hlg-node${locked ? ' hlg-locked' : ''}${passed ? ' hlg-done' : ''}${isNext ? ' hlg-next' : ''}`}>
                            <span className="hlg-node-emoji"><AdventureIcon name={passed ? 'done' : 'compass'}/></span>
                            <span className="hlg-node-name">{lv.name}{isNext && <span className="hlg-next-badge">{tr('badgeNext')}</span>}{allPassed && i === stop && lessonsLeft > 0 && <span className="hlg-next-badge">{tr('badgeReview')}</span>}</span>
                            <span className="hlg-node-sub">{passed ? tr('stateMastered') : allPassed ? tr('stateReview') : tr('stateOpen')}</span>
                        </div>;
                    })}
                    {(() => {
                        const passed = sentencesPassed;
                        const locked = !allSix;
                        const isNext = stop === SENTENCE_STOP && !allPassed && lessonsLeft > 0;
                        return <div className={`hlg-node${locked ? ' hlg-locked' : ''}${passed ? ' hlg-done' : ''}${isNext ? ' hlg-next' : ''}`}>
                            <span className="hlg-node-emoji"><AdventureIcon name={locked ? 'lock' : passed ? 'done' : 'speech'}/></span>
                            <span className="hlg-node-name">Erste Sätze{isNext && <span className="hlg-next-badge">{tr('badgeNext')}</span>}</span>
                            <span className="hlg-node-sub">{passed ? 'Prüfung bestanden' : locked ? 'kommt danach' : lessonsLeft > 0 ? 'heute' : 'morgen'}</span>
                        </div>;
                    })()}
                </div>
            </div>
            <div className="hlg-worldmenu">
                <h2 className="adv-home-label">{tr('worldLabel')}</h2>
                <div className="hlg-grid">
                    {AREAS.map(a => {
                        const open = a.need === null || !!tests[a.need]?.passed;
                        return <button key={a.id} className={`hlg-area hlg-area-${a.id}${open ? '' : ' hlg-locked'}`} disabled={!open}
                            onClick={() => { setArea(a.id); setView('world'); }}>
                            <span className="hlg-area-emoji"><AdventureIcon name={open ? a.id : 'lock'}/></span>
                            <span className="hlg-area-label">{tr(a.key)}</span>
                            <span className="hlg-area-hint">{open ? a.hint : 'entdeckst du bald'}</span>
                        </button>;
                    })}
                </div>
                <div className="hlg-center"><button className="hlg-nav hlg-nav-parents" onClick={() => setView('parents')}>{tr('parents')}</button></div>
            </div>
        </>}

        {view === 'lesson' && (() => { const activeLevel = lessonLevel ?? stop; const review = lessonReview; return <>
            <div className="hlg-lessonbar">
                <span className="hlg-lessonbar-title"><span className="adv-lessonbar-icon"><AdventureIcon name={activeLevel===SENTENCE_STOP?'speech':'compass'}/></span> {review?'Wiederholung':activeLevel===SENTENCE_STOP?'Erste Sätze':LEVELS[activeLevel].name}</span>
                <FileButton variant="ghost" compact onClick={goHome}><AdventureIcon name="back"/> Aufhören</FileButton>
            </div>
            {chapterPractice && <Caption>Kapitelprobe · Dein Spielstand bleibt gleich.</Caption>}
            {review
                ? <ReviewSession mark={mark} progress={progress} onTest={finishTest} onHome={goHome} />
                : activeLevel === SENTENCE_STOP
                    ? <SentenceSession mark={chapterPractice ? () => {} : mark} progress={progress} onTest={finishTest} onHome={goHome} />
                    : <Session mark={chapterPractice ? () => {} : mark} progress={progress} level={activeLevel} onTest={finishTest} onHome={goHome} />}
        </>; })()}

        {view === 'world' && area && <>
            <div className="hlg-center"><FileButton variant="ghost" compact onClick={goHome}><AdventureIcon name="back"/> Zurück</FileButton></div>
            {area === 'garden' && <Garden progress={progress} />}
            {area === 'meadow' && <Meadow mark={mark} coveredWords={coveredWords} />}
            {area === 'memo' && (import.meta.env.PREVIEW && coveredWords.length < 3
                ? <><Caption>In der Vorschau kannst du Memo mit sechs Beispielwörtern testen.</Caption><Memory mark={() => {}} coveredWords={WORD_LIST.slice(0,6)} /></>
                : <Memory mark={mark} coveredWords={coveredWords} />)}
            {area === 'greetings' && <Greetings progress={progress} />}
            {area === 'letters' && (quizLetters
                ? <Group label="Buchstaben-Quiz" heading>
                    <LetterQuiz letters={quizLetters} mark={mark} />
                    <div className="hlg-center"><FileButton variant="ghost" compact onClick={() => setQuizLetters(null)}>Zurück zum Anschauen</FileButton></div>
                </Group>
                : <Letters mark={mark} progress={progress} onQuiz={setQuizLetters} coveredLevels={coveredLevels} />)}
            {area === 'pairs' && <Pairs coveredGlyphs={coveredGlyphs} />}
            {area === 'syllables' && <Syllables mark={mark} coveredGlyphs={coveredGlyphs} coveredWords={coveredWords} />}
            {area === 'words' && <Words mark={mark} coveredWords={coveredWords} />}
        </>}

        {view === 'picnic' && <Picnic onHome={goHome} />}

        {view === 'parents' && <>
            <div className="hlg-center"><FileButton variant="ghost" compact onClick={goHome}>Back</FileButton></div>
            <Parents progress={progress} saved={saved} />
            <ParentMicCheck />
            {!import.meta.env.PREVIEW && <><ExportProgress /><ImportProgress /></>}
        </>}
        <Closing>Sprachaufnahmen bleiben auf diesem Gerät. <a href="./CREDITS.txt" target="_blank" rel="noopener noreferrer">Quellen und Lizenzen</a></Closing>
    </FileCard>;
}
