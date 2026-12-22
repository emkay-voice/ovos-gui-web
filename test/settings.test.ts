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

  it('frameInPage: a page the screen can’t draw is the panel in a frame, in a page with ‹ back to the menu', async () => {
    const { s, shown, openFrame } = setup({ frameInPage: true });
    await s.menu();
    (shown.at(-1)!.el.querySelector('[data-page=old]') as HTMLButtonElement).click();
    await flush();
    await flush();
    await flush();
    expect(openFrame).not.toHaveBeenCalled();
    const page = shown.at(-1)!;
    expect(page.id).toBe('frame:old');
    expect(page.el.querySelector('iframe')?.getAttribute('src')).toBe('/panel/old?bare=1');
    page.onBack!();
    await flush();
    await flush();
    expect(shown.at(-1)!.id).toBe('panel');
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

  it('corners as data: ⚙, the whole menu and panel pages, in the corners’ words', async () => {
    const { s, shown, display } = setup();
    const remove = s.corners([
      { name: 'settings', slot: 'top-right', icon: '⚙', label: 'Indstillinger' },
      { name: 'menu', slot: 'top-left', label: 'Alle' },
      { name: 'pages:jamband+kiosk', slot: 'bottom-right', label: 'To sider' },
    ]);
    const placed = (display as unknown as { shell: { placed: [string, HTMLButtonElement][] } }).shell.placed;
    expect(placed.map((p) => p[0])).toEqual(['top-right', 'top-left', 'bottom-right']);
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
    remove();
    expect(placed.length).toBe(0);
    // the chips with what the host knows, a tap opening a panel page (a device's own "where", from its address)
    s.corners('listen>page:jamband', { lang: 'da', options: { think: 'house' } });
    const chip = placed[0][1];
    expect(chip.className).toBe('gui-chip listen house');
    chip.click();
    await flush();
    await flush();
    expect(shown.at(-1)!.id).toBe('corner:jamband');
    // its own page: titled as the page is, and × only (no ‹ to ⚙ it did not come from)
    expect(shown.at(-1)!.title).toBeTruthy();
    expect(shown.at(-1)!.title).not.toContain('page:');
    expect(shown.at(-1)!.onBack).toBeUndefined();
  });

  it('wears the distribution’s look from the panel', async () => {
    const { display } = setup();
    await flush();
    expect((display as unknown as { brand: ReturnType<typeof vi.fn> }).brand).toHaveBeenCalledWith({ name: 'My Distro', colors_dark: { accent: '#ff8800' } });
  });
  it('All settings lists every page in its group, without the favourites ⚙ shows already', async () => {
    const { s, shown } = setup();
    expect(await s.menu()).toBe(true);
    const menu = shown.at(-1)!.el;
    expect([...menu.querySelectorAll('h2')].map((h) => h.textContent)).not.toContain('Favourites');
    expect([...menu.querySelectorAll('.cp-row .cp-name')].map((n) => n.textContent)).toEqual(['Jam band', 'Mine', 'Old']);
  });

  it('locked: the page asks for the code where it would be, in the pages’ look, then draws the page', async () => {
    let locked = true;
    const tried: [string, boolean][] = [];
    const allow = vi.fn(() => Promise.resolve(true));
    const { s, shown } = setup({
      lock: {
        locked: () => locked, allow,
        tryCode: (code, keep) => { tried.push([code, keep]); locked = code !== '1234'; return Promise.resolve(!locked); },
        codeWords: () => ({ title: 'Låst', wrong: 'Forkert' }),
      },
    });
    await s.menu();
    let page = shown.at(-1)!;
    expect(page.id).toBe('panel');
    expect(page.el.querySelector('.cp-code h2')!.textContent).toContain('Låst');
    const form = page.el.querySelector('form')!;
    const input = form.querySelector('input[type=password]') as HTMLInputElement;
    input.value = 'nope';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect((form.querySelector('.cp-msg.bad') as HTMLElement).hidden).toBe(false);
    input.value = '1234';
    (form.querySelector('input[type=checkbox]') as HTMLInputElement).checked = true;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    await flush();
    expect(tried).toEqual([['nope', false], ['1234', true]]);
    page = shown.at(-1)!;
    expect(page.el.querySelector('.cp-row')).not.toBeNull();
    expect(allow).not.toHaveBeenCalled();
    // a pinned page and a page of parts ask too
    locked = true;
    await s.show('sound', 'Lyd', [{ id: 'jamband' }]);
    expect(shown.at(-1)!.el.classList.contains('cp-code')).toBe(true);
    // the host's own page (no panel parts) is not the panel's: no code asked
    await s.show('backup', 'Backup', [], document.createElement('div'));
    expect(shown.at(-1)!.el.classList.contains('cp-code')).toBe(false);
  });
  it('locked: ⚙ asks for the code, with what is never locked under it, then draws ⚙', async () => {
    let locked = true;
    const screenOpened = vi.fn();
    const { s, shown } = setup({
      lock: {
        locked: () => locked,
        tryCode: (code) => { locked = code !== '1234'; return Promise.resolve(!locked); },
        codeWords: () => ({ title: 'Indstillingerne er låst' }),
      },
      openTiles: () => [{ label: 'Skærm', open: screenOpened }],
    });
    expect(await s.open()).toBe(true);
    let page = shown.at(-1)!;
    expect(page.id).toBe('settings');
    expect(page.el.querySelector('.cp-code h2')!.textContent).toContain('Indstillingerne er låst');
    const tile = page.el.querySelector('.cp-open-tiles .cp-tile') as HTMLButtonElement;
    expect(tile.textContent).toBe('Skærm');
    tile.click();
    expect(screenOpened).toHaveBeenCalled();
    const form = page.el.querySelector('form')!;
    (form.querySelector('input[type=password]') as HTMLInputElement).value = '1234';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    await flush();
    page = shown.at(-1)!;
    expect(page.el.querySelector('.cp-code')).toBeNull();
    expect(page.el.querySelector('.cp-tiles')).not.toBeNull();
  });
  it('the Setup guide: the panel’s own steps from its Setup page, a distribution’s as their pages, in order', async () => {
    const setupBlocks = [
      { type: 'text', ref: 'b0', text: 'x.token', heading: 'setup.d.token' },
      { type: 'text', ref: 'b1', text: 'x.lang', heading: 'setup.d.language' },
      { type: 'text', ref: 'b2', text: 'x.voice', heading: 'setup.d.voice' },
      { type: 'job', ref: 'b3', query: 'q', heading: 'setup.d.voice.job' },
      { type: 'text', ref: 'b4', text: 'x.wake', heading: 'setup.d.wake' },
    ];
    const { s: base } = setup();
    void base;
    const panel = {
      page: vi.fn((id: string) => Promise.resolve({ page: { id, blocks: id === 'setup' ? setupBlocks
        : [{ type: 'text', ref: 'b0', text: 'house.here' }] } })),
      post: () => Promise.resolve({ state: 'idle' }),
      get: () => Promise.resolve({}),
      nav: () => Promise.resolve({ groups: [], pages: [] }),
      strings: () => Promise.resolve({ 'x.lang': 'Sprog', 'x.voice': 'Stemme', 'house.here': 'Huset', 'x.wake': 'Wake' }),
      url: (p: string) => `/panel/${p}`,
      guide: () => Promise.resolve({ steps: [{ id: 'language' }, { id: 'house', page: {} }, { id: 'voice' }] }),
    } as unknown as PanelClient;
    const { s, shown } = setup({ panel, words: { setup: 'Opsætning' } });
    expect(await s.guide()).toBe(true);
    const page = shown.at(-1)!;
    expect(page.id).toBe('setup');
    expect(page.title).toBe('Opsætning');
    const text = page.el.textContent ?? '';
    // language, then the distribution's own page, then the voice with its job; no token, no wake word
    expect(text.indexOf('Sprog')).toBeLessThan(text.indexOf('Huset'));
    expect(text.indexOf('Huset')).toBeLessThan(text.indexOf('Stemme'));
    expect(text).not.toContain('Wake');
    expect(page.el.querySelectorAll('.cp-job').length).toBe(1);
  });
  it('no code yet: a page sets the first one, both the same, in the pages’ look', async () => {
    const got: [string, boolean][] = [];
    const { s, shown, display } = setup({
      lock: { setCode: (code, keep) => { got.push([code, keep]); return Promise.resolve(code.length >= 4 ? true : 'too short'); },
              codeWords: () => ({ newTitle: 'Sæt en kode', differ: 'Ikke ens' }) },
    });
    const done = s.newCode();
    const page = shown.at(-1)!;
    expect(page.id).toBe('code');
    const form = page.el.querySelector('form')!;
    const [one, two] = [...form.querySelectorAll('input[type=password]')] as HTMLInputElement[];
    const err = form.querySelector('.cp-msg.bad') as HTMLElement;
    one.value = 'abcd'; two.value = 'abce';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(err.textContent).toBe('Ikke ens');
    one.value = 'ab'; two.value = 'ab';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(err.textContent).toBe('too short');
    one.value = 'abcd'; two.value = 'abcd';
    (form.querySelector('input[type=checkbox]') as HTMLInputElement).checked = true;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(await done).toBe(true);
    expect(got).toEqual([['ab', false], ['abcd', true]]);
    expect(display.closePage).toHaveBeenCalled();
  });
  it('an older panel, whose Setup page is not described: no guide on the screen', async () => {
    const panel = {
      page: vi.fn(() => Promise.reject(new Error('not described'))),
      post: () => Promise.resolve({}), get: () => Promise.resolve({}),
      nav: () => Promise.resolve({ groups: [], pages: [] }), strings: () => Promise.resolve({}),
      url: (p: string) => `/panel/${p}`,
      guide: () => Promise.resolve({ steps: [{ id: 'language' }] }),
    } as unknown as PanelClient;
    const { s, shown } = setup({ panel });
    expect(await s.guide()).toBe(false);
    expect(shown.length).toBe(0);
  });

  it('what the host lent ⚙ goes back also when the code page takes its place, and when it is drawn anew', async () => {
    let locked = false;
    const menu = document.createElement('div'), bar = document.createElement('p');
    menu.append(bar);
    const { s, shown } = setup({
      around: () => ({ top: [bar], closed: () => menu.append(bar) }),
      lock: { locked: () => locked, tryCode: (code) => { locked = code !== '1234'; return Promise.resolve(!locked); } },
    });
    await s.open();
    expect(menu.contains(bar)).toBe(false);
    await s.open();                                      // drawn anew: lent once more
    expect(shown.at(-1)!.el.contains(bar)).toBe(true);
    locked = true;
    await s.open();                                      // the same id: the screen doesn't close the page before it
    expect(shown.at(-1)!.el.querySelector('.cp-code, form')).not.toBeNull();
    expect(menu.contains(bar)).toBe(true);
  });

  it('a page the host has a place for is left out of the whole menu', async () => {
    const { s, shown } = setup({ leaveOut: (p) => p.id === 'jamband' });
    await s.menu();
    const rows = [...shown.at(-1)!.el.querySelectorAll<HTMLElement>('.cp-row')].map((r) => r.dataset.page);
    expect(rows).toContain('mine');
    expect(rows).not.toContain('jamband');
  });
});
