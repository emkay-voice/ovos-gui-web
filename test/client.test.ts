import { describe, expect, it } from 'vitest';
import { Gui1Client } from '../src/gui1/client';
import type { Frame, Json } from '../src/gui1/frames';
import { ReplayTransport } from '../src/gui1/replay';

describe('Gui1Client over the replay transport', () => {
  it('says hello, is welcomed, receives frames and sends interactions', async () => {
    const got: Frame[] = [];
    const sent: Json[] = [];
    const t = new ReplayTransport(
      [
        { type: 'activated', skill_id: 'a', session_id: 'default' },
        { type: 'template', skill_id: 'a', template: 'SYSTEM_text', data: { text: 'hi' }, session_id: 'default' },
      ],
      { stepMs: 1, holdMs: 1, onSent: (f) => sent.push(f) },
    );
    const client = new Gui1Client(() => t, { onFrame: (f) => got.push(f), retry: false });
    expect(await client.connect()).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(got.map((f) => f.type)).toEqual(['activated', 'template']);
    expect(client.send({ type: 'interaction', namespace: 'a', event: 'x', data: {} })).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it('ignores a frame for another session', async () => {
    const got: Frame[] = [];
    const faults: string[] = [];
    const t = new ReplayTransport([], { stepMs: 1 });
    const client = new Gui1Client(() => t, { onFrame: (f) => got.push(f), onFault: (m) => faults.push(m), retry: false });
    await client.connect();
    t.onMessage(JSON.stringify({ type: 'idle', session_id: 'kitchen' }));
    expect(got).toEqual([]);
    expect(faults[0]).toContain('kitchen');
  });
});
