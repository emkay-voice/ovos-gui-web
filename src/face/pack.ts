/**
 * Face packs. A face is a pack: a manifest (format `ovos-face/1`, see docs/FACE_PACKS.md) that names an eye style,
 * a mouth style and an optional backdrop, places them on visage's 480 x 800 frame, and gives the badge shape and the
 * colours. A data pack is the manifest alone, JSON that runs no code. A code pack is an ES module that registers new
 * styles through `PackApi` and returns its manifest. The core registers the styles the bundled packs need.
 */
import { CX, CY, Point, tracePath } from './visemes';
import { SHEET, sheetTransform } from './sheet';

export const FORMAT = 'ovos-face/1';

/** Sent on `document` when a pack's file has loaded, so a resting face draws it. */
export const ASSET_LOADED = 'ovos-face-asset';

export type Mode = 'rest' | 'listening' | 'thinking' | 'speaking';

export interface Palette {
  eye: string;
  eyeDim: string;
  mouth: string;
  accent: string;
  led: string;
  matrix: string;
  matrixGlow: string;
}

/** visage's colours; a pack's `palette` overrides any of them. */
export const VISAGE_PALETTE: Palette = {
  eye: '#F5F5F5',
  eyeDim: '#6D6D6D',
  mouth: '#FFFFFF',
  accent: '#1E9BFF',
  led: '#70656A',
  matrix: '#E1F3FF',
  matrixGlow: '#ADDEFB',
};

export interface EyeSlot {
  x: number;
  y: number;
  r: number;
}

/** The viseme box (200 x 100) is scaled to `w` and centred on (x, y). */
export interface MouthSlot {
  x: number;
  y: number;
  w: number;
}

export interface Layout {
  eyes: EyeSlot[];
  mouth: MouthSlot;
}

export interface PartRef {
  style: string;
  [option: string]: unknown;
}

export interface Manifest {
  format: string;
  name: string;
  title?: string;
  /** Who made it and under which licence, shown in pickers. */
  author?: string;
  license?: string;
  eyes: string | PartRef;
  mouth: string | PartRef;
  backdrop?: PartRef;
  layout: { full: Layout; compact?: Layout };
  /** The frame rows and columns the full face covers; the display fits this box without stretching. */
  box?: { x: number; y: number; w: number; h: number };
  /** The small face: a disc, or a rounded square of half-side `radius`, around `centre`. */
  badge?: { shape: 'circle' | 'rounded'; centre?: [number, number]; radius: number; corner?: number };
  palette?: Partial<Palette>;
}

export interface FaceFrame {
  mode: Mode;
  eyeOpen: number;
  eyeScale: number;
  lips: Point[];
  viseme: number;
  /**
   * The face's finer mouth (visemes.ts NAMED: wide, pushed, tongue …) where the voice sent its sounds
   * (emkay-voice/emkay#503), else the viseme code as text. `viseme` is always its Mycroft code, for packs that draw
   * the seven.
   */
  mouth?: string;
  /** 0..1: the tongue between the teeth (th), tweened; 0 or left out otherwise. */
  tongue?: number;
  /** 0..1: the lips pushed forward (sh), tweened; 0 or left out otherwise. */
  pout?: number;
  /** Seconds since the face started; styles animate from it. */
  elapsed: number;
  compact: boolean;
  palette: Palette;
  /** Expressive eyes (a style option): 0 open, 1 closed, an eyelid sliding down over a round eye. */
  lid: number;
  /** Where the eyes look, in eye radii (x right, y down); thinking looks up and aside. */
  look: [number, number];
  /** The highlight's angle while it spins round the ring (waiting), or null. */
  glint: number | null;
  /** 0..1: happy, closed ^^ eyes and a deeper smile. */
  happy: number;
  /** 0..1: the smile turns flat, then down (sad); 0 when a frame leaves it out. */
  frown?: number;
  /** A face from the expressions sheet (laughing, proud …), drawn by expressive eyes; null or left out otherwise. */
  sheet?: string | null;
  /** Fast asleep: the eyes closed (lid 1) and, where the mouth is, a slow Zzz. */
  asleep?: boolean;
}

export interface EyeStyle {
  paint(ctx: CanvasRenderingContext2D, eyes: EyeSlot[], f: FaceFrame, options: PartRef): void;
  /** True when the style moves on its own in this mode, so the face keeps drawing. */
  moves?(mode: Mode): boolean;
}

export interface MouthStyle {
  paint(ctx: CanvasRenderingContext2D, mouth: MouthSlot, f: FaceFrame, options: PartRef): void;
  moves?(mode: Mode): boolean;
}

export interface Backdrop {
  /** Paints behind the face, in frame coordinates; `baseUrl` resolves the pack's own files. */
  paint(ctx: CanvasRenderingContext2D, f: FaceFrame, options: PartRef, baseUrl: string): void;
}

export interface PackApi {
  eyes(name: string, style: EyeStyle): void;
  mouth(name: string, style: MouthStyle): void;
  backdrop(name: string, backdrop: Backdrop): void;
  /** Shared helpers for styles: the viseme box and its spline. */
  visemes: { CX: number; CY: number; tracePath: typeof tracePath };
}

/** A code pack's default export. */
export interface CodePack {
  manifest: Manifest;
  register(api: PackApi): void;
}

const eyeStyles = new Map<string, EyeStyle>();
const mouthStyles = new Map<string, MouthStyle>();
const backdrops = new Map<string, Backdrop>();

export const api: PackApi = {
  eyes: (name, style) => void eyeStyles.set(name, style),
  mouth: (name, style) => void mouthStyles.set(name, style),
  backdrop: (name, b) => void backdrops.set(name, b),
  visemes: { CX, CY, tracePath },
};

/** The style names registered so far (the core's, and any code pack's). */
export const styleNames = () => ({ eyes: [...eyeStyles.keys()], mouth: [...mouthStyles.keys()] });

const ref = (part: string | PartRef): PartRef => (typeof part === 'string' ? { style: part } : part);

/** A manifest checked and joined with its styles, ready to paint. */
export interface Face {
  manifest: Manifest;
  eyes: { style: EyeStyle; options: PartRef };
  mouth: { style: MouthStyle; options: PartRef };
  backdrop?: { style: Backdrop; options: PartRef };
  layout: { full: Layout; compact: Layout };
  box: { x: number; y: number; w: number; h: number };
  badge: { shape: 'circle' | 'rounded'; centre: [number, number]; radius: number; corner: number };
  palette: Palette;
  baseUrl: string;
}

export class PackError extends Error {}

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

function checkLayout(l: unknown, where: string): Layout {
  const layout = l as Layout;
  if (!layout || !Array.isArray(layout.eyes) || layout.eyes.length < 1 || !layout.mouth) throw new PackError(`${where} needs eyes and a mouth`);
  for (const e of layout.eyes) if (!num(e?.x) || !num(e?.y) || !num(e?.r)) throw new PackError(`${where}: an eye needs x, y and r`);
  if (!num(layout.mouth.x) || !num(layout.mouth.y) || !num(layout.mouth.w)) throw new PackError(`${where}: the mouth needs x, y and w`);
  return layout;
}

/** Checks a manifest and finds its styles; throws `PackError` on anything it cannot paint. */
export function resolve(manifest: Manifest, baseUrl = ''): Face {
  if (manifest?.format !== FORMAT) throw new PackError(`format must be ${FORMAT}`);
  if (typeof manifest.name !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(manifest.name)) throw new PackError('name must be lower case letters, digits, - or _');
  const eyes = ref(manifest.eyes),
    mouth = ref(manifest.mouth);
  const eyeStyle = eyeStyles.get(eyes.style);
  const mouthStyle = mouthStyles.get(mouth.style);
  if (!eyeStyle) throw new PackError(`no eye style ${eyes.style}`);
  if (!mouthStyle) throw new PackError(`no mouth style ${mouth.style}`);
  let backdrop: Face['backdrop'];
  if (manifest.backdrop) {
    const b = backdrops.get(manifest.backdrop.style);
    if (!b) throw new PackError(`no backdrop ${manifest.backdrop.style}`);
    backdrop = { style: b, options: manifest.backdrop };
  }
  const full = checkLayout(manifest.layout?.full, 'layout.full');
  const compact = manifest.layout.compact ? checkLayout(manifest.layout.compact, 'layout.compact') : full;
  const badge = manifest.badge ?? { shape: 'circle', radius: 363 };
  if (badge.shape !== 'circle' && badge.shape !== 'rounded') throw new PackError('badge.shape must be circle or rounded');
  return {
    manifest,
    eyes: { style: eyeStyle, options: eyes },
    mouth: { style: mouthStyle, options: mouth },
    backdrop,
    layout: { full, compact },
    box: manifest.box ?? { x: 0, y: 75, w: 480, h: 470 },
    badge: { shape: badge.shape, centre: badge.centre ?? [240, 310], radius: badge.radius, corner: badge.shape === 'rounded' ? (badge.corner ?? 0) : badge.radius },
    palette: { ...VISAGE_PALETTE, ...manifest.palette },
    baseUrl,
  };
}

/** The badge outline in frame coordinates. */
export function badgePath(face: Face): Path2D {
  const p = new Path2D();
  const { centre, radius, corner } = face.badge;
  p.roundRect(centre[0] - radius, centre[1] - radius, 2 * radius, 2 * radius, corner);
  return p;
}

export function paintFace(ctx: CanvasRenderingContext2D, face: Face, f: FaceFrame): void {
  const layout = f.compact ? face.layout.compact : face.layout.full;
  if (face.backdrop && !f.compact) face.backdrop.style.paint(ctx, f, face.backdrop.options, face.baseUrl);
  face.eyes.style.paint(ctx, layout.eyes, f, face.eyes.options);
  if (f.asleep) paintZzz(ctx, layout.mouth, f);
  else face.mouth.style.paint(ctx, layout.mouth, f, face.mouth.options);
}

/** Three Z's rising from where the mouth is, small to big, fading in and out on a slow cycle (asleep). */
export function paintZzz(ctx: CanvasRenderingContext2D, mouth: MouthSlot, f: FaceFrame): void {
  const size = mouth.w * 0.16;
  ctx.save();
  ctx.fillStyle = f.palette.mouth;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 3; i++) {
    const t = (f.elapsed / 3.6 + i / 3) % 1; // each Z rises and fades over 3.6 s, a third apart
    const s = size * (0.7 + 0.5 * t);
    ctx.globalAlpha = Math.sin(Math.PI * t);
    ctx.font = `700 ${s}px system-ui, sans-serif`;
    ctx.fillText('Z', mouth.x - mouth.w * 0.12 + mouth.w * 0.32 * t, mouth.y + size * 0.4 - size * 2.2 * t);
  }
  ctx.restore();
}

export const faceMoves = (face: Face, mode: Mode) => Boolean(face.eyes.style.moves?.(mode) || face.mouth.style.moves?.(mode));

// The core styles: visage's lens eyes and outline mouth, and a picture backdrop for data packs.

/**
 * The lens eye: a grey ring with a white highlight arc on top (ring 57 and stroke 28 in a 71 slot). With the option
 * `expressive` the eye keeps its round shape: it blinks with a lid, looks up while thinking, lets the highlight
 * spin round while waiting, and closes to ^^ when happy; without it, it squashes as visage's does.
 */
api.eyes('lens', {
  paint(ctx, eyes, f, o) {
    const expressive = o.expressive === true;
    const sheet = expressive && f.sheet ? SHEET[f.sheet] : undefined;
    if (sheet) {
      ctx.save();
      if (sheetTransform(ctx, eyes)) {
        sheet.eyes(ctx, f.palette);
        if (sheetMouth(f)) {
          sheet.mouth?.(ctx, f.palette);
          sheet.props?.(ctx, f.palette);
        }
        ctx.restore();
        return;
      }
      ctx.restore();
    }
    for (const slot of eyes) {
      const radius = slot.r * (57 / 71);
      const lw = slot.r * (28 / 71);
      ctx.save();
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      if (!expressive) {
        ctx.translate(slot.x, slot.y);
        ctx.scale(f.eyeScale, f.eyeScale * f.eyeOpen);
        ring(ctx, radius, f, Math.PI, Math.PI);
        ctx.restore();
        continue;
      }
      ctx.translate(slot.x + f.look[0] * slot.r, slot.y + f.look[1] * slot.r);
      ctx.scale(f.eyeScale, f.eyeScale);
      if (f.happy < 1) {
        ctx.globalAlpha = 1 - f.happy;
        // The lid: everything above it is hidden, and its edge is a white line across the eye.
        const top = -radius - lw;
        const lidY = top + f.lid * (radius * 1.3 + lw);
        if (f.lid > 0.02) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(-radius - lw, lidY, 2 * (radius + lw), 2 * (radius + lw));
          ctx.clip();
        }
        // Under a lid the white lid edge is the highlight.
        if (f.lid > 0.15) ring(ctx, radius, f, 0, 0);
        else if (f.glint === null) ring(ctx, radius, f, Math.PI, Math.PI);
        else ring(ctx, radius, f, f.glint, Math.PI / 2);
        if (f.lid > 0.02) {
          ctx.restore();
          const outer = radius + lw / 2;
          const half = Math.sqrt(Math.max(0, outer * outer - lidY * lidY)) - lw / 2;
          if (half > 0) {
            ctx.strokeStyle = f.palette.eye;
            ctx.beginPath();
            ctx.moveTo(-half, lidY);
            ctx.lineTo(half, lidY);
            ctx.stroke();
          }
        }
      }
      if (f.happy > 0) {
        // ^^: the upper half of the ring, lowered a little.
        ctx.globalAlpha = f.happy;
        ctx.strokeStyle = f.palette.eye;
        ctx.beginPath();
        ctx.arc(0, radius * 0.35, radius, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
      }
      ctx.restore();
    }
  },
  moves: () => false,
});

/** True when a sheet face draws the mouth too: not while speaking or listening, which keep their own mouth. */
export const sheetMouth = (f: FaceFrame) => Boolean(f.sheet && SHEET[f.sheet]?.mouth && f.mode !== 'speaking' && f.mode !== 'listening');

/** A grey ring and a white highlight arc of `sweep` radians starting at `from`. */
function ring(ctx: CanvasRenderingContext2D, radius: number, f: FaceFrame, from: number, sweep: number): void {
  ctx.strokeStyle = f.palette.eyeDim;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  if (!sweep) return;
  ctx.strokeStyle = f.palette.eye;
  ctx.beginPath();
  ctx.arc(0, 0, radius, from, from + sweep);
  ctx.stroke();
}

/** Seven accent bars where the mouth is, each breathing between 0.4 and 1.6 of its height on a 0.9 s cycle. */
export function paintListenBars(ctx: CanvasRenderingContext2D, elapsed: number, accent: string): void {
  ctx.fillStyle = accent;
  for (let i = 0; i < 7; i++) {
    const delay = i % 3 === 0 ? 0.6 : i % 2 === 0 ? 0.3 : 0;
    const h = 24 * (1 + 0.6 * -Math.cos(((elapsed + delay) / 0.9) * 2 * Math.PI));
    ctx.beginPath();
    ctx.roundRect(64 + i * 12 - 3, CY - h / 2, 6, h, 3);
    ctx.fill();
  }
}

/**
 * The outline mouth: the tweened viseme outline, round capped; listening is the accent bars. Options: `stroke` (in
 * viseme box units, visage's 15.1 by default) and `lift`, extra corner lift that grows with the distance from the
 * centre (13 gives the Emkay icon's deeper smile).
 */
api.mouth('outline', {
  paint(ctx, slot, f, o) {
    const scale = slot.w / 200;
    ctx.save();
    ctx.translate(slot.x - CX * scale, slot.y - CY * scale);
    ctx.scale(scale, scale);
    if (sheetMouth(f)) {
      // the sheet face drew it with the eyes
    } else if (f.mode === 'listening') paintListenBars(ctx, f.elapsed, f.palette.accent);
    else {
      const smile = Number(o.lift ?? 0) + (f.mode === 'speaking' ? 0 : 12 * f.happy);
      // a frown takes the smile away and then bends the corners down
      const frown = f.mode === 'speaking' ? 0 : f.frown ?? 0;
      const lift = smile * (1 - Math.min(1, frown * 2)) - 26 * Math.max(0, frown * 2 - 1);
      const lips: Point[] = lift ? f.lips.map(([x, y]) => [x, y - lift * ((x - CX) / 56) ** 2]) : f.lips;
      const stroke = Number(o.stroke ?? 24 / (178 / 112));
      // pushed forward (sh): fuller lips
      ctx.lineWidth = stroke * (1 + 0.2 * (f.pout ?? 0));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = f.palette.mouth;
      ctx.beginPath();
      tracePath(ctx, lips);
      ctx.stroke();
      if ((f.tongue ?? 0) > 0.02) paintTongue(ctx, lips, stroke, f);
    }
    ctx.restore();
  },
  moves: (mode) => mode === 'listening',
});

/**
 * The tongue between the teeth (th): a round tip from the middle of the upper lip, over the lower one, in the mouth's
 * colour with a dark line where it meets the lip, so it reads large and in the badge.
 */
export function paintTongue(ctx: CanvasRenderingContext2D, lips: Point[], stroke: number, f: FaceFrame): void {
  const k = Math.min(1, f.tongue ?? 0);
  const top = lips[Math.floor(lips.length / 4)]?.[1] ?? CY; // the upper lip near the middle
  const rx = 17 * k + 4,
    ry = (10 + stroke * 0.45) * k;
  const cy = top + stroke * 0.5 + ry * 0.55;
  ctx.save();
  ctx.globalAlpha = Math.min(1, k * 1.4);
  ctx.fillStyle = f.palette.mouth;
  ctx.beginPath();
  ctx.ellipse(CX, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.lineWidth = stroke * 0.22;
  ctx.beginPath();
  ctx.moveTo(CX, cy - ry * 0.15);
  ctx.lineTo(CX, cy + ry * 0.55);
  ctx.stroke();
  ctx.restore();
}

/** A picture behind the face: `image` (relative to the pack), placed at x, y, w, h on the frame. */
const pictures = new Map<string, HTMLImageElement>();
api.backdrop('image', {
  paint(ctx, _f, o, baseUrl) {
    const src = new URL(String(o.image), baseUrl || location.href).href;
    let img = pictures.get(src);
    if (!img) {
      img = new Image();
      img.onload = () => document.dispatchEvent(new Event(ASSET_LOADED));
      img.src = src;
      pictures.set(src, img);
    }
    if (img.complete && img.naturalWidth) ctx.drawImage(img, Number(o.x ?? 0), Number(o.y ?? 0), Number(o.w ?? 480), Number(o.h ?? 800));
  },
});
