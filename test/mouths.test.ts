import { describe, expect, it, vi } from 'vitest';
import { Attention } from '../src/attention';
import { FaceController } from '../src/face/face';
import { paintTongue } from '../src/face/pack';
import { MOUTHS, NAMED, REST, SHAPES, YAWN, codeOf, mouthAt, shapeOf } from '../src/face/visemes';

// The named visemes a voice sends next to Mycroft's codes (emkay-voice/emkay#503).
describe('the named visemes', () => {
  it('each has an outline that tweens with every other, and a code 0-6 for faces that draw only those', () => {
    const n = MOUTHS[REST].length;
    for (const name of Object.keys(NAMED)) {
      expect(MOUTHS[name].length).toBe(n);
      expect(NAMED[name].code).toBeGreaterThanOrEqual(0);
      expect(NAMED[name].code).toBeLessThanOrEqual(6);
    }
  });

  it('draws the new ones differently from the code they stand in for', () => {
    for (const name of ['wide', 'tongue', 'pushed', 'teeth', 'tongue_up', 'mid']) expect(MOUTHS[name]).not.toEqual(MOUTHS[NAMED[name].code]);
    expect(shapeOf('wide').w).toBeGreaterThan(SHAPES[3].w);
    expect(shapeOf('mid').down).toBeLessThan(SHAPES[0].down);
    expect(shapeOf('teeth').down).toBeLessThan(shapeOf('tongue_up').down);
    expect(shapeOf('tongue').tongue).toBe(1);
    expect(shapeOf('pushed').pout).toBe(1);
  });

  it('keeps the seven codes and the yawn as they were', () => {
    expect(codeOf(3)).toBe(3);
    expect(codeOf(YAWN)).toBe(YAWN);
    expect(codeOf('wide')).toBe(3);
    expect(codeOf('lip_teeth')).toBe(5);
    expect(codeOf('nonsense')).toBe(REST);
    expect(shapeOf(YAWN)).toBe(SHAPES[YAWN]);
    expect(shapeOf(9)).toBe(SHAPES[REST]);
  });
});

describe('mouthAt', () => {
  const visemes = [['4', 0.1], ['3', 0.3], ['2', 0.5]];

  it('takes the named visemes where the voice sent them, on their own times', () => {
    const names = [['closed', 0.1], ['wide', 0.2], ['tongue', 0.3], ['round', 0.5]];
    expect(mouthAt(visemes, names, 0.15)).toBe('wide');
    expect(mouthAt(visemes, names, 0.25)).toBe('tongue');
    expect(mouthAt(visemes, names, 0.6)).toBeNull();
  });

  it('draws the code for a name it does not know', () => {
    expect(mouthAt(visemes, [['closed', 0.1], ['something_new', 0.5]], 0.4)).toBe(2);
    expect(mouthAt(null, [['something_new', 0.5]], 0.4)).toBe(REST);
  });

  it('falls back to the codes without names', () => {
    expect(mouthAt(visemes, null, 0.15)).toBe(3);
    expect(mouthAt(visemes, [], 0.4)).toBe(2);
    expect(mouthAt(null, null, 0.1)).toBeNull();
  });
});

describe('the face speaking', () => {
  it('reads the names from the viseme message, and tells packs the code', () => {
    vi.useFakeTimers();
    const face = new FaceController(() => Date.now());
    const a = new Attention(face, () => {});
    a.handle('ovos.audio.output.started', {});
    a.handle('enclosure.mouth.viseme_list', { visemes: [['3', 10]], viseme_names: [['pushed', 10]] });
    expect(face.targetMouth()).toBe('pushed');
    expect(face.targetCode()).toBe(3);
    vi.useRealTimers();
  });

  it('draws 0-6 as before when the message has no names', () => {
    vi.useFakeTimers();
    const face = new FaceController(() => Date.now());
    const a = new Attention(face, () => {});
    a.handle('ovos.audio.output.started', {});
    a.handle('ovos.audio.output.visemes', { visemes: [['5', 10]] });
    expect(face.targetMouth()).toBe(5);
    vi.useRealTimers();
  });

  it('keeps the yawn as a held mouth, not a viseme', () => {
    const face = new FaceController(() => 0);
    face.express('yawning', 2);
    expect(face.targetMouth()).toBe(YAWN);
    expect(face.targetCode()).toBe(YAWN);
  });
});

describe('the tongue', () => {
  it('paints only its tip and line, in the mouth colour', () => {
    const calls: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : (...args: unknown[]) => calls.push(`${k}(${args.length})`)),
      set: (t, k: string, v) => ((t[k] = v), true),
    }) as unknown as CanvasRenderingContext2D;
    const f = { tongue: 1, palette: { mouth: '#FFFFFF' } } as unknown as Parameters<typeof paintTongue>[3];
    paintTongue(ctx, MOUTHS.tongue, 21, f);
    expect(calls).toContain('ellipse(7)');
    expect(calls.filter((c) => c.startsWith('fill'))).toHaveLength(1);
    expect((ctx as unknown as Record<string, unknown>).fillStyle).toBe('#FFFFFF');
  });
});
