/**
 * The Mycroft Mark 1 face as a code pack: the faceplate with its two 12-LED rings and the 32 x 8 matrix mouth, with
 * the firmware's narrow and blink order and its mouth bitmaps and timings. Ported from ovos-gui-visage
 * (lib/face/mark1_theme.dart, styles/ring_eyes.dart, styles/matrix_mouth.dart; Apache-2.0), which ported the
 * faceplate from ovos-virtual-mark1.
 */
import type { CodePack, Manifest, Mode } from '../../src/face/pack';
import { listenFrames, thinkFrames, visemeFrames } from './images';

const RING = 12;
const COLS = 32;
const ROWS = 8;
const LISTEN_STEP_MS = 70;
const THINK_STEP_MS = 120;
const UNLIT = '#12171C';

/** Faceplate units (ovos-virtual-mark1 faceplate.js): the rim spans 164.38 x 57.37, drawn 2.6 times on the frame. */
const SCALE = 2.6;
const PLATE_W = 164.38;
const PLATE_H = 57.37;
const CENTRE: [number, number] = [240, 300];
const ORIGIN: [number, number] = [CENTRE[0] - (PLATE_W / 2) * SCALE, CENTRE[1] - (PLATE_H / 2) * SCALE];
const at = (x: number, y: number) => ({ x: ORIGIN[0] + x * SCALE, y: ORIGIN[1] + y * SCALE });
const PITCH = 2.5 * SCALE;
const COMPACT_PITCH = 5.8;

const left = at(24.19, 28.69),
  right = at(140.19, 28.69),
  mouthOrigin = at(43.34, 19.84);

const manifest: Manifest = {
  format: 'ovos-face/1',
  name: 'mark1',
  title: 'Mark 1',
  author: 'Oscillate Labs (ovos-gui-visage), after Mycroft AI',
  license: 'Apache-2.0',
  eyes: 'mark1-ring',
  mouth: 'mark1-matrix',
  backdrop: { style: 'mark1-plate' },
  layout: {
    full: {
      eyes: [
        { ...left, r: (13.5 + 1.6) * SCALE },
        { ...right, r: (13.5 + 1.6) * SCALE },
      ],
      mouth: { x: mouthOrigin.x + ((COLS - 1) / 2) * PITCH, y: mouthOrigin.y + ((ROWS - 1) / 2) * PITCH, w: COLS * PITCH },
    },
    // The badge spreads the rings and the window over most of the disc, so the face reads at 96 px.
    compact: {
      eyes: [
        { x: CENTRE[0] - 56, y: CENTRE[1] - 36, r: 40 },
        { x: CENTRE[0] + 56, y: CENTRE[1] - 36, r: 40 },
      ],
      mouth: { x: CENTRE[0], y: CENTRE[1] + 42, w: COLS * COMPACT_PITCH },
    },
  },
  box: { x: 16, y: 215, w: 448, h: 170 },
  badge: { shape: 'circle', centre: CENTRE, radius: 115 },
  palette: { eye: '#70656A', eyeDim: '#2E292B', mouth: '#E1F3FF', accent: '#ADDEFB', led: '#70656A', matrix: '#E1F3FF', matrixGlow: '#ADDEFB' },
};

const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

/** Pixel `slot` of a ring sits counter-clockwise from just past the top, as faceplate.js places them. */
function ringPixel(cx: number, cy: number, radius: number, slot: number): [number, number] {
  const theta = ((90 + (360 / RING) * (slot + 0.5)) * Math.PI) / 180;
  return [cx + radius * Math.cos(theta), cy - radius * Math.sin(theta)];
}

/** How many pixel pairs the firmware's narrow has turned off: 0 open, 2 the squint, 3 closed. */
function narrowDepth(eyeOpen: number): number {
  if (eyeOpen <= 0.2) return 3;
  if (eyeOpen <= 0.75) return 2;
  if (eyeOpen <= 0.92) return 1;
  return 0;
}

/** Firmware _set_eye_narrow: at depth p the pixels p, 11-p, 6+p and 5-p are off, so top and bottom close first. */
function pixelLit(slot: number, depth: number): boolean {
  for (let p = 0; p < depth; p++) {
    if (slot === p || slot === RING - 1 - p || slot === RING / 2 + p || slot === RING / 2 - 1 - p) return false;
  }
  return true;
}

/** The mouth bitmap: the listen loop, the think bounce, the viseme while speaking, blank at rest. */
function mouthFrame(mode: Mode, viseme: number, elapsed: number): number[] | null {
  switch (mode) {
    case 'listening':
      return listenFrames[Math.floor((elapsed * 1000) / LISTEN_STEP_MS) % listenFrames.length];
    case 'thinking': {
      const steps = thinkFrames.length * 2;
      const step = Math.floor((elapsed * 1000) / THINK_STEP_MS) % steps;
      return thinkFrames[step < thinkFrames.length ? step : steps - 1 - step];
    }
    case 'speaking':
      return visemeFrames[Math.min(Math.max(viseme, 0), visemeFrames.length - 1)];
    default:
      return null;
  }
}

/** A short bar across the middle rows for the badge at rest, since a blank window does not read at 96 px. */
const REST_BAR = ((1 << 10) - 1) << 11;
const COMPACT_REST = [0, 0, 0, REST_BAR, REST_BAR, 0, 0, 0];

const pack: CodePack = {
  manifest,
  register(api) {
    api.eyes('mark1-ring', {
      paint(ctx, eyes, f) {
        const depth = narrowDepth(f.eyeOpen);
        const lit = f.compact ? f.palette.matrix : f.palette.led;
        const ratios = f.compact ? { ring: 0.85, led: 0.15 } : { ring: 13.5 / 15.1, led: 1.6 / 15.1 };
        for (const slot of eyes) {
          const radius = slot.r * ratios.ring;
          const led = slot.r * ratios.led;
          ctx.lineWidth = radius / 3;
          ctx.strokeStyle = depth < 3 ? alpha(lit, 0.09) : 'rgba(255,255,255,0.05)';
          ctx.beginPath();
          ctx.arc(slot.x, slot.y, radius, 0, Math.PI * 2);
          ctx.stroke();
          for (let i = 0; i < RING; i++) {
            const [x, y] = ringPixel(slot.x, slot.y, radius, i);
            const on = pixelLit(i, depth);
            ctx.shadowBlur = on ? led * 1.5 : 0;
            ctx.shadowColor = on ? alpha(lit, 0.9) : 'transparent';
            ctx.fillStyle = on ? lit : UNLIT;
            ctx.beginPath();
            ctx.arc(x, y, led, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.shadowBlur = 0;
        }
      },
    });

    api.mouth('mark1-matrix', {
      paint(ctx, slot, f) {
        const pitch = slot.w / COLS;
        const led = pitch * (f.compact ? 0.42 : 0.72 / 2.5);
        const x0 = slot.x - ((COLS - 1) / 2) * pitch,
          y0 = slot.y - ((ROWS - 1) / 2) * pitch;
        const rows = mouthFrame(f.mode, f.viseme, f.elapsed) ?? (f.compact ? COMPACT_REST : null);
        for (let y = 0; y < ROWS; y++) {
          for (let x = 0; x < COLS; x++) {
            const on = rows !== null && ((rows[y] >>> x) & 1) === 1;
            ctx.shadowBlur = on ? led * 1.2 : 0;
            ctx.shadowColor = on ? f.palette.matrixGlow : 'transparent';
            ctx.fillStyle = alpha(f.palette.matrix, on ? 0xf5 / 255 : 0x09 / 255);
            ctx.beginPath();
            ctx.arc(x0 + x * pitch, y0 + y * pitch, led, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.shadowBlur = 0;
      },
      moves: (mode) => mode === 'listening' || mode === 'thinking',
    });

    let paths: { rim: Path2D; glass: Path2D; reflection: Path2D } | undefined;

    api.backdrop('mark1-plate', {
      paint(ctx) {
        paths ??= {
          rim: new Path2D('M82.19 0C124 0 164.38 3 164.38 28.69S124 57.37 82.19 57.37S0 54.37 0 28.69S40.4 0 82.19 0Z'),
          glass: new Path2D('M82.19 2C123 2 162.38 5 162.38 28.69S123 55.37 82.19 55.37S2 52.37 2 28.69S41.4 2 82.19 2Z'),
          reflection: new Path2D('M15 10C47 2 115 2 148 11'),
        };
        const { rim, glass, reflection } = paths;
        ctx.save();
        ctx.translate(ORIGIN[0], ORIGIN[1]);
        ctx.scale(SCALE, SCALE);
        const rimFill = ctx.createLinearGradient(0, 0, 0, PLATE_H);
        rimFill.addColorStop(0, '#FFFFFF');
        rimFill.addColorStop(1, '#A6B1BD');
        ctx.fillStyle = rimFill;
        ctx.fill(rim);
        const glassFill = ctx.createLinearGradient(0, 0, PLATE_W * 0.8, PLATE_H);
        glassFill.addColorStop(0, '#303940');
        glassFill.addColorStop(0.5, '#12191E');
        glassFill.addColorStop(1, '#263039');
        ctx.fillStyle = glassFill;
        ctx.fill(glass);
        ctx.lineWidth = 0.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.09)';
        ctx.stroke(reflection);
        ctx.fillStyle = '#070B0D';
        for (let i = 0; i < 30; i++) {
          const angle = i * 2.399963;
          const r = 4.4 * Math.sqrt((i + 0.5) / 30);
          ctx.beginPath();
          ctx.arc(82.19 + Math.cos(angle) * r, 10.8 + Math.sin(angle) * r, 0.46, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },
    });
  },
};

export default pack;
