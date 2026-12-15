/**
 * Two faces from ovos-gui-visage, drawn on a 2D canvas: `visage` (lens eyes, outline mouth, bare screen) and `emkay`
 * (the Emkay app icon: lens eyes and the smile mouth where the icon has them, a rounded-square badge). Coordinates
 * are visage's 480 x 800 frame; `FACE_BOX` is the part a face covers, which the page scales to fit without stretching.
 */
import { CX, CY, Point, tracePath } from './visemes';

export type Mode = 'rest' | 'listening' | 'thinking' | 'speaking';

export interface FaceFrame {
  mode: Mode;
  eyeOpen: number;
  eyeScale: number;
  lips: Point[];
  elapsed: number;
}

export interface Palette {
  eye: string;
  eyeDim: string;
  mouth: string;
  accent: string;
}

export const VISAGE_PALETTE: Palette = { eye: '#F5F5F5', eyeDim: '#6D6D6D', mouth: '#FFFFFF', accent: '#1E9BFF' };

interface EyeSlot {
  x: number;
  y: number;
  r: number;
}

interface MouthSlot {
  x: number;
  y: number;
  w: number;
}

export interface FaceSpec {
  name: string;
  eyes: [EyeSlot, EyeSlot];
  mouth: MouthSlot;
  /** Mouth stroke and extra corner lift, in viseme box units. */
  stroke: number;
  lift: number;
  /** The badge: half its side (or radius) around the face centre, and its corner radius (null: a disc). */
  badgeRadius: number;
  badgeCorner: number | null;
  palette: Palette;
}

/** The rows and columns a full face covers in the frame. */
export const FACE_BOX = { x: 0, y: 75, w: 480, h: 470 };
export const FACE_CENTRE = { x: 240, y: 310 };

const VISEME_BOX = 200;

/** Emkay app icon units (emkay-voice/design icons/emkay.svg, a 512 box) to frame pixels. */
const EMKAY_SCALE = 1.25;
const icon = (u: number) => FACE_CENTRE.y + (u - 256) * EMKAY_SCALE;

export const FACES: Record<string, FaceSpec> = {
  visage: {
    name: 'visage',
    eyes: [
      { x: 110, y: 190, r: 71 },
      { x: 370, y: 190, r: 71 },
    ],
    mouth: { x: 240, y: 480, w: 318 },
    stroke: 24 / (178 / 112),
    lift: 0,
    badgeRadius: 363,
    badgeCorner: null,
    palette: VISAGE_PALETTE,
  },
  emkay: {
    name: 'emkay',
    eyes: [
      { x: 240 - 90 * EMKAY_SCALE, y: icon(210), r: (56 * EMKAY_SCALE) / (57 / 71) },
      { x: 240 + 90 * EMKAY_SCALE, y: icon(210), r: (56 * EMKAY_SCALE) / (57 / 71) },
    ],
    mouth: { x: 240, y: icon(377), w: (140 * EMKAY_SCALE) / (112 / 200) },
    stroke: 21,
    lift: 13,
    badgeRadius: 256 * EMKAY_SCALE,
    badgeCorner: 96 * EMKAY_SCALE,
    palette: VISAGE_PALETTE,
  },
};

/** The lens eye: a grey ring with a white highlight arc on top, squashed and scaled as the frame says. */
function paintEyes(ctx: CanvasRenderingContext2D, face: FaceSpec, f: FaceFrame): void {
  for (const slot of face.eyes) {
    ctx.save();
    ctx.translate(slot.x, slot.y);
    ctx.scale(f.eyeScale, f.eyeScale * f.eyeOpen);
    const radius = slot.r * (57 / 71);
    ctx.lineWidth = slot.r * (28 / 71);
    ctx.strokeStyle = face.palette.eyeDim;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = face.palette.eye;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, radius, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** Seven accent bars where the mouth is, each breathing between 0.4 and 1.6 of its height on a 0.9 s cycle. */
function paintListenBars(ctx: CanvasRenderingContext2D, elapsed: number, accent: string): void {
  ctx.fillStyle = accent;
  for (let i = 0; i < 7; i++) {
    const delay = i % 3 === 0 ? 0.6 : i % 2 === 0 ? 0.3 : 0;
    const scaleY = 1 + 0.6 * -Math.cos(((elapsed + delay) / 0.9) * 2 * Math.PI);
    const h = 24 * scaleY;
    ctx.beginPath();
    ctx.roundRect(64 + i * 12 - 3, CY - h / 2, 6, h, 3);
    ctx.fill();
  }
}

function paintMouth(ctx: CanvasRenderingContext2D, face: FaceSpec, f: FaceFrame): void {
  const scale = face.mouth.w / VISEME_BOX;
  ctx.save();
  ctx.translate(face.mouth.x - CX * scale, face.mouth.y - CY * scale);
  ctx.scale(scale, scale);
  if (f.mode === 'listening') {
    paintListenBars(ctx, f.elapsed, face.palette.accent);
  } else {
    const lips: Point[] = face.lift ? f.lips.map(([x, y]) => [x, y - face.lift * ((x - CX) / 56) ** 2]) : f.lips;
    ctx.lineWidth = face.stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = face.palette.mouth;
    ctx.beginPath();
    tracePath(ctx, lips);
    ctx.stroke();
  }
  ctx.restore();
}

/** Paints the face in frame coordinates; the caller sets the transform. */
export function paintFace(ctx: CanvasRenderingContext2D, face: FaceSpec, f: FaceFrame): void {
  paintEyes(ctx, face, f);
  paintMouth(ctx, face, f);
}

/** The badge outline in frame coordinates, as a path to fill or clip with. */
export function badgePath(face: FaceSpec): Path2D {
  const p = new Path2D();
  const r = face.badgeRadius;
  if (face.badgeCorner === null) p.arc(FACE_CENTRE.x, FACE_CENTRE.y, r, 0, Math.PI * 2);
  else p.roundRect(FACE_CENTRE.x - r, FACE_CENTRE.y - r, 2 * r, 2 * r, face.badgeCorner);
  return p;
}
