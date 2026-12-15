// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
const { Shell } = await import('../src/shell');

const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;

describe('shell places', () => {
  it('sets the free edges from what is placed, and gives them back to the host when emptied', () => {
    const display = document.createElement('div');
    display.getBoundingClientRect = () => rect(0, 800);
    const shell = new Shell(display);
    shell.slot('top-right').getBoundingClientRect = () => rect(10, 56);
    shell.slot('bottom').getBoundingClientRect = () => rect(760, 790);
    expect(display.style.getPropertyValue('--gui1-inset-top')).toBe('');
    const gear = shell.icon('top-right', { label: 'Settings', icon: '⚙', onClick: () => {} });
    expect(display.style.getPropertyValue('--gui1-inset-top')).toBe('64px');
    expect(display.style.getPropertyValue('--gui1-inset-bottom')).toBe('');
    const off = shell.place('bottom', document.createElement('div'));
    expect(display.style.getPropertyValue('--gui1-inset-bottom')).toBe('48px');
    gear.remove();
    off();
    expect(display.style.getPropertyValue('--gui1-inset-top')).toBe('');
    expect(display.style.getPropertyValue('--gui1-inset-bottom')).toBe('');
  });

  it('makes icons from a glyph or a picture, with a label and an optional dot', () => {
    const display = document.createElement('div');
    display.getBoundingClientRect = () => rect(0, 800);
    const shell = new Shell(display);
    let clicked = 0;
    const a = shell.icon('top-left', { label: 'Chat', icon: '💬', onClick: () => clicked++ });
    const b = shell.icon('top-left', { label: 'Store', icon: 'data:image/svg+xml,<svg/>', onClick: () => {}, badge: true });
    a.el.click();
    expect(clicked).toBe(1);
    expect(a.el.getAttribute('aria-label')).toBe('Chat');
    expect(b.el.querySelector('img')).not.toBeNull();
    expect(b.el.classList.contains('badged')).toBe(true);
    b.setBadge(false);
    expect(b.el.classList.contains('badged')).toBe(false);
  });
});
