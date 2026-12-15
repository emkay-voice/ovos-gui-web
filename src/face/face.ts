/**
 * The face on a canvas, painted by a face pack: owns mode, blink, widen and viseme timing, tweens mouth and eyes, and paints full size or as
 * the badge. Under reduced motion it draws still frames: eyes open, no blink or tween, and while speaking the mouth
 * still switches viseme shapes (as ovos-gui-visage lib/face/face.dart). The animation runs only while the face is
 * on screen and the page is visible.
 */
import { ASSET_LOADED, Face, FaceFrame, Mode, badgePath, faceMoves, paintFace } from './pack';
import { MOUTHS, Point, REST, lerpPoints, visemeAt } from './visemes';

const EASE_MS = 45;
const EYE_EASE_MS = 120;
const BLINK_MIN = 3000;
const BLINK_MAX = 7000;
const BLINK_FOR = 150;
const WIDEN_FOR = 600;
const CLOSED_EYE = 0.08;
const THINKING_EYE = 0.62;
const WIDE_EYE = 1.18;
const SURPRISED_FOR = 1000;
const BADGE_FILL = 'rgba(20, 27, 36, 0.92)';

const ease = (dt: number, ms: number) => 1 - Math.exp(-dt / ms);

export class FaceController {
  mode: Mode = 'rest';
  sleeping = false;
  private blinkUntil = 0;
  private wideUntil = 0;
  private visemes: unknown[] | null = null;
  private anchor = 0;
  /** Called when a target changes, so a sleeping view wakes up and draws. */
  changed: () => void = () => {};
  constructor(public now: () => number = () => performance.now()) {}

  setMode(mode: Mode): void {
    this.mode = mode;
    if (mode !== 'speaking') this.visemes = null;
    this.changed();
  }

  playVisemes(visemes: unknown[] | null): void {
    this.visemes = visemes;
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

  /** The expressions a skill can ask for; false for a name the face does not know. */
  express(name: string): boolean {
    if (name === 'blink') this.blink();
    else if (name === 'surprised') this.widen(SURPRISED_FOR);
    else return false;
    return true;
  }

  targetCode(): number {
    if (this.mode !== 'speaking' || !this.visemes) return REST;
    return visemeAt(this.visemes, (this.now() - this.anchor) / 1000) ?? REST;
  }

  get targetEyeOpen(): number {
    if (this.now() < this.blinkUntil || this.sleeping) return CLOSED_EYE;
    return this.mode === 'thinking' ? THINKING_EYE : 1;
  }

  get targetEyeScale(): number {
    return this.now() < this.wideUntil ? WIDE_EYE : 1;
  }
}

export class FaceView {
  private lips: Point[] = MOUTHS[REST];
  private eyeOpen = 1;
  private eyeScale = 1;
  private last = 0;
  private start = performance.now();
  private nextBlink = 0;
  private raf = 0;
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
    new ResizeObserver(() => this.resize()).observe(canvas);
    document.addEventListener('visibilitychange', () => this.sync());
    document.addEventListener(ASSET_LOADED, () => this.draw());
    this.motion.addEventListener('change', () => this.sync());
    this.resize();
  }

  get still(): boolean {
    return this.motion.matches;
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
      this.lips = lerpPoints(this.lips, MOUTHS[c.targetCode()], ease(dt, EASE_MS));
      this.eyeOpen += (c.targetEyeOpen - this.eyeOpen) * ease(dt, EYE_EASE_MS);
      this.eyeScale += (c.targetEyeScale - this.eyeScale) * ease(dt, EYE_EASE_MS);
    }
    this.draw();
    if (this.settled()) this.sleepUntilBlink(now);
    else this.sync();
  }

  private wake?: ReturnType<typeof setTimeout>;

  /** At rest with nothing moving there is nothing to draw until the next blink, so the face sleeps till then. */
  private settled(): boolean {
    const c = this.controller;
    if (c.mode === 'speaking' || faceMoves(this.face, c.mode)) return false;
    const target = MOUTHS[c.targetCode()];
    const near = (a: number, b: number) => Math.abs(a - b) < 0.002;
    return (
      near(this.eyeOpen, c.targetEyeOpen) &&
      near(this.eyeScale, c.targetEyeScale) &&
      this.lips.every(([x, y], i) => Math.abs(x - target[i][0]) < 0.05 && Math.abs(y - target[i][1]) < 0.05)
    );
  }

  private sleepUntilBlink(now: number): void {
    clearTimeout(this.wake);
    this.wake = setTimeout(() => this.sync(), Math.max(16, this.nextBlink - now));
  }

  private frame(): FaceFrame {
    const c = this.controller;
    const viseme = c.targetCode();
    const common = { mode: c.mode, viseme, compact: this.compact, palette: this.face.palette };
    if (this.still) return { ...common, eyeOpen: c.targetEyeOpen, eyeScale: 1, lips: MOUTHS[viseme], elapsed: 0 };
    return { ...common, eyeOpen: this.eyeOpen, eyeScale: this.eyeScale, lips: this.lips, elapsed: (performance.now() - this.start) / 1000 };
  }

  private resize(): void {
    const dpr = devicePixelRatio || 1;
    const { width, height } = this.canvas.getBoundingClientRect();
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
