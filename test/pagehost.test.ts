import { describe, expect, it, vi } from 'vitest';
import type { PanelClient } from '../src/panel/client';
import { createSettings } from '../src/panel/settings';
import { mountPages } from '../src/panel/pagehost';

vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
const flush = () => new Promise((r) => setTimeout(r, 0));

function panel(extra: Partial<PanelClient> = {}): PanelClient {
  return {
    page: vi.fn((id: string) => (id === 'old'
      ? Promise.reject(new Error('not described'))
      : Promise.resolve({ page: { id, blocks: [{ type: 'text', ref: 'b0', text: 'x.y' }] } }))),
    post: () => Promise.resolve({}),
    get: () => Promise.resolve({}),
    upload: () => Promise.resolve({}),
    download: () => Promise.resolve({ blob: new Blob(['x']), name: 'x' }),
    nav: () => Promise.resolve({
      groups: [{ id: 'g', label: 'G', level: 'everyday' }],
      pages: [{ id: 'house', path: '/house', label: 'The house', group: 'g' }, { id: 'old', path: '/old', label: 'Old', group: 'g' }],
      pinned: ['house'],
    }),
    strings: () => Promise.resolve({}),
    branding: () => Promise.resolve({ name: 'Emkay Home', logo: '/static/branding/logo', colors_dark: { accent: '#22a7f0', bad: 'url(x)' } }),
    url: (p: string) => `/panel/${p.replace(/^\//, '')}`,
    ...extra,
  } as unknown as PanelClient;
}

describe('the settings shell with no face (mountPages)', () => {
  it('⚙ fills the page: the logo and name before its title, no ×; a page has ‹ and ×, and closing goes to the front', async () => {
    const root = document.createElement('div');
    let settings: ReturnType<typeof createSettings>;
    const onEmpty = vi.fn(() => void settings.open());
    const host = mountPages(root, { onEmpty });
    settings = createSettings(host, { panel: panel(), lang: () => 'en', words: { settings: 'Settings' } });
    await flush();
    const el = root.querySelector('.gui1-display.pages-only') as HTMLElement;
    expect(el.style.getPropertyValue('--accent')).toBe('#22a7f0');
    expect(el.style.getPropertyValue('--bad')).toBe(''); // only plain colours
    expect(await settings.open()).toBe(true);
    expect(host.hostPage).toBe('settings');
    const head = root.querySelector('.host-head') as HTMLElement;
    expect(head.querySelector('img.pages-logo')?.getAttribute('src')).toBe('/panel/static/branding/logo');
    expect(head.textContent).toContain('Settings');
    expect(head.querySelector('.host-x')).toBeNull();
    (root.querySelector('[data-page=house]') as HTMLButtonElement).click();
    await flush();
    await flush();
    expect(host.hostPage).toBe('panel:house');
    expect(root.querySelector('.host-back')).not.toBeNull();
    (root.querySelector('.host-x') as HTMLButtonElement).click();
    await flush();
    expect(onEmpty).toHaveBeenCalled();
    expect(host.hostPage).toBe('settings');
  });

  it('a page the panel draws itself opens in a frame at frameUrl, not under the proxied API', async () => {
    const root = document.createElement('div');
    const host = mountPages(root);
    const settings = createSettings(host, {
      panel: panel(), lang: () => 'en', frameInPage: true, frameUrl: (p) => `https://house.local:8500/${p}`,
    });
    await settings.page({ id: 'old', path: '/old', label: 'Old', group: 'g' } as never);
    await flush();
    expect((root.querySelector('iframe') as HTMLIFrameElement).src).toBe('https://house.local:8500/old?bare=1');
  });

  it('unlock: the lock’s page first – a sign-in with nothing to keep has no tick – and true once it is open', async () => {
    const root = document.createElement('div');
    const host = mountPages(root);
    let locked = true;
    const tryCode = vi.fn(async (code: string) => (locked = code !== 'secret'), );
    const settings = createSettings(host, {
      panel: panel(), lang: () => 'en',
      lock: { locked: () => locked, tryCode: async (c) => !(await tryCode(c)), codeWords: () => ({ title: 'Sign in', keep: '' }) },
    });
    let opened = false;
    const done = settings.unlock().then((v) => (opened = v));
    await flush();
    await flush();
    expect(host.hostPage).toBe('unlock');
    expect((root.querySelector('.cp-check') as HTMLElement).hidden).toBe(true);
    const input = root.querySelector('input[type=password]') as HTMLInputElement;
    input.value = 'wrong';
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(opened).toBe(false);
    input.value = 'secret';
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await done;
    expect(opened).toBe(true);
  });

  it('unlock with nothing locked: true at once, nothing shown', async () => {
    const root = document.createElement('div');
    const host = mountPages(root);
    const settings = createSettings(host, { panel: panel(), lang: () => 'en', lock: { locked: () => false, tryCode: async () => true } });
    expect(await settings.unlock()).toBe(true);
    expect(host.hostPage).toBeNull();
  });

  it('a page drawn by the shell hands an address its button opens to the host (onOpen)', async () => {
    const root = document.createElement('div');
    const host = mountPages(root);
    const onOpen = vi.fn(() => true);
    const client = panel({
      page: vi.fn(() => Promise.resolve({ page: { id: 'house', blocks: [{ type: 'actions', ref: 'b0', actions: [
        { ref: 'b0.a0', label: 'x.open', send: 'ovos.x.open', open: 'url', privileged: false }] }] } })) as never,
      post: () => Promise.resolve({ url: 'https://house.local/emkay/' }),
    });
    const settings = createSettings(host, { panel: client, lang: () => 'en', onOpen });
    await settings.page({ id: 'house', path: '/house', label: 'The house', group: 'g' } as never);
    await flush();
    (root.querySelector('.page button:not(.host-x):not(.host-back)') as HTMLButtonElement).click();
    await flush();
    expect(onOpen).toHaveBeenCalledWith('https://house.local/emkay/');
  });

  it('several fronts: a sign-in has no × either', async () => {
    const root = document.createElement('div');
    const host = mountPages(root, { front: ['settings', 'unlock'] });
    host.showPage(document.createElement('div'), { id: 'unlock', title: 'Sign in' });
    expect(root.querySelector('.host-x')).toBeNull();
    host.showPage(document.createElement('div'), { id: 'panel:x', title: 'X' });
    expect(root.querySelector('.host-x')).not.toBeNull();
  });
});
