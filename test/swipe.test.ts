// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('Path2D', function Path2D() { return new Proxy({}, { get: () => () => {} }); });
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: (_t, k) => (k === 'canvas' ? document.createElement('canvas') : () => ({ addColorStop() {} })) })) as never;
const { mount } = await import('../src/display');

/** A server that welcomes the client and then shows one skill's page `index` of `count`. */
function server(index: number, count: number) {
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
          t.onMessage(JSON.stringify({ type: 'template', skill_id: 'a.skill', template: 'SYSTEM_text', data: { title: 'Kitchen', text: 'x' },
            session_id: 'default', index, page_count: count }));
        }, 0);
      }
    },
  };
  return { transport: () => t as never, sent };
}

const swipe = (el: Element, dx: number) => {
  el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 100 }));
  el.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 200 + dx, clientY: 102 }));
};

async function shown(index: number, count: number) {
  const s = server(index, count);
  const onBack = vi.fn();
  const root = document.createElement('div');
  document.body.append(root);
  mount(root, { transport: s.transport, onBack });
  await vi.waitFor(() => expect(root.querySelector('.page-area h1')?.textContent).toBe('Kitchen'));
  return { area: root.querySelector('.page-area')!, onBack, sent: s.sent };
}

describe('a swipe sideways over a skill’s page', () => {
  it('turns a skill’s pages, and does not go back as well', async () => {
    const { area, onBack, sent } = await shown(1, 3);
    swipe(area.querySelector('h1')!, -120);
    expect(sent).toContainEqual({ type: 'focus', namespace: 'a.skill', page_number: 2 });
    expect(onBack).not.toHaveBeenCalled();
  });

  it('goes back from the first page, swiped back', async () => {
    const { area, onBack } = await shown(0, 3);
    swipe(area.querySelector('h1')!, 120);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('goes back from a page of its own', async () => {
    const { area, onBack } = await shown(0, 1);
    swipe(area.querySelector('h1')!, -120);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
