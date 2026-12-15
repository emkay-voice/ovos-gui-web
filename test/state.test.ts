import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseFrame } from '../src/gui1/frames';
import { parseJsonLines } from '../src/gui1/replay';
import { GuiState } from '../src/state';

const frames = (text: string) => parseJsonLines(text).map(parseFrame);
const apply = (state: GuiState, lines: object[]) => lines.forEach((l) => state.apply(parseFrame(l)));

describe('GuiState', () => {
  it('shows the active namespace and keeps full data, never merged', () => {
    const s = new GuiState();
    apply(s, [
      { type: 'template', skill_id: 'a', template: 'SYSTEM_text', data: { text: 'one', title: 't' }, session_id: 'default' },
      { type: 'session_update', skill_id: 'a', data: { text: 'two' }, session_id: 'default' },
    ]);
    expect(s.current).toMatchObject({ skillId: 'a', template: 'SYSTEM_text', data: { text: 'two' } });
  });

  it('a deactivated namespace leaves, idle empties the stack', () => {
    const s = new GuiState();
    apply(s, [
      { type: 'template', skill_id: 'a', template: 'SYSTEM_text', data: {}, session_id: 'default' },
      { type: 'template', skill_id: 'b', template: 'SYSTEM_clock', data: {}, session_id: 'default' },
    ]);
    expect(s.current?.skillId).toBe('b');
    apply(s, [{ type: 'deactivated', skill_id: 'b', session_id: 'default' }]);
    expect(s.current?.skillId).toBe('a');
    apply(s, [{ type: 'idle', session_id: 'default' }]);
    expect(s.current).toBeUndefined();
  });

  it('SYSTEM_idle names no page, so the namespace beneath shows', () => {
    const s = new GuiState();
    apply(s, [
      { type: 'template', skill_id: 'a', template: 'SYSTEM_text', data: {}, session_id: 'default' },
      { type: 'template', skill_id: 'b', template: 'SYSTEM_idle', data: {}, session_id: 'default' },
    ]);
    expect(s.current?.skillId).toBe('a');
  });

  it('a snapshot replaces the stack and keeps ambient topics', () => {
    const s = new GuiState();
    apply(s, [
      { type: 'template', skill_id: 'a', template: 'SYSTEM_text', data: {}, session_id: 'default' },
      { type: 'snapshot', session_id: 'default', stack: [{ skill_id: 'c', template: 'SYSTEM_clock', data: {} }], ambient: { 'gui.ambient.weather': { condition: 'sun' }, other: {} } },
    ]);
    expect(s.stack.map((n) => n.skillId)).toEqual(['c']);
    expect(Object.keys(s.ambient)).toEqual(['gui.ambient.weather']);
  });

  it('replays the whole recorded demo back to an empty stack', () => {
    const s = new GuiState();
    for (const f of frames(readFileSync('public/demo/full_demo.jsonl', 'utf8'))) s.apply(f);
    expect(s.stack).toEqual([]);
  });
});
