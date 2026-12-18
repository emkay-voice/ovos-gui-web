/**
 * A transport that plays GUI-1 frames as an adapter would: it answers `hello` with `welcome`, then sends the frames
 * one by one. The demo uses it with visage's recordings of ovos-skill-gui1-demo, so the page runs with no OVOS.
 * Recordings carry no audio, so each spoken line gets a made-up audio start, viseme list and end.
 */
import { Json, PROTOCOL, VERSION } from './frames';
import type { Transport } from './client';

export interface ReplayOptions {
  sessionId?: string;
  /** Milliseconds to hold a template on screen before the next frame. */
  holdMs?: number;
  stepMs?: number;
  loop?: boolean;
  onSent?: (frame: Json) => void;
}

/** Rough visemes for a line: one code per letter group, about 70 ms each, ending on the rest shape. */
export function fakeVisemes(text: string): [string, number][] {
  const codeOf = (ch: string): string => {
    if ('aei'.includes(ch)) return '0';
    if ('ou'.includes(ch)) return '2';
    if ('bpm'.includes(ch)) return '4';
    if ('fv'.includes(ch)) return '5';
    if ('w'.includes(ch)) return '1';
    return '3';
  };
  const out: [string, number][] = [];
  let t = 0;
  for (const ch of text.toLowerCase()) {
    if (!/[a-z]/.test(ch)) {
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

export class ReplayTransport implements Transport {
  onMessage: (text: string) => void = () => {};
  onClose: () => void = () => {};
  private timers: ReturnType<typeof setTimeout>[] = [];
  private closed = false;
  private readonly sessionId: string;

  private frames: Json[] = [];

  constructor(
    private readonly source: Json[] | (() => Promise<Json[]>),
    private readonly options: ReplayOptions = {},
  ) {
    this.sessionId = options.sessionId ?? 'default';
  }

  async open(): Promise<void> {
    this.frames = typeof this.source === 'function' ? await this.source() : this.source;
  }

  send(text: string): void {
    const frame = JSON.parse(text) as Json;
    if (frame.type === 'hello') {
      this.emit({ type: 'welcome', protocol: PROTOCOL, version: VERSION, session_id: this.sessionId, server: 'replay/0.1.0' });
      this.play(0);
      return;
    }
    this.options.onSent?.(frame);
  }

  close(): void {
    this.closed = true;
    this.timers.forEach(clearTimeout);
    this.onClose();
  }

  private emit(frame: Json): void {
    if (!this.closed) this.onMessage(JSON.stringify(frame));
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, ms));
  }

  private play(i: number): void {
    if (this.closed) return;
    if (i >= this.frames.length) {
      if (this.options.loop) this.later(this.options.holdMs ?? 4000, () => this.play(0));
      return;
    }
    const frame: Json = { ...this.frames[i], session_id: this.sessionId };
    if (frame.type === 'welcome') return this.play(i + 1);
    // a pause in a recording (the demo's own, not a GUI-1 frame): {"type": "pause", "ms": 1500}
    if (frame.type === 'pause') return this.later(Math.max(0, Number(frame.ms) || 0), () => this.play(i + 1));
    this.emit(frame);
    let wait = this.options.stepMs ?? 120;
    if (frame.type === 'status' && frame.event_name === 'ovos.utterance.speak') {
      wait = this.speak(String((frame.data as Json)?.utterance ?? ''));
    } else if (frame.type === 'template') {
      wait = Math.max(wait, this.options.holdMs ?? 4000);
    }
    this.later(wait, () => this.play(i + 1));
  }

  /** Audio start, visemes and end for one line; returns how long it lasts in ms. */
  private speak(text: string): number {
    const visemes = fakeVisemes(text);
    const seconds = visemes[visemes.length - 1][1];
    this.emit({ type: 'status', event_name: 'ovos.audio.output.started', data: {}, session_id: this.sessionId });
    this.emit({ type: 'status', event_name: 'ovos.audio.output.visemes', data: { visemes }, session_id: this.sessionId });
    this.later(seconds * 1000, () =>
      this.emit({ type: 'status', event_name: 'ovos.audio.output.ended', data: {}, session_id: this.sessionId }),
    );
    return seconds * 1000 + 300;
  }
}

/** Frames of a JSON-lines recording; `_note` lines are skipped. */
export function parseJsonLines(text: string): Json[] {
  return text
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Json)
    .filter((f) => !('_note' in f));
}
