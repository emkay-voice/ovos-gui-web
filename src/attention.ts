/**
 * The attention state machine (as ovos-gui-visage lib/attention.dart): status topics move the face between rest,
 * listening, thinking and speaking, and a stuck listening or thinking face settles after a while.
 */
import type { FaceController } from './face/face';
import type { Mode } from './face/pack';
import { statusRole } from './status';
import type { Json } from './gui1/frames';

export const QUIET_AFTER_HANDLED = 4000;
/** Seconds the face looks sad when nothing could answer – long enough to outlast "I don't understand". */
const UNMATCHED_SAD = 4;
export const FADE_AFTER_AUDIO = 1000;
export const STUCK_AFTER = 20000;

export class Attention {
  /** True while OVOS listens, thinks or speaks, and a moment after. */
  shown = false;
  private timer?: ReturnType<typeof setTimeout>;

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
    switch (role) {
      case 'expression':
        if (typeof data.name === 'string') this.face.express(data.name, typeof data.seconds === 'number' ? data.seconds : undefined);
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
        if (mode === 'speaking' || mode === 'thinking') this.settle(QUIET_AFTER_HANDLED);
        break;
      case 'unmatched':
        if (mode === 'thinking') this.settle(QUIET_AFTER_HANDLED);
        this.face.express('sad', UNMATCHED_SAD);
        break;
      case 'failed':
        if (mode === 'listening' || mode === 'thinking') this.settle(QUIET_AFTER_HANDLED);
        break;
      case 'speakStart':
        this.show('speaking');
        break;
      case 'speakEnd':
        this.settle(FADE_AFTER_AUDIO);
        break;
      case 'visemes':
        if (this.shown) this.face.playVisemes(Array.isArray(data.visemes) ? data.visemes : null);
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
