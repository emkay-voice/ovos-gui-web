// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('Path2D', function Path2D() { return new Proxy({}, { get: () => () => {} }); });
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
// no canvas in jsdom: a 2d context that draws nothing
HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: (_t, k) => (k === 'canvas' ? document.createElement('canvas') : () => ({ addColorStop() {} })) })) as never;
const { mount } = await import('../src/display');

const transport = () => ({ send() {}, close() {}, onMessage() {}, onOpen() {}, onClose() {} }) as never;

describe('a page of the host’s own', () => {
  it('shown again with the same id, is drawn anew', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const display = mount(root, { transport });
    const first = document.createElement('p');
    first.id = 'first';
    display.showPage(first, { id: 'settings', title: 'Settings' });
    expect(root.querySelector('#first')).not.toBeNull();
    // ⚙ tapped again: the same page, with what is in it now (a lock bar moved into the new one)
    const second = document.createElement('p');
    second.id = 'second';
    display.showPage(second, { id: 'settings', title: 'Settings' });
    expect(root.querySelector('#second')).not.toBeNull();
    expect(root.querySelector('#first')).toBeNull();
    display.closePage();
    expect(root.querySelector('#second')).toBeNull();
  });
});
