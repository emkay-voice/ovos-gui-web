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

import { httpPanel, NAV_FRESH_MS } from '../src/panel/client';
import { vi } from 'vitest';

describe('the panel’s menu, read again', () => {
  it('a menu read right after a start is asked for again a little later', async () => {
    let asked = 0;
    const fetchMock = vi.fn(async () => {
      asked++;
      return new Response(JSON.stringify({ groups: [], pages: [], pinned: asked > 1 ? ['skills'] : [] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1000);
    const panel = httpPanel('/panel/');
    expect((await panel.nav()).pinned).toEqual([]);
    expect((await panel.nav()).pinned).toEqual([]);
    expect(asked).toBe(1);
    now.mockReturnValue(1000 + NAV_FRESH_MS + 1);
    expect((await panel.nav()).pinned).toEqual(['skills']);
    now.mockRestore();
    vi.unstubAllGlobals();
  });
});

describe('a panel reached with a token (another site, signed with a key)', () => {
  it('its words, icons and the QR library are fetched with the token; with none, nothing changes', async () => {
    const asked: { url: string; auth: string | null }[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      asked.push({ url: String(input), auth: new Headers(init?.headers).get('Authorization') });
      return new Response(String(input).endsWith('.json') ? '{"a": "b"}' : '<svg/>', { status: 200 });
    });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x' }));
    const keyed = httpPanel('https://house.local/panel/', { token: () => 'k1', fetch: fetcher as unknown as typeof fetch });
    expect(await keyed.strings('da-DK')).toEqual({ a: 'b' });
    expect(await keyed.asset!('static/nav/skills.svg')).toBe('blob:x');
    expect(await keyed.asset!('/static/nav/skills.svg')).toBe('blob:x');
    expect(asked.map((a) => [a.url, a.auth])).toEqual([
      ['https://house.local/panel/static/i18n/da.json', 'Bearer k1'],
      ['https://house.local/panel/static/nav/skills.svg', 'Bearer k1'],
    ]);
    const own = httpPanel('panel/', { fetch: fetcher as unknown as typeof fetch });
    expect(await own.asset!('static/nav/skills.svg')).toBeNull();
  });
});
