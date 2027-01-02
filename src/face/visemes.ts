/**
 * Mycroft viseme codes 0-6 as mouth outlines, and the named visemes a voice may send next to them (`viseme_names`,
 * emkay-voice/emkay#503); the timeline and shape tweening (as ovos-gui-visage lib/face/visemes.dart). Shapes are in
 * a 200 x 100 box centred on (100, 50). Pure.
 */
export const REST = 4;
/** A mouth shape beyond Mycroft's seven: the yawn. Packs are told viseme 0 (wide open) for it. */
export const YAWN = 7;
export const LIP_POINTS = 9;
export const CX = 100;
export const CY = 50;

export type Point = [number, number];

export interface Shape {
  w: number;
  up: number;
  down: number;
  round: number;
  smile: number;
  /** 0..1: the tongue shows between the teeth (th). */
  tongue?: number;
  /** 0..1: the lips pushed forward, fuller (sh). */
  pout?: number;
}

export const SHAPES: Record<number, Shape> = {
  0: { w: 46, up: 5, down: 30, round: 0.6, smile: 4 }, // ae ah iy ay hh: wide open, flat top
  1: { w: 18, up: 20, down: 20, round: 0.5, smile: 0 }, // aw: small tall oval
  2: { w: 22, up: 17, down: 17, round: 0.35, smile: 0 }, // uh w r ow er: rounded O
  3: { w: 34, up: 4, down: 20, round: 0.7, smile: 3 }, // th s sh n t d l k g: half open
  4: { w: 56, up: 0, down: 0, round: 1, smile: 7 }, // b p m, pause: closed smile
  5: { w: 34, up: 11, down: 11, round: 0.4, smile: 2 }, // f v: narrow lens
  6: { w: 16, up: 14, down: 14, round: 0.5, smile: 0 }, // oy ao: tiny round
  7: { w: 30, up: 26, down: 34, round: 0.55, smile: 0 }, // not a viseme: a yawn, tall and open (YAWN)
};

/**
 * The named visemes a voice may send, each with its viseme code for packs that draw only Mycroft's seven. Where a
 * mouth looks like its code, it is drawn the same. The voice chooses the name from the sound and times it.
 */
export const NAMED: Record<string, { code: number; shape: Shape }> = {
  rest: { code: 4, shape: SHAPES[4] }, // a pause
  closed: { code: 4, shape: SHAPES[4] }, // p b m: the lips pressed together
  lip_teeth: { code: 5, shape: SHAPES[5] }, // f v: the lower lip to the upper teeth
  tongue: { code: 3, shape: { w: 38, up: 4, down: 15, round: 0.75, smile: 3, tongue: 1 } }, // θ ð: the tongue between the teeth
  pushed: { code: 3, shape: { w: 28, up: 18, down: 18, round: 0.15, smile: -1, pout: 1 } }, // ʃ ʒ: rounded, pushed forward
  teeth: { code: 3, shape: { w: 42, up: 3, down: 7, round: 0.85, smile: 5 } }, // s z: the teeth together, lips a little apart
  tongue_up: { code: 3, shape: { w: 32, up: 4, down: 14, round: 0.7, smile: 3 } }, // t d n l: the tongue tip up
  relaxed: { code: 3, shape: SHAPES[3] }, // k g h and the rest: a little open
  wide: { code: 3, shape: { w: 56, up: 8, down: 17, round: 0.9, smile: 5 } }, // i e: the lips spread
  mid: { code: 0, shape: { w: 44, up: 5, down: 24, round: 0.6, smile: 4 } }, // ɛ ə: half open
  open: { code: 0, shape: SHAPES[0] }, // a: wide open
  round: { code: 2, shape: SHAPES[2] }, // o ø: rounded
  small_round: { code: 6, shape: SHAPES[6] }, // u y w: small and round
};

/** A mouth: a viseme code (0-7) or a name from NAMED. */
export type Mouth = number | string;

/** The shape of a mouth; anything unknown is the rest shape. */
export const shapeOf = (m: Mouth): Shape => (typeof m === 'string' && m in NAMED ? NAMED[m].shape : SHAPES[m as number] ?? SHAPES[REST]);

/** The viseme code of a mouth, for packs that draw Mycroft's seven. */
export const codeOf = (m: Mouth): number => (typeof m === 'string' ? NAMED[m]?.code ?? REST : m in SHAPES ? m : REST);

function lipY(s: Shape, x: number, opening: number, sign: number): number {
  const u = Math.abs(x) / s.w;
  const bulge = Math.pow(Math.max(0, 1 - u * u), s.round);
  return CY + sign * opening * bulge - s.smile * u * u;
}

/** The closed outline of one viseme: the upper lip left to right, then the lower lip back. */
export function shapePoints(mouth: Mouth): Point[] {
  const s = shapeOf(mouth);
  const xs = Array.from({ length: LIP_POINTS }, (_, i) => -s.w * Math.cos((Math.PI * i) / (LIP_POINTS - 1)));
  const upper = xs.map((x): Point => [CX + x, lipY(s, x, s.up, -1)]);
  const lower = xs
    .slice(1, -1)
    .reverse()
    .map((x): Point => [CX + x, lipY(s, x, s.down, 1)]);
  return [...upper, ...lower];
}

/** Every mouth's outline, by code and by name. */
export const MOUTHS: Record<string, Point[]> = Object.fromEntries([
  ...Object.keys(SHAPES).map((c) => [c, shapePoints(+c)]),
  ...Object.keys(NAMED).map((n) => [n, shapePoints(n)]),
]);

export const lerpPoints = (from: Point[], to: Point[], k: number): Point[] =>
  from.map(([x, y], i) => [x + (to[i][0] - x) * k, y + (to[i][1] - y) * k]);

/** Closed Catmull-Rom spline through the points, as cubic Beziers. */
export function tracePath(ctx: CanvasRenderingContext2D | Path2D, pts: Point[]): void {
  const n = pts.length;
  const at = (i: number) => pts[(i + n) % n];
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1),
      p1 = at(i),
      p2 = at(i + 1),
      p3 = at(i + 2);
    ctx.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) / 6,
      p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6,
      p2[1] - (p3[1] - p1[1]) / 6,
      p2[0],
      p2[1],
    );
  }
  ctx.closePath();
}

/**
 * The viseme code at `t` seconds after speech start, or null after the list ends. Pairs are [code, cumulative end];
 * a code outside the set is the rest shape (audio-out.md 5.4).
 */
export function visemeAt(visemes: unknown[], t: number): number | null {
  if (t < 0) return null;
  for (const pair of visemes) {
    if (!Array.isArray(pair)) continue;
    const end = Number(pair[1]);
    if (t < end) {
      const code = parseInt(String(pair[0]), 10);
      return code in SHAPES ? code : REST;
    }
  }
  return null;
}

/**
 * The mouth at `t` seconds: the named viseme where the voice sent `viseme_names` ([name, cumulative end] pairs) and
 * this face draws that name, else the code from `visemes` at that time. Null after it ends.
 */
export function mouthAt(visemes: unknown[] | null, names: unknown[] | null, t: number): Mouth | null {
  if (t < 0) return null;
  if (names?.length) {
    for (const pair of names) {
      if (!Array.isArray(pair) || !(t < Number(pair[1]))) continue;
      const name = String(pair[0]);
      if (name in NAMED) return name;
      return visemes ? (visemeAt(visemes, t) ?? REST) : REST;
    }
    return null;
  }
  return visemes ? visemeAt(visemes, t) : null;
}

/**
 * Rough visemes for a line, for speech that comes without any (a TTS that sends only its audio, a replay): one code
 * per letter, about 70 ms each, ending on the rest shape. Every letter counts, so æ, ø and å move the mouth too.
 */
export function fakeVisemes(text: string): [string, number][] {
  const codeOf = (ch: string): string => {
    if ('aeiæäéèy'.includes(ch)) return '0';
    if ('ouøåöóü'.includes(ch)) return '2';
    if ('bpm'.includes(ch)) return '4';
    if ('fv'.includes(ch)) return '5';
    if ('w'.includes(ch)) return '1';
    return '3';
  };
  const out: [string, number][] = [];
  let t = 0;
  for (const ch of text.toLowerCase()) {
    if (!/\p{L}/u.test(ch)) {
      if (ch === ' ' || ch === ',' || ch === '.') {
        t += ch === ' ' ? 0.03 : 0.2;
        out.push(['4', +t.toFixed(3)]);
      }
      continue;
    }
    t += 0.07;
    out.push([codeOf(ch), +t.toFixed(3)]);
  }
  out.push(['4', +(t + 0.1).toFixed(3)]);
  return out;
}
