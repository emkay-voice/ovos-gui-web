import { describe, expect, it } from 'vitest';
import { FrameError, focusFrame, helloFrame, interactionFrame, parseFrame } from '../src/gui1/frames';

describe('GUI-1 frames', () => {
  it('says hello as WIRE.md asks', () => {
    expect(helloFrame()).toEqual({ type: 'hello', protocol: 'ovos-gui-1', version: 1, session_id: 'default', client: 'ovos-gui-web/0.2.0a52' });
  });

  it('parses every server frame type', () => {
    expect(parseFrame({ type: 'welcome', protocol: 'ovos-gui-1', version: 1, session_id: 'default', server: 's' }).type).toBe('welcome');
    const t = parseFrame({ type: 'template', skill_id: 'a', template: 'SYSTEM_text', data: { text: 'hi' }, session_id: 'default', index: 0, page_count: 2 });
    expect(t).toMatchObject({ type: 'template', skillId: 'a', template: 'SYSTEM_text', entry: { index: 0, count: 2 } });
    const s = parseFrame({ type: 'snapshot', session_id: 'default', stack: [{ skill_id: 'a', template: null, data: {} }], ambient: { 'gui.ambient.weather': { condition: 'x' } } });
    expect(s).toMatchObject({ type: 'snapshot', stack: [{ skillId: 'a', template: null }] });
    expect(parseFrame({ type: 'status', event_name: 'speak', data: {}, session_id: 'default' })).toMatchObject({ eventName: 'speak' });
    expect(parseFrame({ type: 'idle', session_id: 'default' }).type).toBe('idle');
  });

  it('refuses malformed frames', () => {
    expect(() => parseFrame({ type: 'nope' })).toThrow(FrameError);
    expect(() => parseFrame({ type: 'template', skill_id: 'a', template: 1, data: {}, session_id: 'default' })).toThrow(FrameError);
    expect(() => parseFrame({ type: 'template', skill_id: 'a', template: 'T', data: {}, session_id: 'default', index: 2, page_count: 2 })).toThrow(FrameError);
    expect(() => parseFrame({ type: 'template', skill_id: 'a', template: 'T', data: {}, session_id: 'default', index: 0 })).toThrow(FrameError);
  });

  it('builds the client frames', () => {
    expect(interactionFrame('ns', 'select', { value: 1 })).toEqual({ type: 'interaction', namespace: 'ns', event: 'select', data: { value: 1 } });
    expect(focusFrame('ns', 1)).toEqual({ type: 'focus', namespace: 'ns', page_number: 1 });
  });
});
