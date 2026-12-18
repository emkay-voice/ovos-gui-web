import { describe, expect, it, vi } from 'vitest';
import type { PanelClient } from '../src/panel/client';
import { createSettings } from '../src/panel/settings';
import type { Display } from '../src/display';

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(extra: Partial<Parameters<typeof createSettings>[1]> = {}) {
  const shown: { id?: string; title?: string; el: HTMLElement; onBack?: () => void; onClose?: () => void }[] = [];
  const display = {
    showPage: (el: HTMLElement, o: { id?: string; title?: string; onBack?: () => void; onClose?: () => void } = {}) => {
      shown.push({ ...o, el });
      return () => {};
    },
    closePage: vi.fn(),
    brand: vi.fn(),
    shell: {
      placed: [] as [string, HTMLElement][],
      place(slot: string, el: HTMLElement) { this.placed.push([slot, el]); return () => { this.placed.splice(this.placed.findIndex((p) => p[1] === el), 1); }; },
      icon(slot: string, o: { label: string; icon: string; onClick: () => void }) {
        const el = document.createElement('button');
        el.textContent = o.icon;
        el.onclick = o.onClick;
        return { el, remove: this.place(slot, el), setBadge: () => {} };
      },
    },
  } as unknown as Display;
  const nav = {
    groups: [{ id: 'g', label: 'G', level: 'everyday' }],
    pages: [
      { id: 'jamband', path: '/jamband', label: 'Jam band', group: 'g' },
      { id: 'mine', path: '/mine', label: 'Mine', group: 'g' },
      { id: 'old', path: '/old', label: 'Old', group: 'g' },
    ],
    pinned: ['jamband', 'mine'],
  };
  const client: PanelClient = {
    page: vi.fn((id: string) =>
      id === 'old'
        ? Promise.reject(new Error('not described'))
        : id === 'kiosk'
          ? Promise.resolve({ page: { id, blocks: [{ type: 'actions', ref: 'b0', actions: [
              { ref: 'b0.a0', label: 'x.full', send: 'ovos.browser-device.kiosk.fullscreen', data: { enabled: true }, privileged: false },
              { ref: 'b0.a1', label: 'x.mine', send: 'ovos.mine.x', privileged: false }] }] } })
          : Promise.resolve({ page: { id, blocks: [{ type: 'text', ref: 'b0', text: 'x.y' }] } }),
    ),
    post: () => Promise.resolve({}),
    get: () => Promise.resolve({}),
    upload: () => Promise.resolve({}),
    download: () => Promise.resolve({ blob: new Blob(['x']), name: 'x' }),
    nav: () => Promise.resolve(nav),
    strings: () => Promise.resolve({}),
    branding: () => Promise.resolve({ name: 'My Distro', colors_dark: { accent: '#ff8800' } }),
    url: (p: string) => `/panel/${p}`,
  } as unknown as PanelClient;
  const mine = vi.fn();
  const openFrame = vi.fn();
  const s = createSettings(display, {
    panel: client, lang: () => 'da', words: { settings: 'Indstillinger', all: 'Alle indstillinger' },
    tile: (p) => (p.id === 'mine' ? { label: 'Min', open: mine } : null),
    extraTiles: () => [{ label: 'Dev', open: vi.fn() }],
    openFrame, ...extra,
  });
  return { s, shown, mine, openFrame, display };
}

describe('the settings shell', () => {
  it('⚙: the pinned pages, the host’s own tiles, and All settings last', async () => {
    const { s, shown, mine } = setup();
    expect(await s.open()).toBe(true);
    const page = shown.at(-1)!;
    expect(page.id).toBe('settings');
    expect(page.title).toBe('Indstillinger');
    const names = [...page.el.querySelectorAll('.cp-tile .cp-name')].map((n) => n.textContent);
    expect(names).toEqual(['Jam band', 'Min', 'Alle indstillinger', 'Dev']);
    (page.el.querySelector('[data-page=mine]') as HTMLButtonElement).click();
    expect(mine).toHaveBeenCalled();
  });

  it('a pinned page is drawn from the panel, and ‹ goes back to ⚙ in its place', async () => {
    const { s, shown } = setup();
    await s.open();
    (shown.at(-1)!.el.querySelector('[data-page=jamband]') as HTMLButtonElement).click();
    await flush();
    await flush();
    expect(shown.at(-1)!.id).toBe('panel:jamband');
    shown.at(-1)!.onBack!();
    await flush();
    await flush();
    expect(shown.at(-1)!.id).toBe('settings');
  });

  it('All settings: the whole menu; a page the screen can’t draw goes to the host’s frame', async () => {
    const { s, shown, openFrame } = setup();
    expect(await s.menu()).toBe(true);
    expect(shown.at(-1)!.id).toBe('panel');
    (shown.at(-1)!.el.querySelector('[data-page=old]') as HTMLButtonElement).click();
    await flush();
    await flush();
    expect(openFrame).toHaveBeenCalledWith('old');
  });

  it('full screen happens in the tap, and a tap the host takes is its own', async () => {
    const fullscreen = vi.fn();
    const onTap = vi.fn((send: string) => send === 'ovos.mine.x');
    const { s, shown } = setup({ fullscreen, onTap });
    await s.show('screen', 'Skærm', [{ id: 'kiosk' }]);
    expect(shown.at(-1)!.id).toBe('screen');
    const [full, mine] = [...shown.at(-1)!.el.querySelectorAll('button')].filter((b) => !b.closest('.cp-lockbar')) as HTMLButtonElement[];
    full.click();
    expect(fullscreen).toHaveBeenCalledWith(true);
    mine.click();
    expect(onTap).toHaveBeenCalledWith('ovos.mine.x', expect.anything());
  });

  it('corners as data: ⚙, the whole menu and panel pages, and a host’s own chip', async () => {
    const { s, shown, display } = setup();
    const chip = document.createElement('button');
    const mine = vi.fn();
    chip.onclick = mine;
    const remove = s.corners([
      { slot: 'top-right', open: 'settings', icon: '⚙', label: 'Indstillinger' },
      { slot: 'top-left', open: 'menu', label: 'Alle' },
      { slot: 'bottom-right', open: 'pages:jamband,kiosk', label: 'To sider' },
      { slot: 'top-left', el: chip },
    ]);
    const placed = (display as unknown as { shell: { placed: [string, HTMLButtonElement][] } }).shell.placed;
    expect(placed.map((p) => p[0])).toEqual(['top-right', 'top-left', 'bottom-right', 'top-left']);
    placed[0][1].click();
    await flush();
    await flush();
    expect(shown.at(-1)!.id).toBe('settings');
    placed[1][1].click();
    await flush();
    await flush();
    expect(shown.at(-1)!.id).toBe('panel');
    placed[2][1].click();
    await flush();
    await flush();
    expect(shown.at(-1)!.title).toBe('To sider');
    chip.click();
    expect(mine).toHaveBeenCalled();
    remove();
    expect(placed.length).toBe(0);
  });

  it('wears the distribution’s look from the panel', async () => {
    const { display } = setup();
    await flush();
    expect((display as unknown as { brand: ReturnType<typeof vi.fn> }).brand).toHaveBeenCalledWith({ name: 'My Distro', colors_dark: { accent: '#ff8800' } });
  });
});
