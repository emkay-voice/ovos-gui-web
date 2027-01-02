/**
 * The attention state machine (as ovos-gui-visage lib/attention.dart): status topics move the face between rest,
 * listening, thinking and speaking, and a stuck listening or thinking face settles after a while.
 */
import type { FaceController } from './face/face';
import type { Mode } from './face/pack';
import { statusRole } from './status';
import { fakeVisemes } from './face/visemes';
import type { Json } from './gui1/frames';

export const QUIET_AFTER_HANDLED = 4000;
/** Seconds the face looks sad when nothing could answer – long enough to outlast "I don't understand" and its bubble,
 *  so the sad face is also seen big. A new question ends it. */
const UNMATCHED_SAD = 11;
export const FADE_AFTER_AUDIO = 1000;
export const STUCK_AFTER = 20000;
const MAX_STEPS = 20;

export class Attention {
  /** True while OVOS listens, thinks or speaks, and a moment after. */
  shown = false;
  private timer?: ReturnType<typeof setTimeout>;
  /** The steps of an expression made of steps still to come; a new question stops them. */
  private steps: ReturnType<typeof setTimeout>[] = [];
  /** Nothing could answer, and the face may still be sad about it. */
  private sad = false;
  /** Lines said whose audio has not started yet: a voice that sends no visemes still moves the mouth by them. */
  private said: string[] = [];

  constructor(
    private readonly face: FaceController,
    private readonly onChange: () => void,
  ) {}

  get mode(): Mode {
    return this.face.mode;
  }

  handle(topic: string, data: Json): void {
    const role = statusRole(topic);
    const mode = this.face.mode;
    if (role === 'listenStart' || role === 'thinkStart' || role === 'stopped' || role === 'expression') this.stopSteps();
    if (role === 'listenStart' || role === 'stopped') this.said = [];
    if (this.sad && (role === 'listenStart' || topic === 'ovos.utterance.handle' || topic === 'recognizer_loop:utterance')) {
      this.sad = false;
      this.face.express('rest');
    }
    if (role === 'thinkEnd' && topic.endsWith('speak') && typeof data.utterance === 'string') this.said.push(data.utterance);
    switch (role) {
      case 'expression':
        if (Array.isArray(data.steps)) this.playSteps(data.steps);
        else if (typeof data.name === 'string') this.face.express(data.name, typeof data.seconds === 'number' ? data.seconds : undefined);
        break;
      case 'listenStart':
        this.show('listening');
        this.face.widen();
        break;
      case 'listenEnd':
        if (mode === 'listening') this.show('thinking');
        break;
      case 'thinkStart':
        if (mode !== 'speaking') this.show('thinking');
        break;
      case 'thinkEnd':
        if (mode === 'thinking') this.settle(QUIET_AFTER_HANDLED);
        break;
      case 'stopped':
        this.face.playVisemes(null);       // the rest of a long line isn't said: the mouth stops with the voice
        if (mode === 'speaking' || mode === 'thinking') this.settle(QUIET_AFTER_HANDLED);
        break;
      case 'unmatched':
        if (mode === 'thinking') this.settle(QUIET_AFTER_HANDLED);
        this.face.express('sad', UNMATCHED_SAD);
        this.sad = true;
        break;
      case 'failed':
        if (mode === 'listening' || mode === 'thinking') this.settle(QUIET_AFTER_HANDLED);
        break;
      case 'speakStart': {
        this.show('speaking');
        // the line's own visemes replace these when the voice sends any
        const line = this.said.shift();
        if (line) this.face.playVisemes(fakeVisemes(line));
        break;
      }
      case 'speakEnd':
        this.settle(FADE_AFTER_AUDIO);
        break;
      case 'visemes':
        if (this.shown) this.face.playVisemes(Array.isArray(data.visemes) ? data.visemes : null, Array.isArray(data.viseme_names) ? data.viseme_names : null);
        break;
      case 'dark':
        this.face.dark = data.dark !== false;
        this.onChange();
        break;
      case 'sleep':
      case 'awoken':
        this.face.sleeping = role === 'sleep';
        this.onChange();
        break;
    }
  }

  /**
   * An expression made of steps (`steps: [{name, seconds}, …]`), each held for its seconds (2 s when it gives none,
   * at most 30), then back to rest; at most 20 steps.
   */
  private playSteps(steps: unknown[]): void {
    let at = 0;
    for (const s of steps.slice(0, MAX_STEPS)) {
      if (!s || typeof s !== 'object' || typeof (s as Json).name !== 'string') continue;
      const name = (s as Json).name as string;
      const secs = Math.max(0.1, Math.min(30, Number((s as Json).seconds) || 2));
      this.steps.push(setTimeout(() => this.face.express(name, secs), at));
      at += secs * 1000;
    }
    this.steps.push(setTimeout(() => this.face.express('rest'), at));
  }

  private stopSteps(): void {
    for (const t of this.steps) clearTimeout(t);
    this.steps = [];
  }

  private show(next: Mode): void {
    this.face.setMode(next);
    this.shown = true;
    clearTimeout(this.timer);
    if (next === 'listening' || next === 'thinking') this.timer = setTimeout(() => this.hide(), STUCK_AFTER);
    this.onChange();
  }

  private settle(after: number): void {
    this.face.setMode('rest');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hide(), after);
    this.onChange();
  }

  hide(): void {
    this.shown = false;
    this.face.setMode('rest');
    this.onChange();
  }
}
