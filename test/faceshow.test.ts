// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('Path2D', function Path2D() { return new Proxy({}, { get: () => () => {} }); });
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: (_t, k) => (k === 'canvas' ? document.createElement('canvas') : () => ({ addColorStop() {} })) })) as never;
const { mount } = await import('../src/display');

/** A screen with no page, so what is said comes in the speech bubble; `status` sends bus status frames. */
async function screen() {
  let push = (_: string) => {};
  let welcomed = false;
  const t = {
    onMessage: (_: string) => {},
    onClose: () => {},
    open: async () => {},
    close() {},
    send(text: string) {
      if (JSON.parse(text).type !== 'hello') return;
      push = (m) => t.onMessage(m);
      setTimeout(() => {
        t.onMessage(JSON.stringify({ type: 'welcome', protocol: 'ovos-gui', version: 1, session_id: 'default', server: 'test' }));
        welcomed = true;
      }, 0);
    },
  };
  const root = document.createElement('div');
  document.body.append(root);
  mount(root, { transport: () => t as never, speech: 'always' });
  await vi.waitFor(() => expect(welcomed).toBe(true));
  const status = (event_name: string, data: Record<string, unknown> = {}) =>
    push(JSON.stringify({ type: 'status', event_name, data, session_id: 'default' }));
  return { status, bubble: () => !!root.querySelector('.page.speech') };
}

describe('a face to be seen big', () => {
  async function said() {
    const s = await screen();
    s.status('ovos.utterance.speak', { utterance: 'Here are some of my faces.' });
    s.status('ovos.audio.output.started');
    s.status('ovos.audio.output.ended');
    expect(s.bubble()).toBe(true);
    return s;
  }

  it('an expression keeps the lingering bubble, as before', async () => {
    const { status, bubble } = await said();
    status('ovos.face.expression', { name: 'surprised' });
    expect(bubble()).toBe(true);
  });

  it('an expression with show takes it away', async () => {
    const { status, bubble } = await said();
    status('ovos.face.expression', { steps: [{ name: 'surprised', seconds: 20 }], show: true });
    expect(bubble()).toBe(false);
  });
});
