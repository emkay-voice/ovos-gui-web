/**
 * The expressions sheet (emkay-voice/design, tools/make_expressions.py) as canvas drawings, for the expressive lens
 * eyes: the faces that are more than a look or a lid – laughing, proud, wink, dizzy, crazy, evil … Each is drawn in
 * the sheet's own 200 x 200 box, where the eyes sit at (64.8, 82) and (135.2, 82) with radius 21.9 and the mouth
 * at (100, 137.5); `sheetTransform` maps that box onto a face's two eye slots, so it fits any pack with two eyes.
 * Eyes and mouth are separate: while the face speaks, the mouth follows the speech and the eyes keep the expression.
 */
import type { EyeSlot, Palette } from './pack';

const SW = 11.7;
const R = 21.9;
const LX = 64.8,
  RX = 135.2,
  EY = 82;
const MX = 100,
  MY = 137.5;
const MS = 11.7;
const RED = '#ff4b4b';

type Draw = (ctx: CanvasRenderingContext2D, p: Palette) => void;

export interface SheetFace {
  eyes: Draw;
  mouth?: Draw;
  /** Small extras in the accent colour (a note, a heart, a drop); drawn with the mouth. */
  props?: Draw;
}

/** Maps the sheet's box onto two eye slots; false when the face does not have two eyes side by side. */
export function sheetTransform(ctx: CanvasRenderingContext2D, eyes: EyeSlot[]): boolean {
  if (eyes.length < 2 || eyes[1].x <= eyes[0].x) return false;
  const k = (eyes[1].x - eyes[0].x) / (RX - LX);
  ctx.translate(eyes[0].x - LX * k, eyes[0].y - EY * k);
  ctx.scale(k, k);
  return true;
}

function stroke(ctx: CanvasRenderingContext2D, d: string, color: string, sw = SW): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = sw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(d));
  ctx.restore();
}

function fill(ctx: CanvasRenderingContext2D, d: string, color: string): void {
  ctx.fillStyle = color;
  ctx.fill(new Path2D(d));
}

interface EyeOpts {
  r?: number;
  open?: number;
  s?: number;
  rot?: number;
  dx?: number;
  dy?: number;
  arc?: string;
}

/** The lens eye: grey ring and the white top half, squashed by `open`, the arc turned by `rot` degrees. */
function eye(ctx: CanvasRenderingContext2D, p: Palette, cx: number, cy: number, o: EyeOpts = {}): void {
  const r = o.r ?? R;
  ctx.save();
  ctx.translate(cx + (o.dx ?? 0), cy + (o.dy ?? 0));
  ctx.scale(o.s ?? 1, (o.s ?? 1) * (o.open ?? 1));
  ctx.lineWidth = SW;
  ctx.lineCap = 'round';
  ctx.strokeStyle = p.eyeDim;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(((o.rot ?? 0) * Math.PI) / 180);
  ctx.strokeStyle = o.arc ?? p.eye;
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

const both = (ctx: CanvasRenderingContext2D, p: Palette, o: EyeOpts = {}) => {
  eye(ctx, p, LX, EY, o);
  eye(ctx, p, RX, EY, o);
};

const happyEye = (ctx: CanvasRenderingContext2D, p: Palette, cx: number, cy: number) =>
  stroke(ctx, `M${cx - 22} ${cy + 8}Q${cx} ${cy - 26} ${cx + 22} ${cy + 8}`, p.eye);

const chevron = (ctx: CanvasRenderingContext2D, p: Palette, cx: number, cy: number, left: boolean) =>
  stroke(ctx, left ? `M${cx - 14} ${cy - 15}L${cx + 12} ${cy}L${cx - 14} ${cy + 15}` : `M${cx + 14} ${cy - 15}L${cx - 12} ${cy}L${cx + 14} ${cy + 15}`, p.eye);

function spiral(ctx: CanvasRenderingContext2D, p: Palette, cx: number, cy: number): void {
  let d = '';
  for (let i = 0; i < 60; i++) {
    const t = (i / 59) * 1.9 * 2 * Math.PI;
    const rr = 2 + (22 * i) / 59;
    d += `${i ? 'L' : 'M'}${cx + rr * Math.cos(t)} ${cy + rr * Math.sin(t)}`;
  }
  stroke(ctx, d, p.eye, 8);
}

function pupilEye(ctx: CanvasRenderingContext2D, p: Palette, cx: number, cy: number, r: number): void {
  eye(ctx, p, cx, cy, { r });
  fill(ctx, `M${cx + 3.6} ${cy}A3.6 3.6 0 1 0 ${cx - 3.6} ${cy}A3.6 3.6 0 1 0 ${cx + 3.6} ${cy}Z`, p.eye);
}

function redEye(ctx: CanvasRenderingContext2D, p: Palette, cx: number, cy: number): void {
  eye(ctx, p, cx, cy, { arc: RED });
  stroke(ctx, `M${cx} ${cy - 9}L${cx} ${cy + 9}`, RED, 6);
}

// mouths
const smile = (ctx: CanvasRenderingContext2D, p: Palette, w = 54.7, depth = 39, y = MY, x = MX) =>
  stroke(ctx, `M${x - w / 2} ${y}Q${x} ${y + depth} ${x + w / 2} ${y}`, p.mouth, MS);
const flat = (ctx: CanvasRenderingContext2D, p: Palette, w = 30, tilt = 0, y = MY + 4, x = MX) =>
  stroke(ctx, `M${x - w / 2} ${y + tilt}L${x + w / 2} ${y - tilt}`, p.mouth, MS);
const openSmile = (ctx: CanvasRenderingContext2D, p: Palette, w = 46, depth = 36, y = MY - 4) =>
  stroke(ctx, `M${MX - w / 2} ${y}Q${MX} ${y + depth} ${MX + w / 2} ${y}Z`, p.mouth, MS - 1);
const ring = (ctx: CanvasRenderingContext2D, p: Palette, rx: number, ry: number, y: number) =>
  stroke(ctx, `M${MX + rx} ${y}A${rx} ${ry} 0 1 0 ${MX - rx} ${y}A${rx} ${ry} 0 1 0 ${MX + rx} ${y}Z`, p.mouth, MS - 1);

function wavy(ctx: CanvasRenderingContext2D, p: Palette, w = 40, y = MY + 6, amp = 4): void {
  const seg = w / 4;
  let d = `M${MX - w / 2} ${y}`;
  for (let i = 0; i < 4; i++) {
    const x0 = MX - w / 2 + i * seg;
    d += `Q${x0 + seg / 2} ${y + (i % 2 ? amp : -amp)} ${x0 + seg} ${y}`;
  }
  stroke(ctx, d, p.mouth, MS - 2);
}

function zigzag(ctx: CanvasRenderingContext2D, p: Palette, w = 40, y = MY + 6): void {
  let d = '';
  for (let i = 0; i < 6; i++) d += `${i ? 'L' : 'M'}${MX - w / 2 + (i * w) / 5} ${y + (i % 2 ? 5 : -5)}`;
  stroke(ctx, d, p.mouth, MS - 2);
}

/** A wide open grin with teeth (crazy) or a jagged row of them (evil). */
function grin(ctx: CanvasRenderingContext2D, p: Palette, w: number, depth: number, y: number, tilt: number, jagged: boolean): void {
  const x0 = MX - w / 2,
    x1 = MX + w / 2;
  const y0 = y + tilt,
    y1 = y - tilt;
  stroke(ctx, `M${x0} ${y0}L${x1} ${y1}Q${MX} ${y + depth * 2} ${x0} ${y0}Z`, p.mouth, MS - 1);
  const top = (px: number) => y0 + ((y1 - y0) * (px - x0)) / w;
  const room = (px: number) => depth * (1 - ((px - MX) / (w / 2)) ** 2);
  if (jagged) {
    let d = '';
    for (let i = 0; i <= 6; i++) {
      const px = x0 + 14 + (i * (w - 28)) / 6;
      d += `${i ? 'L' : 'M'}${px} ${top(px) + (i % 2 ? room(px) * 0.7 : 0)}`;
    }
    stroke(ctx, d, p.mouth, MS - 4);
  } else {
    for (let i = 1; i <= 3; i++) {
      const px = x0 + (i * w) / 4;
      stroke(ctx, `M${px} ${top(px)}L${px} ${y + room(px) - 4}`, p.mouth, MS - 4);
    }
  }
}

// props, in the accent colour
const note: Draw = (ctx, p) => {
  stroke(ctx, 'M150 150V118l16 6', p.accent, 5);
  ctx.save();
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.ellipse(144, 150, 7, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};
// beside the mouth and the cheek, so they stay inside a face's box
const heart: Draw = (ctx, p) => fill(ctx, 'M160 134C146 124 150 114 160 121C170 114 174 124 160 134Z', p.accent);
const drop: Draw = (ctx, p) => fill(ctx, 'M166 92Q175 106 173 110A7.5 7.5 0 0 1 159 110Q157 106 166 92Z', p.accent);
const progress: Draw = (ctx, p) => {
  fill(ctx, 'M79 166H121A3 3 0 0 1 121 172H79A3 3 0 0 1 79 166Z', '#24303d');
  fill(ctx, 'M79 166H103A3 3 0 0 1 103 172H79A3 3 0 0 1 79 166Z', p.accent);
};

export const SHEET: Record<string, SheetFace> = {
  surprised: { eyes: (c, p) => both(c, p, { s: 1.14 }), mouth: (c, p) => ring(c, p, 8, 8, MY + 8) },
  laughing: {
    eyes: (c, p) => (chevron(c, p, LX, EY + 2, true), chevron(c, p, RX, EY + 2, false)),
    mouth: (c, p) => openSmile(c, p, 52, 42, MY - 6),
  },
  proud: {
    eyes: (c, p) => (happyEye(c, p, LX, EY + 6), happyEye(c, p, RX, EY + 6)),
    mouth: (c, p) => openSmile(c, p),
  },
  wink: {
    eyes: (c, p) => (eye(c, p, LX, EY), happyEye(c, p, RX, EY + 6)),
    mouth: (c, p) => smile(c, p, 56, 44, MY - 2),
  },
  singing: {
    eyes: (c, p) => (happyEye(c, p, LX, EY + 6), happyEye(c, p, RX, EY + 6)),
    mouth: (c, p) => ring(c, p, 9, 9, MY + 6),
    props: note,
  },
  loving: { eyes: (c, p) => both(c, p), mouth: (c, p) => smile(c, p, 56, 44, MY - 2), props: heart },
  almost: { eyes: (c, p) => both(c, p, { dx: 6, rot: 18 }), mouth: (c, p) => wavy(c, p, 32, MY + 4, 3) },
  pondering: { eyes: (c, p) => both(c, p, { dx: -8, dy: -8, rot: -30 }), mouth: (c, p) => flat(c, p, 18, 0, MY + 6, MX + 12) },
  working: { eyes: (c, p) => both(c, p, { dy: 6, open: 0.6 }), mouth: (c, p) => flat(c, p, 26, 0, MY + 2), props: progress },
  panting: {
    eyes: (c, p) => (eye(c, p, LX, EY + 4, { open: 0.55 }), eye(c, p, RX, EY + 4, { open: 0.55 })),
    mouth: (c, p) => ring(c, p, 14, 10, MY + 6),
    props: drop,
  },
  'eye-roll': { eyes: (c, p) => both(c, p, { dy: -12, rot: -35, open: 0.9 }), mouth: (c, p) => flat(c, p, 28, 3, MY + 4) },
  'cross-eyed': {
    eyes: (c, p) => (eye(c, p, LX + 6, EY, { rot: 40 }), eye(c, p, RX - 6, EY, { rot: -40 })),
    mouth: (c, p) => wavy(c, p),
  },
  dizzy: { eyes: (c, p) => (spiral(c, p, LX, EY), spiral(c, p, RX, EY)), mouth: (c, p) => wavy(c, p, 40, MY + 8, 5) },
  confused: {
    eyes: (c, p) => (eye(c, p, LX, EY, { s: 0.86 }), eye(c, p, RX, EY - 3, { s: 1.12 })),
    mouth: (c, p) => zigzag(c, p),
  },
  crazy: {
    eyes: (c, p) => (pupilEye(c, p, LX + 2, EY + 6, 15), pupilEye(c, p, RX - 2, EY - 4, 25)),
    mouth: (c, p) => grin(c, p, 96, 30, MY - 2, 5, false),
  },
  evil: {
    eyes: (c, p) => (redEye(c, p, LX, EY - 4), redEye(c, p, RX, EY - 4)),
    mouth: (c, p) => grin(c, p, 96, 30, MY - 2, 0, true),
  },
};
