/**
 * Shows what is said (issue #5): when no skill shows a page and the answer is long, the spoken text becomes a page,
 * revealed in step with the speech and never ahead of it. A line is queued when OVOS says it (`speak`), starts when
 * its audio starts, and its words come in over the length of its visemes; so a joke's punchline appears as it is said.
 */
import { h } from './templates';

export type SpeechMode = 'off' | 'long' | 'always';

/** In `long` mode a line this long, or one that follows right after another, opens the page. */
export const LONG_CHARS = 90;
/** A line that starts this soon after the last one ended continues it: two lines in a row open the page. */
const FOLLOW_MS = 3000;
/** The page goes when nothing more has been said for this long. */
export const LINGER_MS = 8000;
/** Without visemes a line is revealed at about this many words a second. */
const WORDS_PER_SECOND = 2.6;

interface Line {
  text: string;
  words: string[];
  el: HTMLElement;
  shown: number;
}

/** At most this many characters on the page are written big. */
const SHORT_CHARS = 70;
/** A line whose end never comes is taken as ended this long after it should have been. */
const SAFETY_MS = 6000;

export class SpeechPage {
  readonly el = h('section', { class: 'page speech', 'aria-live': 'polite' });
  /** The words sit in a speech bubble from the face; a few words are written big. */
  private readonly bubble = h('div', { class: 'bubble' });
  /** Lines said but whose audio has not started yet. */
  private queue: string[] = [];
  private current: Line | null = null;
  private lines = 0;
  /** When the last line ended: a line that follows right after it continues the page. */
  private lastEnded = -Infinity;
  private timer?: ReturnType<typeof setInterval>;
  private linger?: ReturnType<typeof setTimeout>;
  private startedAt = 0;
  private duration = 0;
  open = false;

  constructor(
    public mode: SpeechMode,
    private readonly changed: () => void,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** A `speak`: queued until its audio starts. */
  said(text: string): void {
    const t = text.trim();
    if (!t || this.mode === 'off') return;
    this.queue.push(t);
  }

  /** Audio started: the next queued line starts revealing. */
  started(): void {
    const text = this.queue.shift();
    if (text === undefined) return;
    const follows = this.now() - this.lastEnded < FOLLOW_MS;
    if (!this.open && !(this.mode === 'always' || text.length >= LONG_CHARS || follows)) return;
    clearTimeout(this.linger);
    if (!this.open) {
      this.open = true;
      this.bubble.replaceChildren();
      this.el.replaceChildren(this.bubble);
      this.lines = 0;
      this.changed();
    }
    this.finishCurrent();
    const el = h('p', { class: 'line now' });
    this.bubble.append(el);
    this.lines++;
    this.current = { text, words: text.split(/\s+/), el, shown: 0 };
    this.size();
    this.startedAt = this.now();
    this.duration = (this.current.words.length / WORDS_PER_SECOND) * 1000;
    // if the audio never says it ended (stopped, cut off), the page still goes, so the face comes back
    clearTimeout(this.linger);
    this.linger = setTimeout(() => this.ended(), this.duration + SAFETY_MS);
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 80);
    this.tick();
  }

  /** The visemes of the line now spoken: its words are spread over their length. */
  timing(visemes: unknown): void {
    if (!this.current || !Array.isArray(visemes) || !visemes.length) return;
    const last = visemes[visemes.length - 1];
    const end = Array.isArray(last) ? Number(last[1]) : NaN;
    if (Number.isFinite(end) && end > 0) this.duration = end * 1000;
    if (Number.isFinite(end) && end > 0) {
      clearTimeout(this.linger);
      this.linger = setTimeout(() => this.ended(), this.duration + SAFETY_MS);
    }
  }

  /** Audio ended: the line is whole; the page lingers for the next one. */
  ended(): void {
    this.finishCurrent();
    this.lastEnded = this.now();
    if (!this.open) return;
    clearTimeout(this.linger);
    this.linger = setTimeout(() => this.close(), LINGER_MS);
  }

  /**
   * A skill asks for an expression with `show: true`: the face is to be seen big, so a bubble that is only lingering
   * goes at once. A line being spoken, or one about to be, keeps it.
   */
  faceWanted(): void {
    if (this.open && !this.current && !this.queue.length) this.close();
  }

  /** A skill's own page, a new question, or stop: the speech page goes at once. */
  close(): void {
    clearInterval(this.timer);
    clearTimeout(this.linger);
    this.current = null;
    this.queue = [];
    if (!this.open) return;
    this.open = false;
    this.changed();
  }

  private tick(): void {
    const c = this.current;
    if (!c) return;
    const k = this.duration > 0 ? Math.min(1, (this.now() - this.startedAt) / this.duration) : 1;
    const n = Math.max(1, Math.ceil(k * c.words.length));
    if (n !== c.shown) {
      c.shown = n;
      c.el.textContent = c.words.slice(0, n).join(' ');
      this.el.scrollTop = this.el.scrollHeight;
    }
    if (k >= 1) this.finishCurrent();
  }

  /** Short (a punchline, an answer): big. Long: reading size. */
  private size(): void {
    const done = [...this.bubble.children].filter((l) => !l.classList.contains('now')).map((l) => l.textContent ?? '');
    const chars = done.join(' ').length + (this.current?.text.length ?? 0);
    this.bubble.classList.toggle('short', chars <= SHORT_CHARS);
  }

  private finishCurrent(): void {
    const c = this.current;
    if (!c) return;
    clearInterval(this.timer);
    c.el.textContent = c.text;
    c.el.classList.remove('now');
    this.current = null;
  }
}
