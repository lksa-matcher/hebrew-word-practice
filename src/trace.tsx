// Writing practice: trace the letter with a finger. The glyph is drawn on a
// canvas, the child draws over it, and the step is done once enough of the
// letter's own ink is covered. No stroke data is needed, so every letter works.

import React, {useEffect, useRef, useState} from 'react';
import {Caption, FileButton, Paragraph} from './local-ui';

const SIZE = 300;
const NEED = 0.65;   // share of the letter's ink that has to be covered
const REACH = 18;    // px around the finger that counts as covered
const CELLS = 3;     // the letter's box is split 3x3; a stroke in one corner is not the letter
const CELL_MIN = 0.6;   // a cell counts as done when this share of its ink is covered
const CELLS_NEEDED = 0.8; // and this share of the cells that carry ink

// Attempts are counted per lesson step, not per letter, and kept outside React
// state: the step re-renders and can swap the letter under her finger, and a
// lost count would put her back behind a locked Weiter.
const TRIES = new Map<string, number>();
const TRIES_KEY = 'hlg-trace-tries:';
const readTries = (k: string) => {
    const mem = TRIES.get(k);
    if (mem !== undefined) return mem;
    try { return Number(sessionStorage.getItem(TRIES_KEY + k) || 0) || 0; } catch { return 0; }
};
const writeTries = (k: string, n: number) => {
    TRIES.set(k, n);
    try { sessionStorage.setItem(TRIES_KEY + k, String(n)); } catch { /* private mode */ }
};

type Mask = { ink: Uint8Array; w: number; h: number; total: number; cellOf: Uint8Array; cellInk: number[] };

function buildMask(glyph: string): Mask {
    const c = document.createElement('canvas');
    c.width = SIZE; c.height = SIZE;
    const ctx = c.getContext('2d');
    const empty: Mask = { ink: new Uint8Array(0), w: 0, h: 0, total: 0, cellOf: new Uint8Array(0), cellInk: [] };
    if (!ctx) return empty;
    ctx.fillStyle = '#000';
    ctx.font = `${Math.round(SIZE * 0.72)}px 'Noto Sans Hebrew', 'Segoe UI', Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, SIZE / 2, SIZE / 2);
    const img = ctx.getImageData(0, 0, SIZE, SIZE).data;
    const ink = new Uint8Array(SIZE * SIZE);
    let total = 0;
    let minX = SIZE, minY = SIZE, maxX = 0, maxY = 0;
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const i = y * SIZE + x;
            if (img[i * 4 + 3] > 60) {
                ink[i] = 1; total++;
                if (x < minX) minX = x; if (x > maxX) maxX = x;
                if (y < minY) minY = y; if (y > maxY) maxY = y;
            }
        }
    }
    const cellOf = new Uint8Array(SIZE * SIZE);
    const cellInk: number[] = new Array(CELLS * CELLS).fill(0);
    if (total > 0) {
        const cw = Math.max(1, (maxX - minX + 1) / CELLS), ch = Math.max(1, (maxY - minY + 1) / CELLS);
        for (let y = 0; y < SIZE; y++) {
            for (let x = 0; x < SIZE; x++) {
                const i = y * SIZE + x;
                if (!ink[i]) continue;
                const cx = Math.min(CELLS - 1, Math.floor((x - minX) / cw));
                const cy = Math.min(CELLS - 1, Math.floor((y - minY) / ch));
                const c = cy * CELLS + cx;
                cellOf[i] = c + 1;
                cellInk[c]++;
            }
        }
    }
    return {ink, w: SIZE, h: SIZE, total, cellOf, cellInk};
}

export function LetterTrace({ glyph, name, step, strokes, onStroke, onDone, onSkip }: { glyph: string; name: string; step: string; strokes: number; onStroke: () => void; onDone: () => void; onSkip: () => void }) {
    const guide = useRef<HTMLCanvasElement | null>(null);
    const outline = useRef<HTMLCanvasElement | null>(null);
    const glyphAlpha = useRef<HTMLCanvasElement | null>(null);
    const layer = useRef<HTMLCanvasElement | null>(null);
    const mask = useRef<Mask>({ink: new Uint8Array(0), w: 0, h: 0, total: 0, cellOf: new Uint8Array(0), cellInk: []});
    const covered = useRef<Uint8Array>(new Uint8Array(0));
    const counted = useRef(0);
    const cellCovered = useRef<number[]>([]);
    const drawing = useRef(false);
    const last = useRef<{x: number; y: number} | null>(null);
    const [share, setShare] = useState(0);
    const [ready, setReady] = useState(false);
    // A trackpad or a small finger may never fill the bar. Two real tries are
    // enough: after them she may move on, without being told she did well.
    const [tries, setTries] = useState(() => readTries(step));
    const moved = useRef(false);

    useEffect(() => {
        const m = buildMask(glyph);
        mask.current = m;
        covered.current = new Uint8Array(m.ink.length);
        cellCovered.current = new Array(CELLS * CELLS).fill(0);
        counted.current = 0;
        setShare(0);
        setReady(m.total > 0);
        setTries(readTries(step));
        const font = `${Math.round(SIZE * 0.72)}px 'Noto Sans Hebrew', 'Segoe UI', Arial, sans-serif`;
        const g = guide.current?.getContext('2d');
        if (g) {
            g.clearRect(0, 0, SIZE, SIZE);
            g.fillStyle = '#efe8dc';
            g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(glyph, SIZE / 2, SIZE / 2);
        }
        // the letter's own shape, used to clip her strokes so nothing spills off it
        const a = document.createElement('canvas');
        a.width = SIZE; a.height = SIZE;
        const ac = a.getContext('2d');
        if (ac) {
            ac.fillStyle = '#000'; ac.font = font; ac.textAlign = 'center'; ac.textBaseline = 'middle';
            ac.fillText(glyph, SIZE / 2, SIZE / 2);
        }
        glyphAlpha.current = a;
        // the outline sits on top, so the letter stays readable however thick the trace gets
        const o = outline.current?.getContext('2d');
        if (o) {
            o.clearRect(0, 0, SIZE, SIZE);
            o.font = font; o.textAlign = 'center'; o.textBaseline = 'middle';
            o.lineWidth = 3; o.strokeStyle = '#6d6255';
            o.strokeText(glyph, SIZE / 2, SIZE / 2);
        }
        const d = layer.current?.getContext('2d');
        if (d) { d.clearRect(0, 0, SIZE, SIZE); d.lineCap = 'round'; d.lineJoin = 'round'; d.lineWidth = 12; d.strokeStyle = '#2f7d55'; }
    }, [glyph, step]);

    const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const r = e.currentTarget.getBoundingClientRect();
        return { x: (e.clientX - r.left) * (SIZE / r.width), y: (e.clientY - r.top) * (SIZE / r.height) };
    };

    // every finger position marks the letter's ink around it as covered
    const mark = (p: { x: number; y: number }) => {
        const m = mask.current;
        if (!m.total) return;
        const r = REACH;
        for (let y = Math.max(0, Math.floor(p.y - r)); y <= Math.min(m.h - 1, Math.ceil(p.y + r)); y++) {
            for (let x = Math.max(0, Math.floor(p.x - r)); x <= Math.min(m.w - 1, Math.ceil(p.x + r)); x++) {
                const i = y * m.w + x;
                if (!m.ink[i] || covered.current[i]) continue;
                const dx = x - p.x, dy = y - p.y;
                if (dx * dx + dy * dy <= r * r) {
                    covered.current[i] = 1; counted.current++;
                    const c = m.cellOf[i];
                    if (c) cellCovered.current[c - 1]++;
                }
            }
        }
        setShare(counted.current / m.total);
    };

    const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!ready) return;
        // draw first, capture second: a capture that throws must not swallow her stroke
        drawing.current = true;
        moved.current = false;
        last.current = point(e);
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer not capturable */ }
        mark(last.current);
    };
    const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!drawing.current) return;
        const p = point(e);
        if (last.current && Math.hypot(p.x - last.current.x, p.y - last.current.y) > 4) moved.current = true;
        const d = layer.current?.getContext('2d');
        if (d && last.current) {
            d.beginPath(); d.moveTo(last.current.x, last.current.y); d.lineTo(p.x, p.y); d.stroke();
            // nothing outside the letter's own shape stays visible
            const mask = glyphAlpha.current;
            if (mask) {
                d.save();
                d.globalCompositeOperation = 'destination-in';
                d.drawImage(mask, 0, 0);
                d.restore();
            }
        }
        last.current = p;
        mark(p);
    };
    const end = () => {
        if (drawing.current && moved.current) {
            const n = readTries(step) + 1;
            writeTries(step, n);
            setTries(n);
            onStroke();
        }
        drawing.current = false; last.current = null; moved.current = false;
    };

    const clear = () => {
        const d = layer.current?.getContext('2d');
        if (d) d.clearRect(0, 0, SIZE, SIZE);
        covered.current = new Uint8Array(mask.current.ink.length);
        cellCovered.current = new Array(CELLS * CELLS).fill(0);
        counted.current = 0;
        setShare(0);
    };

    const m0 = mask.current;
    let cellsWithInk = 0, cellsDone = 0;
    m0.cellInk.forEach((ink, i) => {
        if (!ink) return;
        cellsWithInk++;
        if ((cellCovered.current[i] || 0) / ink >= CELL_MIN) cellsDone++;
    });
    const enough = share >= NEED && cellsWithInk > 0 && cellsDone / cellsWithInk >= CELLS_NEEDED;
    const mayGo = enough || tries >= 2 || strokes >= 2;
    return <>
        <Paragraph><b>Schreib es mit dem Finger:</b> fahre den Buchstaben <b lang="he" dir="rtl">{glyph}</b> ({name}) nach.</Paragraph>
        <div className="hlg-trace">
            <canvas ref={guide} width={SIZE} height={SIZE} aria-hidden className="hlg-trace-guide" />
            <canvas ref={layer} width={SIZE} height={SIZE} className="hlg-trace-layer" aria-label={`Buchstabe ${name} nachfahren`}
                onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onPointerLeave={end} />
            <canvas ref={outline} width={SIZE} height={SIZE} aria-hidden className="hlg-trace-outline" />
        </div>
        <div className="hlg-trace-bar"><span className="hlg-trace-fill" style={{ width: `${Math.round(Math.min(1, share) * 100)}%` }} /></div>
        <Caption>{enough ? 'Gut gemacht!' : mayGo ? 'Du kannst auch weitergehen und es später noch einmal versuchen.' : 'Fahre den ganzen Buchstaben nach.'}</Caption>
        <div className="hlg-center">
            <FileButton compact onClick={clear}>Noch einmal</FileButton>
            <FileButton variant="primary" disabled={!mayGo} onClick={() => {
                TRIES.delete(step);
                try { sessionStorage.removeItem(TRIES_KEY + step); } catch { /* ignore */ }
                // leaving before the letter is traced moves on without counting it as practised
                if (enough) onDone(); else onSkip();
            }}>Weiter</FileButton>
        </div>
    </>;
}
