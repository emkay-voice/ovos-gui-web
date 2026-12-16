// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { available, buildFace, mergeSpec } from '../src/face/spec';
import { LegacyBridge } from '../src/gui1/legacy';
import type { Json } from '../src/gui1/frames';

describe('the face over the bus', () => {
  it('merges what is asked, and leaves out what it cannot use', () => {
    const faults: string[] = [];
    const s = mergeSpec({ preset: 'emkay' }, { eyes: 'block', mouth: 'bars', colours: 'ember', mouthSize: 'large', wings: 2 }, faults);
    expect(s).toEqual({ preset: 'emkay', eyes: 'block', mouth: 'bars', colours: 'ember', mouthSize: 'large' });
    expect(mergeSpec(s, { eyes: 'laser' }, faults).eyes).toBe('block');
    expect(faults).toEqual(['eyes "laser"']);
    expect(mergeSpec(s, { preset: 'mark1' })).toEqual({ preset: 'mark1' });
    expect(mergeSpec(s, { colours: { eye: '#ff0000', nose: '#000000' } }, faults).colours).toEqual({ eye: '#FF0000' });
  });
  it('builds a face from a preset with other parts and colours', async () => {
    const f = await buildFace({ preset: 'emkay', eyes: 'block', mouth: 'bars', colours: 'mint', mouthSize: 'large' });
    expect(f.manifest.name).toBe('custom');
    expect(f.palette.eye).toBe('#8FF0C8');
    const plain = await buildFace({ preset: 'emkay' });
    expect(f.layout.full.mouth.w).toBeCloseTo(plain.layout.full.mouth.w * 1.4);
  });
  it('names what there is', () => {
    const a = available();
    expect(a.eyes).toContain('aperture');
    expect(a.colours).toContain('rose');
    expect(a.expression).toContain('laughing');
    expect(a.preset).toContain('robot');
  });
  it('the bridge passes the asks to the screen and only the answers back', async () => {
    const chan = () => ({ sent: [] as Json[], onMessage: (_: string) => {}, onClose: () => {}, async open() {}, send(t: string) { this.sent.push(JSON.parse(t)); }, close() {} });
    const gui = chan(), core = chan();
    const bridge = new LegacyBridge(gui, core, { settleMs: 0 });
    const frames: Json[] = [];
    bridge.onMessage = (t) => frames.push(JSON.parse(t));
    await bridge.open();
    bridge.send(JSON.stringify({ type: 'hello' }));
    core.onMessage(JSON.stringify({ type: 'visage.face.set', data: { eyes: 'dot' } }));
    expect(frames.pop()).toMatchObject({ type: 'status', event_name: 'visage.face.set' });
    bridge.send(JSON.stringify({ type: 'bus', msg_type: 'visage.face.state', data: { preset: 'emkay' } }));
    bridge.send(JSON.stringify({ type: 'bus', msg_type: 'visage.face.set', data: {} }));
    expect(core.sent.map((m) => m.type)).toEqual(['visage.face.state']);
  });
});

describe('own faces and own expressions', () => {
  it('takes a data pack sent with the message, with visage\'s styles', async () => {
    const pack = { format: 'ovos-face/1', name: 'dragon', eyes: 'oval', mouth: 'orb', layout: { full: { eyes: [{ x: 110, y: 190, r: 71 }, { x: 370, y: 190, r: 71 }], mouth: { x: 240, y: 480, w: 318 } } }, palette: { eye: '#33FF66' } };
    const spec = mergeSpec({ preset: 'emkay' }, { pack });
    expect(spec.preset).toBe('dragon');
    const f = await buildFace(spec);
    expect(f.manifest.name).toBe('dragon');
    expect(f.palette.eye).toBe('#33FF66');
    const faults: string[] = [];
    expect(mergeSpec(spec, { pack: { name: 'x' } }, faults).preset).toBe('dragon');
    expect(faults[0]).toMatch(/not an ovos-face\/1/);
    expect(mergeSpec(spec, { preset: 'robot' }).pack).toBeUndefined();
  });
  it('plays an expression in steps, then rests, and a new question stops it', async () => {
    const { vi } = await import('vitest');
    const { Attention } = await import('../src/attention');
    const { FaceController } = await import('../src/face/face');
    vi.useFakeTimers();
    const face = new FaceController();
    const said: string[] = [];
    const express = face.express.bind(face);
    face.express = (n: string, s?: number) => (said.push(n), express(n, s));
    const a = new Attention(face, () => {});
    a.handle('ovos.face.expression', { steps: [{ name: 'look-up', seconds: 0.5 }, { name: 'happy', seconds: 1 }, { name: 'wink' }] });
    vi.advanceTimersByTime(600);
    expect(said).toEqual(['look-up', 'happy']);
    vi.advanceTimersByTime(5000);
    expect(said).toEqual(['look-up', 'happy', 'wink', 'rest']);
    said.length = 0;
    a.handle('ovos.face.expression', { steps: [{ name: 'sad', seconds: 1 }, { name: 'happy', seconds: 1 }] });
    vi.advanceTimersByTime(10);
    a.handle('recognizer_loop:record_begin', {});
    vi.advanceTimersByTime(5000);
    expect(said).toEqual(['sad']);
    vi.useRealTimers();
  });
});
