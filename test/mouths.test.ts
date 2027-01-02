import { describe, expect, it, vi } from 'vitest';
import { Attention } from '../src/attention';
import { FaceController } from '../src/face/face';
import { paintTongue } from '../src/face/pack';
import { LEAD, MIN_HOLD, MOUTHS, NAMED, REST, SHAPES, YAWN, codeOf, mouthAt, shapeOf, soundMouth, soundTimeline } from '../src/face/visemes';

// The face's finer mouths for the sounds a voice sends next to Mycroft's codes (emkay-voice/emkay#503).
describe('the finer mouths', () => {
  it('each has an outline that tweens with every other, and a code 0-6 for faces that draw only those', () => {
    const n = MOUTHS[REST].length;
    for (const name of Object.keys(NAMED)) {
      expect(MOUTHS[name].length).toBe(n);
      expect(NAMED[name].code).toBeGreaterThanOrEqual(0);
      expect(NAMED[name].code).toBeLessThanOrEqual(6);
    }
  });

  it('draws the new ones differently from the code they stand in for', () => {
    for (const name of ['wide', 'tongue', 'pushed', 'open_mid']) expect(MOUTHS[name]).not.toEqual(MOUTHS[NAMED[name].code]);
    expect(shapeOf('wide').w).toBeGreaterThan(SHAPES[3].w);
    expect(shapeOf('open_mid').down).toBeLessThan(SHAPES[0].down);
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

describe('the sounds', () => {
  it('gives each sound its mouth, and the same mouth to sounds that look alike', () => {
    expect(soundMouth('i')).toBe('wide');
    expect(soundMouth('ʃ')).toBe('pushed');
    expect(soundMouth('θ')).toBe('tongue');
    expect(soundMouth('ð')).toBe('tongue');
    expect(soundMouth('æ')).toBe('open_mid');
    expect(['p', 'b', 'm'].map(soundMouth)).toEqual(['closed', 'closed', 'closed']);
    expect(['t', 'd', 'n', 's', 'k', 'g'].map(soundMouth)).toEqual(Array(6).fill('relaxed'));
  });

  it('reads stress, length and modifiers as part of the sound, and a pause as the rest', () => {
    expect(soundMouth('ˈœː')).toBe('round');
    expect(soundMouth('tʰ')).toBe('relaxed');
    expect(soundMouth('ˈ')).toBeNull();
    expect(soundMouth('')).toBe('closed');
    expect(soundMouth('.')).toBe('closed');
  });

  it('starts each mouth before its sound, and holds a short one long enough to reach its shape', () => {
    // "the": ð 30 ms, ə 80 ms, then a pause
    const spans = soundTimeline([['', 0.1], ['ð', 0.13], ['ə', 0.21], ['', 0.5]]);
    expect(spans.map(([m]) => m)).toEqual(['closed', 'tongue', 'relaxed', 'closed']);
    const [, tongue, relaxed, rest] = spans;
    expect(tongue[1]).toBeCloseTo(0.1 - LEAD);
    expect(tongue[2] - tongue[1]).toBeGreaterThanOrEqual(MIN_HOLD - 1e-9);
    expect(relaxed[1]).toBeCloseTo(tongue[2]);
    expect(rest[2]).toBe(0.5);
  });

  it('closes the mouth in a long sound, which has the silence after it in it', () => {
    const spans = soundTimeline([['a', 0.1], ['o', 0.8]]);
    expect(spans.map(([m]) => m)).toEqual(['open', 'round', 'closed']);
    expect(spans[2][2]).toBe(0.8);
  });

  it('leaves out a short sound rather than fall behind', () => {
    const quick = [..."bamifuθa"].map((c, i) => [c, +(0.02 * (i + 1)).toFixed(2)] as [string, number]);
    const spans = soundTimeline(quick);
    // each mouth but the last starts at most 60 ms after one of its sounds
    const starts = (m: string) => quick.flatMap(([c], k) => (soundMouth(c) === m ? [k ? quick[k - 1][1] : 0] : []));
    for (const [m, start] of spans.slice(1, -1)) expect(starts(m).some((t) => start - t <= 0.06 + 1e-9)).toBe(true);
    expect(spans.length).toBeLessThan(quick.length);
  });
});

describe('mouthAt', () => {
  const visemes = [['4', 0.1], ['3', 0.3], ['2', 0.5]];

  it("takes the face's own mouths where the voice sent its sounds", () => {
    const sounds = soundTimeline([['b', 0.1], ['i', 0.2], ['θ', 0.3], ['o', 0.5]]);
    expect(mouthAt(visemes, sounds, 0.15)).toBe('wide');
    expect(mouthAt(visemes, sounds, 0.25)).toBe('tongue');
    expect(mouthAt(visemes, sounds, 0.6)).toBeNull();
  });

  it('falls back to the codes without sounds', () => {
    expect(mouthAt(visemes, null, 0.15)).toBe(3);
    expect(mouthAt(visemes, [], 0.4)).toBe(2);
    expect(mouthAt(null, null, 0.1)).toBeNull();
  });
});

describe('the face speaking', () => {
  it('reads the sounds from the viseme message, and tells packs the code', () => {
    vi.useFakeTimers();
    const face = new FaceController(() => Date.now());
    const a = new Attention(face, () => {});
    a.handle('ovos.audio.output.started', {});
    a.handle('enclosure.mouth.viseme_list', { visemes: [['3', 10]], phonemes: [['ʃ', 10]] });
    expect(face.targetMouth()).toBe('pushed');
    expect(face.targetCode()).toBe(3);
    vi.useRealTimers();
  });

  it('draws 0-6 as before when the message has no sounds', () => {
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
