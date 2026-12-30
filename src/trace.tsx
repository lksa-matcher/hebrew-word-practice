// Writing practice: trace the letter with a finger. The glyph is drawn on a
// canvas, the child draws over it, and the step is done once enough of the
// letter's own ink is covered. No stroke data is needed, so every letter works.

import React, {useEffect, useRef, useState} from 'react';
import {Caption, FileButton, Paragraph} from './local-ui';

const SIZE = 300;
const NEED = 0.55;   // share of the letter's ink that has to be covered
const REACH = 18;    // px around the finger that counts as covered

type Mask = { ink: Uint8Array; w: number; h: number; total: number };

function buildMask(glyph: string): Mask {
    const c = document.createElement('canvas');
    c.width = SIZE; c.height = SIZE;
    const ctx = c.getContext('2d');
    const empty: Mask = { ink: new Uint8Array(0), w: 0, h: 0, total: 0 };
    if (!ctx) return empty;
    ctx.fillStyle = '#000';
    ctx.font = `${Math.round(SIZE * 0.72)}px 'Noto Sans Hebrew', 'Segoe UI', Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, SIZE / 2, SIZE / 2);
    const img = ctx.getImageData(0, 0, SIZE, SIZE).data;
    const ink = new Uint8Array(SIZE * SIZE);
    let total = 0;
    for (let i = 0; i < SIZE * SIZE; i++) {
        if (img[i * 4 + 3] > 60) { ink[i] = 1; total++; }
    }
    return {ink, w: SIZE, h: SIZE, total};
}

export function LetterTrace({ glyph, name, onDone }: { glyph: string; name: string; onDone: () => void }) {
    const guide = useRef<HTMLCanvasElement | null>(null);
    const layer = useRef<HTMLCanvasElement | null>(null);
    const mask = useRef<Mask>({ink: new Uint8Array(0), w: 0, h: 0, total: 0});
    const covered = useRef<Uint8Array>(new Uint8Array(0));
    const counted = useRef(0);
    const drawing = useRef(false);
    const last = useRef<{x: number; y: number} | null>(null);
    const [share, setShare] = useState(0);

    useEffect(() => {
        const m = buildMask(glyph);
        mask.current = m;
        covered.current = new Uint8Array(m.ink.length);
        counted.current = 0;
        setShare(0);
        const g = guide.current?.getContext('2d');
        if (g) {
            g.clearRect(0, 0, SIZE, SIZE);
            g.fillStyle = '#ded6c9';
            g.font = `${Math.round(SIZE * 0.72)}px 'Noto Sans Hebrew', 'Segoe UI', Arial, sans-serif`;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(glyph, SIZE / 2, SIZE / 2);
        }
        const d = layer.current?.getContext('2d');
        if (d) { d.clearRect(0, 0, SIZE, SIZE); d.lineCap = 'round'; d.lineJoin = 'round'; d.lineWidth = 20; d.strokeStyle = '#174f37'; }
    }, [glyph]);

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
                if (dx * dx + dy * dy <= r * r) { covered.current[i] = 1; counted.current++; }
            }
        }
        setShare(counted.current / m.total);
    };

    const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        last.current = point(e);
        mark(last.current);
    };
    const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!drawing.current) return;
        const p = point(e);
        const d = layer.current?.getContext('2d');
        if (d && last.current) { d.beginPath(); d.moveTo(last.current.x, last.current.y); d.lineTo(p.x, p.y); d.stroke(); }
        last.current = p;
        mark(p);
    };
    const end = () => { drawing.current = false; last.current = null; };

    const clear = () => {
        const d = layer.current?.getContext('2d');
        if (d) d.clearRect(0, 0, SIZE, SIZE);
        covered.current = new Uint8Array(mask.current.ink.length);
        counted.current = 0;
        setShare(0);
    };

    const enough = share >= NEED;
    return <>
        <Paragraph><b>Schreib es mit dem Finger:</b> fahre den Buchstaben <b lang="he" dir="rtl">{glyph}</b> ({name}) nach.</Paragraph>
        <div className="hlg-trace">
            <canvas ref={guide} width={SIZE} height={SIZE} aria-hidden className="hlg-trace-guide" />
            <canvas ref={layer} width={SIZE} height={SIZE} className="hlg-trace-layer" aria-label={`Buchstabe ${name} nachfahren`}
                onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onPointerLeave={end} />
        </div>
        <div className="hlg-trace-bar"><span className="hlg-trace-fill" style={{ width: `${Math.round(Math.min(1, share) * 100)}%` }} /></div>
        <Caption>{enough ? 'Gut gemacht!' : 'Fahre den ganzen Buchstaben nach.'}</Caption>
        <div className="hlg-center">
            <FileButton compact onClick={clear}>Noch einmal</FileButton>
            <FileButton variant="primary" disabled={!enough} onClick={onDone}>Weiter</FileButton>
        </div>
    </>;
}
