// @vitest-environment jsdom
import { askEmbedder, siteWithoutCookies } from '../src/embedder';
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('Path2D', function Path2D() { return new Proxy({}, { get: () => () => {} }); });
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: (_t, k) => (k === 'canvas' ? document.createElement('canvas') : () => ({ addColorStop() {} })) })) as never;
const { mount } = await import('../src/display');

/** The screen with one skill's page in a frame of its own. */
async function framed(template: string, data: Record<string, unknown>) {
  const sent: Record<string, unknown>[] = [];
  const t = {
    onMessage: (_: string) => {},
    onClose: () => {},
    open: async () => {},
    close() {},
    send(text: string) {
      const f = JSON.parse(text);
      sent.push(f);
      if (f.type === 'hello') {
        setTimeout(() => {
          t.onMessage(JSON.stringify({ type: 'welcome', protocol: 'ovos-gui', version: 1, session_id: 'default', server: 'test' }));
          t.onMessage(JSON.stringify({ type: 'template', skill_id: 'a.skill', template, data, session_id: 'default', index: 0, page_count: 1 }));
        }, 0);
      }
    },
  };
  const onTalk = vi.fn();
  const root = document.createElement('div');
  document.body.append(root);
  mount(root, { transport: () => t as never, onTalk });
  await vi.waitFor(() => expect(root.querySelector('iframe')).toBeTruthy());
  const frame = root.querySelector('iframe')!;
  const say = (message: unknown, source: unknown = frame.contentWindow) =>
    window.dispatchEvent(new MessageEvent('message', { data: message, source: source as Window }));
  return { frame, sent, onTalk, say, events: () => sent.filter((f) => f.type === 'interaction') };
}

describe('a page in a frame of its own', () => {
  it('a web site may play, and gives up its cookies only where it has to', async () => {
    const { frame } = await framed('SYSTEM_url', { url: 'https://example.org/player' });
    expect(frame.getAttribute('allow')).toContain('autoplay');
    expect(frame.hasAttribute('credentialless')).toBe(false);
    vi.stubGlobal('crossOriginIsolated', true);
    const isolated = await framed('SYSTEM_url', { url: 'https://example.org/player' });
    expect(isolated.frame.hasAttribute('credentialless')).toBe(true);
    vi.stubGlobal('crossOriginIsolated', false);
  });
  it('keeps clear of our own buttons and the face; a skill’s own page does as it likes', async () => {
    const site = await framed('SYSTEM_url', { url: 'https://example.org/player' });
    expect(site.frame.closest('section')!.className).toBe('page frame site');
    const own = await framed('SYSTEM_html', { html: '<p>x</p>' });
    expect(own.frame.closest('section')!.className).toBe('page frame');
  });
  it('asks for its own embedder policy, which is enough to refuse a site', async () => {
    const answer = (policy?: string) => vi.fn(async () => new Response(null, { headers: policy ? { 'Cross-Origin-Embedder-Policy': policy } : {} })) as unknown as typeof fetch;
    await askEmbedder(answer('credentialless'));
    expect(siteWithoutCookies()).toBe(true);
    await askEmbedder(answer());
    expect(siteWithoutCookies()).toBe(false);
  });

  it('may play sound and use the browser’s translator', async () => {
    const { frame } = await framed('SYSTEM_html', { html: '<p>x</p>' });
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.getAttribute('allow')).toContain('autoplay');
  });

  it('tells its own skill something, and asks to listen', async () => {
    const { say, events, onTalk } = await framed('SYSTEM_html', { html: '<p>x</p>' });
    say({ type: 'ovos.gui.event', event: 'channel', data: { channel: 'space' } });
    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({ namespace: 'a.skill', event: 'channel', data: { channel: 'space' } });
    say({ type: 'mycroft.mic.listen' });
    expect(onTalk).toHaveBeenCalledTimes(1);
  });

  it('is not heard from anywhere else, nor from a web site', async () => {
    const own = await framed('SYSTEM_html', { html: '<p>x</p>' });
    own.say({ type: 'ovos.gui.event', event: 'channel' }, window);
    own.say({ type: 'ovos.gui.event' });
    expect(own.events()).toHaveLength(0);
    const site = await framed('SYSTEM_url', { url: 'https://example.org' });
    site.say({ type: 'ovos.gui.event', event: 'channel' });
    expect(site.events()).toHaveLength(0);
  });
});
