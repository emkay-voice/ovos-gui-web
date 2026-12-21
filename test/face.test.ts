import { describe, expect, it, vi } from 'vitest';
import { Attention } from '../src/attention';
import { FaceController, idleGesture } from '../src/face/face';
import { bundledFace } from '../src/face/packs';
import { LIP_POINTS, MOUTHS, REST, visemeAt } from '../src/face/visemes';
import { statusRole } from '../src/status';

describe('visemes', () => {
  it('every shape has the same point count, so any two tween', () => {
    for (const pts of Object.values(MOUTHS)) expect(pts.length).toBe(2 * LIP_POINTS - 2);
  });
  it('times codes by cumulative end and treats unknown codes as rest', () => {
    const v = [['0', 0.1], ['9', 0.2], ['2', 0.3]];
    expect(visemeAt(v, 0.05)).toBe(0);
    expect(visemeAt(v, 0.15)).toBe(REST);
    expect(visemeAt(v, 0.25)).toBe(2);
    expect(visemeAt(v, 0.4)).toBeNull();
  });
});

describe('status topics', () => {
  it('maps spec names and legacy aliases alike', () => {
    expect(statusRole('ovos.listener.record.started')).toBe('listenStart');
    expect(statusRole('recognizer_loop:record_begin')).toBe('listenStart');
    expect(statusRole('enclosure.mouth.viseme_list')).toBe('visemes');
    expect(statusRole('gui.ambient.weather')).toBeUndefined();
  });
});

describe('attention', () => {
  it('listens, thinks, speaks and settles', () => {
    vi.useFakeTimers();
    const face = new FaceController(() => Date.now());
    const a = new Attention(face, () => {});
    a.handle('ovos.listener.record.started', {});
    expect(face.mode).toBe('listening');
    a.handle('ovos.listener.record.ended', {});
    expect(face.mode).toBe('thinking');
    expect(face.targetEyeOpen).toBeLessThan(1);
    a.handle('ovos.audio.output.started', {});
    a.handle('ovos.audio.output.visemes', { visemes: [['0', 10]] });
    expect(face.targetCode()).toBe(0);
    a.handle('ovos.audio.output.ended', {});
    expect(face.mode).toBe('rest');
    vi.advanceTimersByTime(1500);
    expect(a.shown).toBe(false);
    vi.useRealTimers();
  });
});

describe('the emkay face', () => {
  it('puts the parts where the Emkay app icon has them', () => {
    const f = bundledFace('emkay')!;
    const { eyes, mouth } = f.layout.full;
    expect(eyes[1].x - eyes[0].x).toBe(180 * 1.25);
    expect(eyes[0].r * (57 / 71)).toBeCloseTo(56 * 1.25, 2);
    expect(mouth.w * (112 / 200)).toBeCloseTo(140 * 1.25, 2);
    expect(f.badge.corner / (2 * f.badge.radius)).toBeCloseTo(96 / 512);
  });
});

describe('expressive eyes', () => {
  it('looks up while thinking, then waits with the spinning highlight; blinks with a lid; can be happy', async () => {
    const { FaceController } = await import('../src/face/face');
    let t = 0;
    const c = new FaceController(() => t);
    expect(c.targetLid).toBe(0);
    c.blink();
    expect(c.targetLid).toBe(1);
    t = 1000;
    c.setMode('thinking');
    expect(c.targetLook[1]).toBeLessThan(0);
    expect(c.waiting).toBe(false);
    t = 4000;
    expect(c.waiting).toBe(true);
    expect(c.targetLook).toEqual([0, 0]);
    expect(c.express('happy')).toBe('happy');
    expect(c.targetHappy).toBe(1);
    t = 7000;
    expect(c.targetHappy).toBe(0);
  });
});

describe('the waiting expression', () => {
  it('spins the highlight at once', async () => {
    const { FaceController } = await import('../src/face/face');
    let t = 1000;
    const c = new FaceController(() => t);
    expect(c.express('waiting')).toBe('waiting');
    expect(c.waiting).toBe(true);
    expect(c.targetLook).toEqual([0, 0]);
  });
});

describe('sleepy and waiting for some seconds', () => {
  it('wear off after their seconds, so the next expression shows; without seconds they stay, as before', () => {
    let t = 1000;
    const c = new FaceController(() => t);
    c.express('sleepy', 2);
    expect(c.drowsy).toBe(true);
    expect(c.sleeping).toBe(false); // the host's own sleep is not touched
    t += 2100;
    expect(c.drowsy).toBe(false);
    c.express('waiting', 1.5);
    expect(c.waiting).toBe(true);
    expect(c.mode).toBe('rest');
    t += 1600;
    expect(c.waiting).toBe(false);
    c.express('sleepy');
    t += 60_000;
    expect(c.drowsy).toBe(true);
  });
});

describe('the expressions sheet', () => {
  it('holds a pose for its seconds, falls back along the sheet, and ignores names it does not know', async () => {
    const { FaceController } = await import('../src/face/face');
    let t = 1000;
    const c = new FaceController(() => t);
    expect(c.express('sad', 4)).toBe('sad');
    expect(c.targetLid).toBeGreaterThan(0.3);
    expect(c.targetLook[1]).toBeGreaterThan(0);
    expect(c.endsAt()).toBe(5000);
    t = 5001;
    expect(c.targetLid).toBe(0);
    expect(c.targetLook).toEqual([0, 0]);
    expect(c.express('proud')).toBe('proud');
    expect(c.express('crazy')).toBe('crazy');       // drawn from the sheet; other packs see surprised
    expect(c.sheetFace).toBe('crazy');
    expect(c.express('panting')).toBe('panting');
    expect(c.express('evil')).toBe('evil');
    expect(c.express('wobble-free-name-not-on-sheet')).toBe(false);
    expect(c.express('look-left')).toBe('look-left');
    expect(c.targetLook[0]).toBeLessThan(0);
    expect(c.express('neutral')).toBe('rest');
    expect(c.targetLook).toEqual([0, 0]);
    expect(c.express('somersault')).toBe(false);
  });

  it('keeps looking ahead while it speaks', async () => {
    const { FaceController } = await import('../src/face/face');
    const c = new FaceController(() => 0);
    c.express('look-right');
    c.setMode('speaking');
    expect(c.targetLook).toEqual([0, 0]);
  });
});

describe('sheet faces', () => {
  it('holds a sheet face, and a new expression replaces it', async () => {
    const { FaceController } = await import('../src/face/face');
    let t = 0;
    const c = new FaceController(() => t);
    expect(c.express('laughing')).toBe('laughing');
    expect(c.sheetFace).toBe('laughing');
    expect(c.targetHappy).toBe(1);                 // the fallback, for faces that cannot draw it
    c.express('look-left');
    expect(c.sheetFace).toBe(null);
    c.express('evil', 1);
    t = 1001;
    expect(c.sheetFace).toBe(null);
  });
});

describe('the idle life', () => {
  it('waits a while, then glances; yawns only after a long wait, tired eyes after longer', () => {
    expect(idleGesture(5000, 0.1)).toBeNull();
    const seen = (waited: number) => new Set(Array.from({ length: 200 }, (_, i) => idleGesture(waited, i / 200)));
    expect(seen(20000)).not.toContain('yawning');
    expect(seen(20000)).toContain('glance-left');
    expect(seen(120000)).toContain('yawning');
    expect(seen(120000)).toContain('tired');
    expect(seen(600000)).toContain('tired');
  });
  it('only moves a resting face with nothing else on it, and a yawn opens the mouth', () => {
    let t = 0;
    const c = new FaceController(() => t);
    t = 30000;
    c.setMode('listening');
    expect(c.idle(0.1, 0)).toBeNull();
    c.setMode('rest');
    t += 200000;
    const g = c.idle(0.99, 0);
    expect(g).not.toBeNull();
    expect(c.idle(0.1)).toBeNull(); // something is held already
    t += 20000;
    c.express('yawning');
    expect(c.targetCode()).toBe(7);
    expect(c.targetLid).toBeGreaterThan(0.5);
  });
});

describe('asleep in the dark', () => {
  it('shuts its eyes when dark and resting, and wakes when spoken to', () => {
    let t = 0;
    const c = new FaceController(() => t);
    c.dark = true;
    expect(c.asleep).toBe(true);
    expect(c.targetLid).toBe(1);
    expect(c.idle(0.1)).toBeNull();
    c.setMode('listening');
    expect(c.asleep).toBe(false);
    expect(c.targetLid).toBe(0);
    c.setMode('rest');
    c.dark = false;
    expect(c.asleep).toBe(false);
  });
});

describe('speech without visemes', () => {
  it('moves the mouth by the line said when the voice sends no visemes', () => {
    vi.useFakeTimers();
    const face = new FaceController(() => Date.now());
    const a = new Attention(face, () => {});
    a.handle('ovos.utterance.speak', { utterance: 'Klokken er tolv' });
    a.handle('ovos.audio.output.started', {});
    expect(face.mode).toBe('speaking');
    expect(face.targetCode()).not.toBeNull();
    a.handle('ovos.audio.output.visemes', { visemes: [['2', 10]] });
    expect(face.targetCode()).toBe(2);
    a.handle('ovos.audio.output.ended', {});
    vi.useRealTimers();
  });
});
