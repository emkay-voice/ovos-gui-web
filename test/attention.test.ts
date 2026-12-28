import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Attention } from '../src/attention';
import type { FaceController } from '../src/face/face';

/** A face that only notes what it is told. */
const noting = () => {
  const told: string[] = [];
  const face = {
    mode: 'rest',
    setMode(mode: string) { face.mode = mode; },
    express: (name: string, seconds?: number) => told.push(`${name}${seconds ? ` ${seconds}` : ''}`),
    playVisemes: (v: unknown[] | null) => told.push(v ? 'mouth' : 'silent'),
    widen: () => undefined,
  };
  return { told, attention: new Attention(face as unknown as FaceController, () => undefined) };
};

describe('attention', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is sad longer than its words are shown, and no longer than to the next question', () => {
    const { told, attention } = noting();
    attention.handle('ovos.utterance.handle', {});
    attention.handle('ovos.intent.unmatched', {});
    expect(told.at(-1)).toBe('sad 11');
    attention.handle('ovos.utterance.handle', {});
    expect(told.at(-1)).toBe('rest');
  });

  it('closes its mouth when the voice is stopped', () => {
    for (const stop of ['ovos.stop', 'mycroft.stop', 'mycroft.audio.speech.stop', 'ovos.audio.stop']) {
      const { told, attention } = noting();
      attention.handle('speak', { utterance: 'a long line' });
      attention.handle('recognizer_loop:audio_output_start', {});
      expect(told.at(-1)).toBe('mouth');
      attention.handle(stop, {});
      expect(told.at(-1)).toBe('silent');
    }
  });
});
