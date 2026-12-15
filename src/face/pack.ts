/**
 * Face packs. A face is a pack: a manifest (format `ovos-face/1`, see docs/FACE_PACKS.md) that names an eye style,
 * a mouth style and an optional backdrop, places them on visage's 480 x 800 frame, and gives the badge shape and the
 * colours. A data pack is the manifest alone, JSON that runs no code. A code pack is an ES module that registers new
 * styles through `PackApi` and returns its manifest. The core registers the styles the bundled packs need.
 */
import { CX, CY, Point, tracePath } from './visemes';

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
  /** Seconds since the face started; styles animate from it. */
  elapsed: number;
  compact: boolean;
  palette: Palette;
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
  face.mouth.style.paint(ctx, layout.mouth, f, face.mouth.options);
}

export const faceMoves = (face: Face, mode: Mode) => Boolean(face.eyes.style.moves?.(mode) || face.mouth.style.moves?.(mode));

// The core styles: visage's lens eyes and outline mouth, and a picture backdrop for data packs.

/** The lens eye: a grey ring with a white highlight arc on top (ring 57 and stroke 28 in a 71 slot). */
api.eyes('lens', {
  paint(ctx, eyes, f) {
    for (const slot of eyes) {
      ctx.save();
      ctx.translate(slot.x, slot.y);
      ctx.scale(f.eyeScale, f.eyeScale * f.eyeOpen);
      const radius = slot.r * (57 / 71);
      ctx.lineWidth = slot.r * (28 / 71);
      ctx.strokeStyle = f.palette.eyeDim;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = f.palette.eye;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, radius, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  },
});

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
    if (f.mode === 'listening') paintListenBars(ctx, f.elapsed, f.palette.accent);
    else {
      const lift = Number(o.lift ?? 0);
      const lips: Point[] = lift ? f.lips.map(([x, y]) => [x, y - lift * ((x - CX) / 56) ** 2]) : f.lips;
      ctx.lineWidth = Number(o.stroke ?? 24 / (178 / 112));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = f.palette.mouth;
      ctx.beginPath();
      tracePath(ctx, lips);
      ctx.stroke();
    }
    ctx.restore();
  },
  moves: (mode) => mode === 'listening',
});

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
