/**
 * The face on a canvas, painted by a face pack: owns mode, blink, widen and viseme timing, tweens mouth and eyes, and paints full size or as
 * the badge. Under reduced motion it draws still frames: eyes open, no blink or tween, and while speaking the mouth
 * still switches viseme shapes (as ovos-gui-visage lib/face/face.dart). The animation runs only while the face is
 * on screen and the page is visible.
 */
import { ASSET_LOADED, Face, FaceFrame, Mode, badgePath, faceMoves, paintFace } from './pack';
import { MOUTHS, Mouth, Point, REST, Span, YAWN, codeOf, lerpPoints, mouthAt, shapeOf, soundTimeline } from './visemes';
import { SHEET } from './sheet';

const EASE_MS = 45;
const EYE_EASE_MS = 120;
const LID_EASE_MS = 75;
const HAPPY_EASE_MS = 160;
const BLINK_MIN = 6000;
const BLINK_MAX = 12000;
const BLINK_FOR = 240;
const WIDEN_FOR = 600;
const CLOSED_EYE = 0.08;
const THINKING_EYE = 0.62;
const WIDE_EYE = 1.18;
const SURPRISED_FOR = 1000;
const HAPPY_FOR = 1800;
/** Thinking longer than this turns from looking up to the spinning highlight: waiting. */
const WAITING_AFTER = 2500;
const GLINT_TURN = 1.4;
const LOOK_UP: [number, number] = [-0.22, -0.32];
const SLEEPY_LID = 0.85;
/** How long a pose (a look, sad, shy …) holds when the skill gives no seconds. */
const POSE_FOR = 2500;
const POSE_MAX = 30000;
/** How long a drawn sheet face (laughing, proud …) holds without seconds. */
const SHEET_FOR = 3000;

/** A held look and lid: what the expressions beyond blink/surprised/happy/sleepy are made of. */
interface Pose {
  look?: [number, number];
  lid?: number;
  /** 0..1: the smile turns flat (0.5) or down (1). */
  frown?: number;
  /** A viseme the mouth holds (a yawn opens it). */
  mouth?: number;
  /** How slowly the eyes move there, ms (a lazy glance while waiting). */
  ease?: number;
}

/** The poses the face draws itself (expressive eyes; other packs keep their eyes still). */
export const POSES: Record<string, Pose> = {
  'look-left': { look: [-0.4, 0] },
  'look-right': { look: [0.4, 0] },
  'look-up': { look: [0, -0.4] },
  'look-down': { look: [0, 0.35] },
  thinking: { look: LOOK_UP },
  sad: { look: [0, 0.3], lid: 0.45, frown: 1 },
  shy: { look: [0.25, 0.35], lid: 0.3 },
  skeptical: { look: [0.35, -0.1], lid: 0.4, frown: 0.5 },
  yawning: { lid: 0.7, mouth: YAWN, look: [0, -0.12], ease: 420 },
  tired: { lid: 0.42, look: [0, 0.12], ease: 900 },
  // while the face waits: small, slow glances (the idle life below)
  'glance-left': { look: [-0.26, 0.03], ease: 300 },
  'glance-right': { look: [0.26, 0.03], ease: 300 },
  'glance-up': { look: [0.08, -0.24], ease: 340 },
  'glance-down': { look: [-0.05, 0.22], ease: 340 },
};

/**
 * The face's life while it waits with nothing to do: after a little while it glances about now and then, blinks
 * twice, and the longer it waits the more it yawns and gets tired eyes. A gesture every IDLE_EVERY ms or so.
 */
const IDLE_AFTER = 15000;
const IDLE_EVERY: [number, number] = [6000, 15000];
const YAWNS_AFTER = 90000;
const TIRED_AFTER = 300000;
export type IdleGesture = 'glance-left' | 'glance-right' | 'glance-up' | 'glance-down' | 'double-blink' | 'yawning' | 'tired';

/** Which gesture, from how long the face has waited and a random number 0..1. Pure. */
export function idleGesture(waited: number, r: number): IdleGesture | null {
  if (waited < IDLE_AFTER) return null;
  const tiredness = waited >= TIRED_AFTER ? 2 : waited >= YAWNS_AFTER ? 1 : 0;
  const table: [IdleGesture, number][] = [
    ['glance-left', 0.22],
    ['glance-right', 0.22],
    ['glance-up', 0.12],
    ['glance-down', 0.12],
    ['double-blink', 0.16],
    ['yawning', [0, 0.1, 0.16][tiredness]],
    ['tired', [0, 0.04, 0.2][tiredness]],
  ];
  const total = table.reduce((s, [, w]) => s + w, 0);
  let x = r * total;
  for (const [g, w] of table) if ((x -= w) < 0) return g;
  return 'glance-left';
}
const IDLE_HOLD: Record<IdleGesture, [number, number]> = {
  'glance-left': [1200, 2600],
  'glance-right': [1200, 2600],
  'glance-up': [1000, 2000],
  'glance-down': [1200, 2400],
  'double-blink': [0, 0],
  yawning: [2200, 2800],
  tired: [5000, 9000],
};

/**
 * Every name on the expressions sheet (emkay-voice/design, faces/) that the face does not draw itself, and the one
 * it draws instead – the sheet's own fallbacks, followed until one is drawn. A skill can use any name on the sheet
 * today, and gets the real face when it is drawn.
 */
export const FALLBACKS: Record<string, string> = {
  neutral: 'rest',
  proud: 'happy',
  laughing: 'happy',
  singing: 'happy',
  loving: 'happy',
  almost: 'thinking',
  pondering: 'thinking',
  working: 'waiting',
  panting: 'working',
  dizzy: 'cross-eyed',
  'cross-eyed': 'surprised',
  crazy: 'dizzy',
  'eye-roll': 'look-up',
  wink: 'blink',
  confused: 'skeptical',
  evil: 'skeptical',
};
const BADGE_FILL = 'rgba(20, 27, 36, 0.92)';

const ease = (dt: number, ms: number) => 1 - Math.exp(-dt / ms);

export class FaceController {
  mode: Mode = 'rest';
  sleeping = false;
  /** Drowsy now: asleep for the host, or 'sleepy' for a while. */
  get drowsy(): boolean {
    return this.sleeping || this.now() < this.sleepyUntil;
  }
  /** The room is dark: resting, the face sleeps fast (eyes shut, Zzz) until it is spoken to or it is light. */
  dark = false;
  /** When the face last began to rest (setMode), for its idle life. */
  restSince: number;
  private blinkUntil = 0;
  private wideUntil = 0;
  private happyUntil = 0;
  /** 'sleepy' with seconds: drowsy until then, and awake again after (sleeping stays for the host's own sleep). */
  private sleepyUntil = 0;
  /** 'waiting' with seconds: the spinning highlight until then. */
  private waitingUntil = 0;
  private thinkingSince = 0;
  private pose: Pose | null = null;
  private poseUntil = 0;
  private sheet: string | null = null;
  private sheetUntil = 0;
  private visemes: unknown[] | null = null;
  /** The face's own mouths from the sounds sent next to the codes (emkay-voice/emkay#503), or null. */
  private sounds: Span[] | null = null;
  private anchor = 0;
  /** Called when a target changes, so a sleeping view wakes up and draws. */
  changed: () => void = () => {};
  constructor(public now: () => number = () => performance.now()) {
    this.restSince = this.now();
  }

  setMode(mode: Mode): void {
    if (mode !== this.mode) this.restSince = this.now();
    if (mode === 'thinking' && this.mode !== 'thinking') this.thinkingSince = this.now();
    this.mode = mode;
    if (mode !== 'speaking') this.visemes = this.sounds = null;
    this.changed();
  }

  /**
   * The mouths of the line now spoken: Mycroft's codes, or where the voice sends its sounds too (IPA, `phonemes`),
   * this face's own mouths for them, in its own timing.
   */
  playVisemes(visemes: unknown[] | null, phonemes: unknown[] | null = null): void {
    this.visemes = visemes;
    const sounds = Array.isArray(phonemes) ? soundTimeline(phonemes) : [];
    this.sounds = sounds.length ? sounds : null;
    this.anchor = this.now();
    this.changed();
  }

  blink(ms = BLINK_FOR): void {
    this.blinkUntil = this.now() + ms;
    this.changed();
  }

  widen(ms = WIDEN_FOR): void {
    this.wideUntil = this.now() + ms;
    this.changed();
  }

  /**
   * The expressions a skill can ask for, held for `seconds` where that makes sense; a name on the sheet the face does
   * not draw falls back to one it does (FALLBACKS). Returns the name drawn, or false for a name the face does not know.
   */
  express(name: string, seconds?: number): string | false {
    const asked = name;
    const now0 = this.now();
    const hold0 = typeof seconds === 'number' && seconds > 0 ? Math.min(seconds * 1000, POSE_MAX) : 0;
    if (name !== 'blink') this.sheet = null;
    if (name in SHEET) {
      // drawn from the sheet where the face can (expressive eyes); the fallback below is for every other face
      this.sheet = name;
      this.sheetUntil = now0 + (hold0 || SHEET_FOR);
    }
    for (let hops = 0; hops < 5 && !this.draws(name); hops++) {
      if (!(name in FALLBACKS)) return this.sheet ? asked : false;
      name = FALLBACKS[name];
    }
    const now = this.now();
    const hold = typeof seconds === 'number' && seconds > 0 ? Math.min(seconds * 1000, POSE_MAX) : 0;
    if (name === 'rest') {
      this.pose = null;
      this.happyUntil = this.wideUntil = this.sleepyUntil = this.waitingUntil = 0;
      this.sleeping = false;
    } else if (name === 'blink') this.blink();
    else if (name === 'surprised') this.widen(hold || SURPRISED_FOR);
    else if (name === 'waiting') {
      // waiting from the start: the highlight spins round the eyes at once – for its seconds, or until thinking ends
      if (hold) this.waitingUntil = now + hold;
      else {
        this.mode = 'thinking';
        this.thinkingSince = now - WAITING_AFTER;
      }
    } else if (name === 'sleepy') {
      if (hold) this.sleepyUntil = now + hold;
      else this.sleeping = true;
    }
    else if (name === 'happy') this.happyUntil = now + (hold || HAPPY_FOR);
    else {
      this.pose = POSES[name];
      this.poseUntil = now + (hold || POSE_FOR);
    }
    this.changed();
    return this.sheet ? asked : name;
  }

  /**
   * One gesture of the idle life, if the face is resting with nothing else on it; `r` is a random number. Returns
   * the gesture made (the view blinks a second time for 'double-blink'), or null.
   */
  idle(r = Math.random(), r2 = Math.random()): IdleGesture | null {
    const now = this.now();
    if (this.mode !== 'rest' || this.drowsy || this.dark || this.endsAt() !== Infinity) return null;
    const g = idleGesture(now - this.restSince, r);
    if (!g) return null;
    if (g === 'double-blink') this.blink();
    else {
      const [lo, hi] = IDLE_HOLD[g];
      this.pose = POSES[g];
      this.poseUntil = now + lo + r2 * (hi - lo);
    }
    this.changed();
    return g;
  }

  /** How fast the eyes move to where they look now, ms. */
  get lookEase(): number {
    return this.posed?.ease ?? EYE_EASE_MS;
  }

  /** The sheet face being held (laughing, proud …), or null. */
  get sheetFace(): string | null {
    return this.sheet && this.now() < this.sheetUntil ? this.sheet : null;
  }

  private draws(name: string): boolean {
    return name in POSES || ['rest', 'blink', 'surprised', 'waiting', 'sleepy', 'happy'].includes(name);
  }

  /** When the next held expression ends (so a resting face wakes to let it go), or Infinity. */
  endsAt(): number {
    const now = this.now();
    const ends = [this.happyUntil, this.wideUntil, this.poseUntil, this.blinkUntil, this.sheetUntil, this.sleepyUntil, this.waitingUntil].filter((t) => t > now);
    return ends.length ? Math.min(...ends) : Infinity;
  }

  private get posed(): Pose | null {
    return this.pose && this.now() < this.poseUntil ? this.pose : null;
  }

  /** The mouth to show now: a code (0-7) or a finer one by name. */
  targetMouth(): Mouth {
    if (this.mode !== 'speaking') return this.posed?.mouth ?? REST;
    if (!this.visemes && !this.sounds) return REST;
    return mouthAt(this.visemes, this.sounds, (this.now() - this.anchor) / 1000) ?? REST;
  }

  /** The viseme code to show now (0-7): the finer mouth's code for packs that draw Mycroft's seven. */
  targetCode(): number {
    return codeOf(this.targetMouth());
  }

  /** Fast asleep: dark (or OVOS asleep) and resting, nothing else held. */
  get asleep(): boolean {
    return (this.dark || this.drowsy) && this.mode === 'rest' && !this.posed && !this.sheetFace && this.now() >= this.happyUntil;
  }

  get targetEyeOpen(): number {
    if (this.now() < this.blinkUntil || this.drowsy || this.asleep) return CLOSED_EYE;
    return this.mode === 'thinking' ? THINKING_EYE : 1;
  }

  /** Expressive eyes: the lid closes to blink and droops when sleeping. */
  get targetLid(): number {
    if (this.now() < this.blinkUntil || this.asleep) return 1;
    return Math.max(this.drowsy ? SLEEPY_LID : 0, this.posed?.lid ?? 0);
  }

  /** True once thinking has gone on long enough to count as waiting. */
  get waiting(): boolean {
    return (this.mode === 'thinking' && this.now() - this.thinkingSince >= WAITING_AFTER) || this.now() < this.waitingUntil;
  }

  get targetLook(): [number, number] {
    const posed = this.posed?.look;
    if (posed && this.mode !== 'speaking') return posed;
    return this.mode === 'thinking' && !this.waiting ? LOOK_UP : [0, 0];
  }

  get targetFrown(): number {
    return this.mode === 'speaking' ? 0 : this.posed?.frown ?? 0;
  }

  get targetHappy(): number {
    return this.now() < this.happyUntil ? 1 : 0;
  }

  get targetEyeScale(): number {
    return this.now() < this.wideUntil ? WIDE_EYE : 1;
  }
}

export class FaceView {
  private lips: Point[] = MOUTHS[REST];
  private tongue = 0;
  private pout = 0;
  private eyeOpen = 1;
  private eyeScale = 1;
  private lid = 0;
  private look: [number, number] = [0, 0];
  private happy = 0;
  private frown = 0;
  private last = 0;
  private start = performance.now();
  private nextBlink = 0;
  private nextIdle = 0;
  private raf = 0;
  /** The idle life (glances, yawns); a host can turn it off. */
  idleLife = true;
  compact = false;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly controller: FaceController,
    public face: Face,
  ) {
    this.ctx = canvas.getContext('2d')!;
    controller.changed = () => this.sync();
    this.scheduleBlink(performance.now());
    this.scheduleIdle(performance.now());
    new ResizeObserver(() => this.resize()).observe(canvas);
    document.addEventListener('visibilitychange', () => this.sync());
    document.addEventListener(ASSET_LOADED, () => this.draw());
    this.motion.addEventListener('change', () => this.sync());
    this.resize();
  }

  /** Still frames whatever the device says: a slow device (a host's `motion: 'cut'`, Emkay Light). */
  forceStill = false;

  get still(): boolean {
    return this.forceStill || this.motion.matches;
  }

  /** Runs the animation while the canvas shows and the page is visible; under reduced motion only while speaking. */
  sync(): void {
    const run = !document.hidden && (!this.still || this.controller.mode === 'speaking');
    if (run && !this.raf) {
      clearTimeout(this.wake);
      this.last = performance.now();
      this.raf = requestAnimationFrame((t) => this.tick(t));
    } else if (!run && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.draw();
    } else if (!run) this.draw();
  }

  private scheduleBlink(now: number): void {
    this.nextBlink = now + BLINK_MIN + Math.random() * (BLINK_MAX - BLINK_MIN);
  }

  private scheduleIdle(now: number): void {
    this.nextIdle = now + IDLE_EVERY[0] + Math.random() * (IDLE_EVERY[1] - IDLE_EVERY[0]);
  }

  private tick(now: number): void {
    this.raf = 0;
    const dt = now - this.last;
    this.last = now;
    const c = this.controller;
    if (!this.still) {
      if (now >= this.nextBlink) {
        c.blink();
        this.scheduleBlink(now);
      }
      if (now >= this.nextIdle) {
        // a double blink: the second follows when the first has opened
        if (this.idleLife && c.idle() === 'double-blink') this.nextBlink = now + BLINK_FOR + 160;
        this.scheduleIdle(now);
      }
      const mouth = c.targetMouth();
      const k0 = ease(dt, EASE_MS);
      this.lips = lerpPoints(this.lips, MOUTHS[mouth], k0);
      this.tongue += ((shapeOf(mouth).tongue ?? 0) - this.tongue) * k0;
      this.pout += ((shapeOf(mouth).pout ?? 0) - this.pout) * k0;
      this.eyeOpen += (c.targetEyeOpen - this.eyeOpen) * ease(dt, EYE_EASE_MS);
      this.eyeScale += (c.targetEyeScale - this.eyeScale) * ease(dt, EYE_EASE_MS);
      const k = ease(dt, c.lookEase);
      this.lid += (c.targetLid - this.lid) * ease(dt, LID_EASE_MS);
      const [tx, ty] = c.targetLook;
      this.look = [this.look[0] + (tx - this.look[0]) * k, this.look[1] + (ty - this.look[1]) * k];
      this.happy += (c.targetHappy - this.happy) * ease(dt, HAPPY_EASE_MS);
      this.frown += (c.targetFrown - this.frown) * ease(dt, HAPPY_EASE_MS);
    }
    this.draw();
    if (this.settled()) this.sleepUntilBlink(now);
    else this.sync();
  }

  private wake?: ReturnType<typeof setTimeout>;
  private lastSheet: string | null = null;

  /** The sheet face to draw: only on expressive eyes, which know how (others show the fallback). */
  private sheetFor(): string | null {
    return this.face.eyes.options.expressive === true ? this.controller.sheetFace : null;
  }

  /** At rest with nothing moving there is nothing to draw until the next blink, so the face sleeps till then. */
  private settled(): boolean {
    const c = this.controller;
    if (c.mode === 'speaking' || faceMoves(this.face, c.mode)) return false;
    // Thinking keeps drawing: it turns into waiting, and waiting spins the highlight.
    if (c.mode === 'thinking') return false;
    const [tx, ty] = c.targetLook;
    const target = MOUTHS[c.targetMouth()];
    const near = (a: number, b: number) => Math.abs(a - b) < 0.002;
    if (this.sheetFor() !== this.lastSheet) return false;
    return (
      near(this.eyeOpen, c.targetEyeOpen) &&
      near(this.eyeScale, c.targetEyeScale) &&
      near(this.lid, c.targetLid) &&
      near(this.happy, c.targetHappy) &&
      near(this.frown, c.targetFrown) &&
      near(this.look[0], tx) &&
      near(this.look[1], ty) &&
      this.lips.every(([x, y], i) => Math.abs(x - target[i][0]) < 0.05 && Math.abs(y - target[i][1]) < 0.05)
    );
  }

  private sleepUntilBlink(now: number): void {
    clearTimeout(this.wake);
    // asleep, the Zzz rises slowly: a frame every 80 ms is plenty
    const at = this.controller.asleep ? now + 80 : Math.min(this.nextBlink, this.idleLife ? this.nextIdle : Infinity, this.controller.endsAt());
    this.wake = setTimeout(() => this.sync(), Math.max(16, at - now));
  }

  private frame(): FaceFrame {
    const c = this.controller;
    const mouth = c.targetMouth();
    const code = codeOf(mouth);
    // packs know Mycroft's seven; the yawn is drawn from the outline (lips) and told as wide open
    const viseme = code === YAWN ? 0 : code;
    const common = { mode: c.mode, viseme, mouth: String(mouth), compact: this.compact, palette: this.face.palette };
    this.lastSheet = this.sheetFor();
    const elapsed = (performance.now() - this.start) / 1000;
    if (this.still)
      return { ...common, eyeOpen: c.targetEyeOpen, eyeScale: 1, lips: MOUTHS[mouth], tongue: shapeOf(mouth).tongue ?? 0, pout: shapeOf(mouth).pout ?? 0, elapsed: 0, lid: c.asleep ? 1 : c.drowsy ? SLEEPY_LID : 0, look: c.targetLook, glint: null, happy: c.targetHappy, frown: c.targetFrown, sheet: this.sheetFor(), asleep: c.asleep };
    const glint = c.waiting ? -Math.PI / 2 + ((elapsed / GLINT_TURN) % 1) * Math.PI * 2 : null;
    return { ...common, eyeOpen: this.eyeOpen, eyeScale: this.eyeScale, lips: this.lips, tongue: this.tongue, pout: this.pout, elapsed, lid: this.lid, look: this.look, glint, happy: this.happy, frown: this.frown, sheet: this.sheetFor(), asleep: c.asleep && this.lid > 0.9 };
  }

  private resize(): void {
    const dpr = devicePixelRatio || 1;
    // the layout size, not the drawn one: a face gliding to its place is scaled by a transform, and stays sharp
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
    this.draw();
  }

  /** Fits the face box (or the badge) into the canvas without stretching, centred. */
  draw(): void {
    const { ctx, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (this.compact) {
      const { centre, radius } = this.face.badge;
      const k = Math.min(canvas.width, canvas.height) / (2 * radius);
      ctx.setTransform(k, 0, 0, k, canvas.width / 2 - centre[0] * k, canvas.height / 2 - centre[1] * k);
      ctx.fillStyle = BADGE_FILL;
      ctx.fill(badgePath(this.face));
    } else {
      const box = this.face.box;
      const k = Math.min(canvas.width / box.w, canvas.height / box.h);
      ctx.setTransform(k, 0, 0, k, canvas.width / 2 - (box.x + box.w / 2) * k, canvas.height / 2 - (box.y + box.h / 2) * k);
    }
    paintFace(ctx, this.face, this.frame());
  }
}
