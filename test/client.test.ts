import { afterEach, describe, expect, it, vi } from 'vitest';
import { Gui1Client, RETRY_MS, WELCOME_TIMEOUT_MS } from '../src/gui1/client';
import type { Transport } from '../src/gui1/client';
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

describe('Gui1Client when the host is slow to open', () => {
  /** A link whose open() takes `openMs`, and that answers hello with welcome at once. */
  class SlowTransport implements Transport {
    onMessage: (text: string) => void = () => {};
    onClose: () => void = () => {};
    closed = false;
    constructor(private readonly openMs: number) {}
    open(): Promise<void> {
      return new Promise((r) => setTimeout(r, this.openMs));
    }
    send(text: string): void {
      const hello = JSON.parse(text);
      if (hello.type !== 'hello' || this.closed) return;
      const welcome = { type: 'welcome', protocol: 'ovos-gui', version: 1, session_id: hello.session_id, server: 'slow/0' };
      queueMicrotask(() => this.onMessage(JSON.stringify(welcome)));
    }
    close(): void {
      this.closed = true; // like the legacy bridge: no onClose of its own
    }
  }

  afterEach(() => vi.useRealTimers());

  it('a welcome that comes too late is tried again, and the client ends up welcomed', async () => {
    vi.useFakeTimers();
    const links: SlowTransport[] = [];
    const status: boolean[] = [];
    const client = new Gui1Client(
      () => {
        const t = new SlowTransport(links.length === 0 ? WELCOME_TIMEOUT_MS * 3 : 10);
        links.push(t);
        return t;
      },
      { onFrame: () => {}, onStatus: (c) => status.push(c) },
    );
    const first = client.connect();
    await vi.advanceTimersByTimeAsync(WELCOME_TIMEOUT_MS * 3);
    expect(await first).toBe(false);
    expect(links[0].closed).toBe(true);
    expect(client.connected).toBe(false);

    await vi.advanceTimersByTimeAsync(RETRY_MS + 10);
    expect(links).toHaveLength(2);
    expect(client.connected).toBe(true);
    expect(status).toEqual([true]);
    client.stop();
  });

  it('does not try again once stopped', async () => {
    vi.useFakeTimers();
    let made = 0;
    const client = new Gui1Client(() => (made++, new SlowTransport(WELCOME_TIMEOUT_MS * 2)), { onFrame: () => {} });
    const first = client.connect();
    await vi.advanceTimersByTimeAsync(WELCOME_TIMEOUT_MS * 2);
    expect(await first).toBe(false);
    client.stop();
    await vi.advanceTimersByTimeAsync(RETRY_MS * 3);
    expect(made).toBe(1);
  });
});

import { httpPanel, NAV_FRESH_MS } from '../src/panel/client';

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
